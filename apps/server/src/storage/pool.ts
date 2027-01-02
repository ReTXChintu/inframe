import { one, query, tx } from "../db/pool.js";
import { badRequest, conflict } from "../lib/errors.js";
import { setting } from "../services/settings.js";
import { forgetMegaSession } from "./mega.js";
import { markConnection, providerFor, StorageError, type ConnectionRow } from "./index.js";
import type { StorageProvider } from "./types.js";

/*
 * The accounts every event's photos go to. The super admin connects them and sets their order;
 * a new photo goes to the first one that works and has room for it. Each photo remembers its
 * account, so an event can carry on in the next one when the first fills up.
 *
 * Once an account holds a photo its place in the order is fixed; the ones not used yet can still
 * be moved around it.
 */

export interface PoolAccount extends ConnectionRow {
  position: number;
  used_at: Date | null;
  max_bytes: string | null;
  space_used: string | null;
  space_total: string | null;
  space_checked_at: Date | null;
  full_at: Date | null;
  updated_at: Date;
  /** What InFrame keeps in it (originals). */
  kept_bytes: string;
  kept_photos: number;
}

/** Left free in every account: previews, and several files arriving at once. */
const RESERVE = 64 * 1024 * 1024;
/** With less room than this an account counts as full. */
const SMALLEST = 20 * 1024 * 1024;
const FRESH_MS = 10 * 60_000;
const FULL_FOR_MS = 60 * 60_000;

/** Every account of the shared list, first to fill first. */
export async function poolAccounts(): Promise<PoolAccount[]> {
  return query<PoolAccount>(
    `SELECT c.*, COALESCE(k.bytes, 0)::text AS kept_bytes, COALESCE(k.n, 0)::int AS kept_photos
       FROM storage_connections c
       LEFT JOIN (SELECT storage_connection_id AS id, sum(size_bytes) AS bytes, count(*) AS n
                    FROM photos WHERE storage_connection_id IS NOT NULL GROUP BY 1) k ON k.id = c.id
      WHERE c.position IS NOT NULL
      ORDER BY c.position, c.created_at`,
  );
}

const num = (v: string | number | null) => (v === null ? null : Number(v));

/** The most the account can hold for us: its own size or the admin's cap. Infinity = no limit known. */
export const sizeOf = (a: PoolAccount) => Math.min(num(a.space_total) ?? Infinity, num(a.max_bytes) ?? Infinity);

/** How many more bytes of photos fit. Infinity = no limit known. */
export function roomIn(a: PoolAccount, now = Date.now()): number {
  if (a.full_at && now - a.full_at.getTime() < FULL_FOR_MS) return 0;
  const total = num(a.space_total);
  const own = total === null ? Infinity : total - (num(a.space_used) ?? 0) - RESERVE;
  const cap = a.max_bytes === null ? Infinity : Number(a.max_bytes) - Number(a.kept_bytes);
  return Math.max(0, Math.min(own, cap));
}

export const isFull = (a: PoolAccount) => roomIn(a) < SMALLEST;

/** Ask the account how full it is. Signing in is part of it, which also keeps free MEGA accounts active. */
export async function refreshSpace(a: ConnectionRow): Promise<void> {
  try {
    const space = (await providerFor(a).space?.()) ?? null;
    await query(
      `UPDATE storage_connections SET space_used = $2, space_total = $3, space_checked_at = now(), full_at = NULL,
              status = 'ok', last_error = NULL WHERE id = $1`,
      [a.id, space?.used ?? null, space?.total ?? null],
    );
  } catch (err) {
    await markConnection(a.id, err);
    throw err;
  }
}

/**
 * The account the next file goes to: the first in order that works and has `size` bytes of room,
 * leaving out those in `skip`. Undefined when there's none.
 */
export async function nextAccount(size: number, skip: ReadonlySet<string> = new Set()): Promise<PoolAccount | undefined> {
  for (let a of await poolAccounts()) {
    if (skip.has(a.id) || a.status !== "ok") continue;
    if (!a.space_checked_at || Date.now() - a.space_checked_at.getTime() > FRESH_MS) {
      try {
        await refreshSpace(a);
      } catch (err) {
        if (err instanceof StorageError && err.connectionBroken) continue;
        // Can't be reached just now: go by what it said last. The upload itself is retried.
      }
      const again = (await poolAccounts()).find((x) => x.id === a.id);
      if (!again) continue;
      a = again;
    }
    if (roomIn(a) >= size) return a;
  }
  return undefined;
}

