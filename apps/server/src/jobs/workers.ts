import fs from "node:fs";
import fsp from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import type PgBoss from "pg-boss";
import { config } from "../config.js";
import { one, query, tx } from "../db/pool.js";
import { decodable, forModel, makeDerivatives, mimeFor, videoInfo } from "../lib/images.js";
import { cacheDelete, cacheGet, cacheSet, mediaKey } from "../lib/media-cache.js";
import { ensureSpool, newSpoolPath, removeSpool, spoolExists } from "../lib/spool.js";
import { toVector } from "../lib/vector.js";
import { extractFaces, ModelError } from "../model/client.js";
import { toEvent, toUser } from "../realtime/io.js";
import { matchPhoto } from "../services/matching.js";
import { derivativeName, forgetMetaFolder, loadConnection, markConnection, metaFolderFor, photoStorage, providerFor, StorageError } from "../storage/index.js";
import { albumFolder, eventFolder, forgetFolders, markFull, nextAccount, noteStored, PAUSED_TEXT, poolAccounts, poolPaused, refreshSpace, type TrashJob } from "../storage/pool.js";
import type { StorageProvider } from "../storage/types.js";
import { noteMatches, notePhotoReady } from "../services/push.js";
import {
  boss,
  enqueueFaces,
  enqueueIngestMany,
  isLastAttempt,
  Q,
  type FacesJob,
  type IngestJob,
} from "./queue.js";
import { storeWaiting } from "./waiting.js";

interface PhotoJobRow {
  id: string;
  event_id: string;
  /** Null for photos found in the storage folder rather than uploaded. */
  uploader_id: string | null;
  folder_id: string | null;
  source: "upload" | "storage";
  media_type: "image" | "video";
  original_name: string;
  mime_type: string | null;
  size_bytes: number | null;
  spool_path: string | null;
  storage_connection_id: string | null;
  storage_file_id: string | null;
  storage_parent_id: string | null;
  thumb_file_id: string | null;
  preview_file_id: string | null;
  status: string;
}

const loadPhoto = (id: string) => one<PhotoJobRow>("SELECT * FROM photos WHERE id = $1", [id]);

function emitStatus(eventId: string, photoId: string, patch: Record<string, unknown>) {
  // Ids and states only: clients fetch the photo through the API, which checks
  // what each member is allowed to see.
  toEvent(eventId, "photo:status", { eventId, photoId, ...patch });
}

const short = (err: unknown) => ((err as Error)?.message ?? String(err)).slice(0, 500);

/** Write a derivative into `<parent>/.inframe/`, re-creating that folder if someone deleted it. */
async function putDerivative(provider: StorageProvider, parentId: string, name: string, data: Buffer) {
  try {
    return await provider.putFile(await metaFolderFor(provider, parentId), name, "image/webp", data);
  } catch (err) {
    if (err instanceof StorageError && err.connectionBroken) throw err;
    forgetMetaFolder(provider, parentId);
    return provider.putFile(await metaFolderFor(provider, parentId), name, "image/webp", data);
  }
}

interface Stored {
  provider: StorageProvider;
  connId: string;
  fileId: string;
  parent: string;
}

/**
 * Put the spooled original in the first account that works and has room, going on to the next one
 * when an account turns out to be full or refuses our sign-in.
 */
async function storeOriginal(photo: PhotoJobRow, spooled: string): Promise<Stored> {
  const size = fs.statSync(spooled).size;
  const skip = new Set<string>();
  const again = new Set<string>();
  for (;;) {
    const account = await nextAccount(size, skip);
    if (!account) throw new StorageError(PAUSED_TEXT[(await poolPaused()) ?? "full"], "full");
    try {
      const provider = providerFor(account);
      const root = await eventFolder(photo.event_id, account, provider);
      const parent = await albumFolder(photo.folder_id, root, account, provider);
      const mime = mimeFor(photo.original_name, photo.mime_type);
      const fileId = await provider.uploadStream(parent, photo.original_name, mime, fs.createReadStream(spooled), size);
      // Saved straight away: a retry after a later failure never uploads it twice.
      const kept = await one(
        `UPDATE photos SET storage_connection_id = $2, storage_file_id = $3, storage_parent_id = $4, updated_at = now()
          WHERE id = $1 RETURNING 1`,
        [photo.id, account.id, fileId, parent],
      );
      // Deleted while it was being stored: nobody will ever ask for this copy.
      if (!kept) await provider.trash(fileId).catch(() => {});
      await noteStored(account.id, size);
      return { provider, connId: account.id, fileId, parent };
    } catch (err) {
      await markConnection(account.id, err);
      if (!(err instanceof StorageError)) throw err;
      if (err.kind === "full") await markFull(account.id);
      if (err.kind === "full" || err.kind === "broken") {
        skip.add(account.id);
      } else if (err.kind === "missing" && !again.has(account.id)) {
        // Its folder was deleted in the account itself: start a new one.
        again.add(account.id);
        await forgetFolders(photo.event_id, account.id);
      } else {
        throw err;
      }
    }
  }
}

/** A video without its copy on the server any more: fetch it so ffmpeg can read it. */
async function downloadToSpool(provider: StorageProvider, fileId: string): Promise<string> {
  await ensureSpool();
  const file = newSpoolPath();
  const { stream } = await provider.openStream(fileId);
  await pipeline(stream, fs.createWriteStream(file));
  return file;
}

const MAX_FETCHED_VIDEO_BYTES = 1024 * 1024 * 1024;

// ─── photo-ingest ─────────────────────────────────────────────────────────
// 1. Stream the original from the spool into one of the accounts (Drive/MEGA).
// 2. Photos: thumbnail + preview into the folder's ".inframe" sub-folder, then
//    queue the face scan. Videos: a poster frame + duration; never face-scanned.
// 3. Delete the spooled copy.
export async function ingest(job: Pick<PgBoss.JobWithMetadata<IngestJob>, "data" | "retryCount" | "retryLimit">) {
  const { photoId } = job.data;
  const photo = await loadPhoto(photoId);
  if (!photo) return; // deleted while queued

  await query("UPDATE photos SET status = 'processing', error = NULL, updated_at = now() WHERE id = $1", [photoId]);
  emitStatus(photo.event_id, photoId, { status: "processing", stage: photo.storage_file_id ? "processing" : "storing" });

  let tempFile: string | null = null;
  const spooled = spoolExists(photo.spool_path) ? photo.spool_path : null;
  let stored: Stored | null = null;
  try {

    // ── 1. original → storage
    if (photo.storage_file_id) {
      const { provider, conn } = await photoStorage(photo);
      const parent = photo.storage_parent_id ?? (await eventFolder(photo.event_id, conn, provider));
      stored = { provider, connId: conn.id, fileId: photo.storage_file_id, parent };
    } else {
      if (!spooled) throw new StorageError("The uploaded file is no longer on the server — upload it again.");
      stored = await storeOriginal(photo, spooled);
      emitStatus(photo.event_id, photoId, { status: "processing", stage: "processing" });
    }
    const { provider, fileId: storageFileId, parent } = stored;

    // ── 2. previews
    let d: { thumb: Buffer; preview: Buffer; width: number; height: number; takenAt: Date | null } | null = null;
    let durationMs: number | null = null;
    if (photo.media_type === "video") {
      let file = spooled;
      if (!file && (photo.size_bytes ?? 0) <= MAX_FETCHED_VIDEO_BYTES) {
        tempFile = await downloadToSpool(provider, storageFileId);
        file = tempFile;
      }
      if (file) {
        const info = await videoInfo(file);
        durationMs = info.durationMs;
        if (info.poster) d = await makeDerivatives(info.poster).catch(() => null);
      }
    } else {
      const original = spooled ? await fsp.readFile(spooled) : await provider.download(storageFileId);
      d = await makeDerivatives(await decodable(original, photo.original_name, photo.mime_type));
    }

    let thumbId: string | null = null;
    let previewId: string | null = null;
    if (d) {
      thumbId = await putDerivative(provider, parent, derivativeName(photo.original_name, storageFileId, "thumb"), d.thumb);
      previewId = await putDerivative(provider, parent, derivativeName(photo.original_name, storageFileId, "preview"), d.preview);
      cacheSet(mediaKey(photoId, "thumb"), d.thumb);
      cacheSet(mediaKey(photoId, "preview"), d.preview);
    }

    const isVideo = photo.media_type === "video";
    await query(
      `UPDATE photos SET status = 'ready', width = $2, height = $3,
              taken_at = COALESCE($4, taken_at), sort_at = COALESCE($4, taken_at, sort_at),
              thumb_file_id = $5, preview_file_id = $6, duration_ms = COALESCE($7, duration_ms),
              face_status = CASE WHEN $8 THEN 'skipped' ELSE face_status END,
              spool_path = NULL, ready_at = COALESCE(ready_at, now()), updated_at = now()
        WHERE id = $1`,
      [photoId, d?.width ?? null, d?.height ?? null, d?.takenAt ?? null, thumbId, previewId, durationMs, isVideo],
    );
    await removeSpool(spooled);
    // Everyone else on the event hears about it, in a batch (services/push.ts).
    await notePhotoReady(photo.event_id, photo.uploader_id).catch(() => {});

    if (isVideo) {
      emitStatus(photo.event_id, photoId, { status: "ready", faceStatus: "skipped", mediaType: "video" });
    } else {
      emitStatus(photo.event_id, photoId, { status: "ready", stage: "finding-faces" });
      await enqueueFaces({ photoId });
    }
  } catch (err) {
    if (stored) await markConnection(stored.connId, err);
    const problem = err instanceof StorageError ? err.kind : null;
    if (stored && problem === "full") {
      await markFull(stored.connId);
      // Room for the photo but not for its previews: take it out again, the retry finds another account.
      if (spooled) {
        await query("UPDATE photos SET storage_connection_id = NULL, storage_file_id = NULL, storage_parent_id = NULL WHERE id = $1", [photoId]);
        await stored.provider.trash(stored.fileId).catch(() => {});
      }
    }
    // Nowhere to put it: trying again in a minute won't help. The hourly check sends it on when there's room.
    const waiting = !stored && problem === "full";
    const final = waiting || isLastAttempt(job) || problem === "broken";
    if (!final) {
      emitStatus(photo.event_id, photoId, { status: "processing", stage: "retrying", error: short(err) });
      throw err;
    }
    // The spooled copy is kept, so it can still be stored later (by itself, or with "Retry").
    await query("UPDATE photos SET status = 'failed', error = $2, updated_at = now() WHERE id = $1", [photoId, short(err)]);
    emitStatus(photo.event_id, photoId, { status: "failed", error: short(err) });
  } finally {
    await removeSpool(tempFile);
  }
}