/** A photo went in: the account is in use from now on, and that much fuller. */
export async function noteStored(connectionId: string, size: number): Promise<void> {
  await query(
    "UPDATE storage_connections SET used_at = COALESCE(used_at, now()), space_used = space_used + $2 WHERE id = $1",
    [connectionId, size],
  );
}

export const markFull = (connectionId: string) => query("UPDATE storage_connections SET full_at = now() WHERE id = $1", [connectionId]);

// ─── Is there anywhere for a new photo to go? ─────────────────────────────

export type Paused = "setup" | "full" | "broken";

/** Why nothing new can be added right now, or null when it can. */
export async function poolPaused(): Promise<Paused | null> {
  const accounts = await poolAccounts();
  if (!accounts.length) return "setup";
  const working = accounts.filter((a) => a.status === "ok");
  if (!working.length) return "broken";
  return working.some((a) => !isFull(a)) ? null : "full";
}

export const PAUSED_TEXT: Record<Paused, string> = {
  setup: "New photos can't be added yet: whoever runs this InFrame still has to connect a place to keep them.",
  full: "New photos are paused: InFrame's storage is full. Whoever runs it has been told.",
  broken: "New photos are paused: InFrame can't reach its storage. Whoever runs it has been told.",
};

// ─── How much one event may hold ──────────────────────────────────────────

export const defaultEventBytes = () => Number(setting("storage.eventMaxBytes")) || 25 * 1024 ** 3;

export const eventMaxBytes = (e: { storage_max_bytes: string | number | null }) => num(e.storage_max_bytes) ?? defaultEventBytes();

/** Everything in the event, and what's on its way in (failed uploads don't count). */
export async function eventBytes(eventId: string): Promise<number> {
  const row = await one<{ bytes: string }>(
    "SELECT COALESCE(sum(size_bytes), 0)::text AS bytes FROM photos WHERE event_id = $1 AND status <> 'failed'",
    [eventId],
  );
  return Number(row!.bytes);
}

// ─── Folders ──────────────────────────────────────────────────────────────

/** The event's folder in this account, made on first use. */
export async function eventFolder(eventId: string, conn: ConnectionRow, provider: StorageProvider): Promise<string> {
  const find = () =>
    one<{ remote_id: string }>("SELECT remote_id FROM event_storage_folders WHERE event_id = $1 AND connection_id = $2", [eventId, conn.id]);
  const known = await find();
  if (known) return known.remote_id;
  const event = await one<{ name: string }>("SELECT name FROM events WHERE id = $1", [eventId]);
  const made = await provider.createFolder(`InFrame · ${event?.name ?? "Event"}`);
  const row = await one(
    "INSERT INTO event_storage_folders (event_id, connection_id, remote_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING RETURNING 1",
    [eventId, conn.id, made.id],
  );
  if (row) return made.id;
  // Another worker was first: use theirs.
  await provider.trash(made.id).catch(() => {});
  return (await find())!.remote_id;
}

/** The album's sub-folder in this account, made on first use; the event's own folder for a photo in no album. */
export async function albumFolder(albumId: string | null, root: string, conn: ConnectionRow, provider: StorageProvider): Promise<string> {
  const album = albumId
    ? await one<{ name: string; remote_id: string | null }>(
        `SELECT f.name, s.remote_id FROM folders f
           LEFT JOIN album_storage_folders s ON s.folder_id = f.id AND s.connection_id = $2
          WHERE f.id = $1`,
        [albumId, conn.id],
      )
    : undefined;
  if (!album) return root;
  if (album.remote_id) return album.remote_id;
  const id = await provider.ensureSubfolder(root, album.name);
  await query("INSERT INTO album_storage_folders (folder_id, connection_id, remote_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING", [albumId, conn.id, id]);
  return id;
}

/** Someone deleted the event's folder in the account itself: make a new one next time. */
export async function forgetFolders(eventId: string, connectionId: string) {
  await query("DELETE FROM event_storage_folders WHERE event_id = $1 AND connection_id = $2", [eventId, connectionId]);
  await query(
    "DELETE FROM album_storage_folders WHERE connection_id = $2 AND folder_id IN (SELECT id FROM folders WHERE event_id = $1)",
    [eventId, connectionId],
  );
}

// ─── The super admin's list ───────────────────────────────────────────────