/** Preview bytes for a photo: memory cache, else its file in storage. */
export async function previewBytes(photo: Pick<PhotoJobRow, "id" | "storage_connection_id" | "preview_file_id">) {
  const cached = cacheGet(mediaKey(photo.id, "preview"));
  if (cached) return cached;
  if (!photo.preview_file_id) throw new StorageError("This photo has no preview yet.");
  const { provider } = await photoStorage(photo);
  const bytes = await provider.download(photo.preview_file_id);
  cacheSet(mediaKey(photo.id, "preview"), bytes);
  return bytes;
}

// ─── photo-faces ──────────────────────────────────────────────────────────
async function detectFaces(job: PgBoss.JobWithMetadata<FacesJob>) {
  const { photoId } = job.data;
  const photo = await loadPhoto(photoId);
  if (!photo || photo.status !== "ready") return;

  await query("UPDATE photos SET face_status = 'processing', updated_at = now() WHERE id = $1", [photoId]);
  emitStatus(photo.event_id, photoId, { faceStatus: "processing" });

  try {
    const faces = await extractFaces(await forModel(await previewBytes(photo)));

    const hits = await tx(async (db) => {
      await db.query("DELETE FROM faces WHERE photo_id = $1", [photoId]);
      for (const face of faces) {
        await db.query("INSERT INTO faces (photo_id, event_id, embedding, det_score) VALUES ($1, $2, $3, $4)", [
          photoId,
          photo.event_id,
          toVector(face.embedding),
          face.score,
        ]);
      }
      await db.query(
        "UPDATE photos SET face_status = 'done', face_count = $2, error = NULL, updated_at = now() WHERE id = $1",
        [photoId, faces.length],
      );
      return matchPhoto(photoId, db);
    });

    emitStatus(photo.event_id, photoId, { faceStatus: "done", faceCount: faces.length, matchCount: hits.length });

    // "You're in 6 new photos", in the same batch as the photos themselves.
    await noteMatches(photoId, hits).catch(() => {});

    const byOwner = new Map<string, { id: string; name: string; kind: string }[]>();
    for (const h of hits) {
      const list = byOwner.get(h.owner_id) ?? [];
      list.push({ id: h.person_id, name: h.person_name, kind: h.kind });
      byOwner.set(h.owner_id, list);
    }
    for (const [ownerId, people] of byOwner) {
      toUser(ownerId, "photo:matched", { eventId: photo.event_id, photoId, people });
    }
  } catch (err) {
    const retryable = !(err instanceof ModelError) || err.retryable;
    if (retryable && !isLastAttempt(job)) throw err;
    // A failed detection is recorded as failed, never as "no faces", so hosts can re-run it.
    await query("UPDATE photos SET face_status = 'failed', error = $2, updated_at = now() WHERE id = $1", [
      photoId,
      short(err),
    ]);
    emitStatus(photo.event_id, photoId, { faceStatus: "failed", error: short(err) });
  }
}

/** Trash a photo's thumbnail/preview files and forget their cached bytes. Best effort. */
export async function trashDerivatives(
  provider: StorageProvider | null,
  photo: { id: string; thumb_file_id: string | null; preview_file_id: string | null },
) {
  cacheDelete(mediaKey(photo.id, "thumb"));
  cacheDelete(mediaKey(photo.id, "tile"));
  cacheDelete(mediaKey(photo.id, "preview"));
  if (!provider) return;
  for (const id of [photo.thumb_file_id, photo.preview_file_id]) {
    if (id) await provider.trash(id).catch(() => {});
  }
}

// ─── storage-trash ────────────────────────────────────────────────────────
export async function emptyOut({ connectionId, ids }: TrashJob) {
  const conn = await loadConnection(connectionId).catch(() => null);
  if (!conn) return; // the account was taken off the list
  const provider = providerFor(conn);
  for (const id of ids) {
    try {
      await provider.trash(id);
    } catch (err) {
      if (err instanceof StorageError && err.kind === "missing") continue;
      throw err; // the whole job is tried again: binning twice does no harm
    }
  }
}

// ─── storage-check ────────────────────────────────────────────────────────
/** An account nobody added to is still signed in to this often: MEGA closes free accounts left alone for months. */
const LOOK_EVERY_MS = 6 * 60 * 60_000;
/** A photo that couldn't be stored for this long gives up its copy on the server. */
const WAIT_DAYS = 30;

export async function checkStorage() {
  for (const a of await poolAccounts()) {
    if (a.status !== "ok") continue;
    if (a.space_checked_at && Date.now() - a.space_checked_at.getTime() < LOOK_EVERY_MS) continue;
    await refreshSpace(a).catch((err) => console.warn(`[storage] couldn't look at ${a.provider} account ${a.id}: ${short(err)}`));
  }
  await storeWaiting();

  const stale = await query<{ spool_path: string }>(
    `WITH old AS (
       SELECT id, spool_path FROM photos
        WHERE spool_path IS NOT NULL AND status = 'failed' AND created_at < now() - interval '${WAIT_DAYS} days'
        FOR UPDATE
     )
     UPDATE photos p SET spool_path = NULL FROM old WHERE p.id = old.id
     RETURNING old.spool_path`,
  );
  for (const s of stale) await removeSpool(s.spool_path);
}

/**
 * Start polling the queues this process serves (WORKER_QUEUES). Each `work()`
 * call is one independent loop, so WORKER_CONCURRENCY loops per queue run in
 * parallel — and several worker processes can share the same queues.
 */
export async function startWorkers() {
  const opts = { includeMetadata: true as const, batchSize: 1, pollingIntervalSeconds: 1 };
  const serves = (q: string) => config.workerQueues.has(q);
  for (let i = 0; i < config.WORKER_CONCURRENCY; i++) {
    if (serves("store")) await boss.work<IngestJob>(Q.ingest, opts, async ([job]) => ingest(job!));
    if (serves("faces")) await boss.work<FacesJob>(Q.faces, opts, async ([job]) => detectFaces(job!));
  }
  if (serves("sync")) {
    await boss.work<TrashJob>(Q.trash, { batchSize: 1, pollingIntervalSeconds: 5 }, async ([job]) => emptyOut(job!.data));
    await boss.work(Q.storageCheck, { pollingIntervalSeconds: 30 }, async () => checkStorage());
    await boss.schedule(Q.storageCheck, "17 * * * *");
  }
  return [...config.workerQueues];
}