/** Adds an account at the end of the list, or renews the sign-in of one that's already there. */
export async function saveAccount(provider: ConnectionRow["provider"], label: string, secret: string, adminId: string): Promise<{ id: string; added: boolean }> {
  const saved = await tx(async (db) => {
    await db.query("SELECT pg_advisory_xact_lock(727002)");
    const existing = await one<{ id: string }>(
      `UPDATE storage_connections SET secret = $3, status = 'ok', last_error = NULL, updated_at = now()
        WHERE id = (SELECT id FROM storage_connections WHERE provider = $1 AND lower(account_label) = lower($2) AND position IS NOT NULL LIMIT 1)
        RETURNING id`,
      [provider, label, secret],
      db,
    );
    if (existing) return { id: existing.id, added: false };
    const row = await one<{ id: string }>(
      `INSERT INTO storage_connections (added_by, provider, account_label, secret, position)
       VALUES ($1, $2, $3, $4, (SELECT COALESCE(max(position), 0) + 1 FROM storage_connections)) RETURNING id`,
      [adminId, provider, label, secret],
      db,
    );
    return { id: row!.id, added: true };
  });
  if (provider === "mega") forgetMegaSession(saved.id);
  return saved;
}

/** Sets the order. An account in use must stay exactly where it is. */
export async function reorder(ids: string[]): Promise<void> {
  await tx(async (db) => {
    await db.query("SELECT pg_advisory_xact_lock(727002)");
    const now = (
      await db.query<{ id: string; account_label: string; used_at: Date | null }>(
        "SELECT id, account_label, used_at FROM storage_connections WHERE position IS NOT NULL ORDER BY position, created_at FOR UPDATE",
      )
    ).rows;
    if (ids.length !== now.length || new Set(ids).size !== ids.length || now.some((a) => !ids.includes(a.id))) {
      throw conflict("The list of accounts has changed. Look at it again and set the order once more.");
    }
    const moved = now.find((a, i) => a.used_at && ids[i] !== a.id);
    if (moved) throw conflict(`${moved.account_label} already holds photos, so its place in the order is fixed.`);
    for (const [i, id] of ids.entries()) await db.query("UPDATE storage_connections SET position = $2 WHERE id = $1", [id, i + 1]);
  });
}

/** Takes an account off the list. Only an empty one: its photos could never be opened again. */
export async function removeAccount(id: string): Promise<void> {
  const a = (await poolAccounts()).find((x) => x.id === id);
  if (!a) return;
  if (a.kept_photos > 0) {
    throw badRequest(`${a.account_label} holds ${a.kept_photos.toLocaleString("en-IN")} ${a.kept_photos === 1 ? "photo" : "photos"}. They'd be lost to everyone, so it has to stay.`);
  }
  // A photo stored in this very moment stops the delete (photos.storage_connection_id is RESTRICT).
  await query("DELETE FROM storage_connections WHERE id = $1", [id]);
  if (a.provider === "mega") forgetMegaSession(id);
}

// ─── Binning what a deleted event leaves behind ───────────────────────────

export interface TrashJob {
  connectionId: string;
  ids: string[];
}

/** What to bin in the accounts when these events go. Read it before deleting them. */
export async function trashOf(eventIds: string[]): Promise<TrashJob[]> {
  const folders = await query<{ connection_id: string; remote_id: string }>(
    "SELECT connection_id, remote_id FROM event_storage_folders WHERE event_id = ANY($1::uuid[]) AND own",
    [eventIds],
  );
  const files = await query<{ connection_id: string; ids: (string | null)[] }>(
    `SELECT p.storage_connection_id AS connection_id, ARRAY[p.storage_file_id, p.thumb_file_id, p.preview_file_id] AS ids
       FROM photos p LEFT JOIN event_storage_folders f ON f.event_id = p.event_id AND f.connection_id = p.storage_connection_id
      WHERE p.event_id = ANY($1::uuid[]) AND p.storage_file_id IS NOT NULL AND p.storage_connection_id IS NOT NULL AND f.own IS NOT TRUE`,
    [eventIds],
  );
  const byAccount = new Map<string, string[]>();
  const add = (id: string, more: (string | null)[]) =>
    byAccount.set(id, [...(byAccount.get(id) ?? []), ...more.filter((x): x is string => Boolean(x))]);
  for (const f of folders) add(f.connection_id, [f.remote_id]);
  for (const f of files) add(f.connection_id, f.ids);
  const jobs: TrashJob[] = [];
  for (const [connectionId, ids] of byAccount) {
    for (let i = 0; i < ids.length; i += 100) jobs.push({ connectionId, ids: ids.slice(i, i + 100) });
  }
  return jobs;
}
