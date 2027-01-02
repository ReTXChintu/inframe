import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { requireUser } from "../auth/guard.js";
import { one, query, tx } from "../db/pool.js";
import { joinCode } from "../lib/crypto.js";
import { badRequest, conflict, forbidden, notFound, parse } from "../lib/errors.js";
import { photoUrl } from "../lib/media-urls.js";
import { enqueueFaces, enqueueIngest, enqueueTrash } from "../jobs/queue.js";
import { removeSpool } from "../lib/spool.js";
import { toEvent } from "../realtime/io.js";
import {
  eventAccess,
  guestLimits,
  guestUsage,
  hostAccess,
  ownerAccess,
  ownPhotoPredicate,
  type EventAccess,
  type EventRow,
  type Role,
} from "../services/access.js";
import { eventBytes, eventMaxBytes, poolPaused, trashOf } from "../storage/pool.js";
import { parseId, PERSON_COLUMNS, serializePerson, type PersonRow } from "./shared.js";
import { eventFaces, eventIsOver, eventPeeks, newSince, RECAP_MIN, recapReady } from "../services/moments.js";
import { today } from "./moments.js";

const KINDS = ["trip", "wedding", "party", "other"] as const;
const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a YYYY-MM-DD date.")
  .nullable()
  .optional()
  .transform((v) => v || null);

const eventFields = {
  name: z.string().trim().min(1, "Give the event a name.").max(100),
  kind: z.enum(KINDS),
  startsOn: isoDate,
  endsOn: isoDate,
};

function checkDates(startsOn: string | null | undefined, endsOn: string | null | undefined) {
  if (startsOn && endsOn && endsOn < startsOn) throw badRequest("The end date is before the start date.");
}

export async function uniqueJoinCode(): Promise<string> {
  for (let i = 0; i < 5; i++) {
    const code = joinCode();
    if (!(await one("SELECT 1 FROM events WHERE join_code = $1", [code]))) return code;
  }
  throw new Error("Could not allocate a join code");
}

const coverUrl = (photoId: string | null) => (photoId ? photoUrl(photoId, "thumb") : null);
/** The whole picture, for a cover drawn wider than the 480 px square. */
const coverLargeUrl = (photoId: string | null, variant: "tile" | "preview") => (photoId ? photoUrl(photoId, variant) : null);

/** The app (Trippin) this event is linked to, if any — `linked: false` once it was unlinked. */
const externalLink = (e: Pick<EventRow, "external_source" | "external_url" | "external_linked">) =>
  e.external_source ? { source: e.external_source, url: e.external_url, linked: e.external_linked === true } : null;

interface Counts {
  all: number;
  videos: number;
  me: number;
  favorites: number;
  uploads: number;
  members: number;
  failed: number;
  processing: number;
}

async function eventDetail(access: EventAccess, userId: string, day = new Date().toISOString().slice(0, 10)) {
  const e = access.event;
  const counts = (await one<Counts>(
    `SELECT
       (SELECT count(*)::int FROM photos p WHERE p.event_id = $1 AND p.status = 'ready') AS all,
       (SELECT count(*)::int FROM photos p WHERE p.event_id = $1 AND p.status = 'ready' AND p.media_type = 'video') AS videos,
       (SELECT count(*)::int FROM photo_matches pm JOIN photos p ON p.id = pm.photo_id
          JOIN people pp ON pp.id = pm.person_id
         WHERE p.event_id = $1 AND p.status = 'ready' AND pp.owner_id = $2 AND pp.kind = 'self') AS me,
       (SELECT count(*)::int FROM favorites f JOIN photos p ON p.id = f.photo_id
         WHERE p.event_id = $1 AND p.status = 'ready' AND f.user_id = $2) AS favorites,
       (SELECT count(*)::int FROM photos p WHERE p.event_id = $1 AND p.status = 'ready' AND p.uploader_id = $2) AS uploads,
       (SELECT count(*)::int FROM event_members m WHERE m.event_id = $1) AS members,
       (SELECT count(*)::int FROM photos p WHERE p.event_id = $1 AND (p.status = 'failed' OR p.face_status = 'failed')) AS failed,
       (SELECT count(*)::int FROM photos p WHERE p.event_id = $1
          AND (p.status IN ('pending', 'processing') OR (p.status = 'ready' AND p.face_status IN ('pending', 'processing')))) AS processing`,
    [e.id, userId],
  ))!;

  const folders = access.canViewAll
    ? await query<{ id: string; name: string; count: number }>(
        `SELECT f.id, f.name, count(p.id)::int AS count
           FROM folders f LEFT JOIN photos p ON p.folder_id = f.id AND p.status = 'ready'
          WHERE f.event_id = $1 GROUP BY f.id ORDER BY lower(f.name)`,
        [e.id],
      )
    : [];

  const people = await query<PersonRow & { event_count: number }>(
    `SELECT ${PERSON_COLUMNS},
            (SELECT count(*)::int FROM photo_matches pm JOIN photos p ON p.id = pm.photo_id
              WHERE pm.person_id = pp.id AND p.event_id = $2 AND p.status = 'ready') AS event_count
       FROM people pp WHERE pp.owner_id = $1
      ORDER BY (pp.kind = 'self') DESC, pp.created_at`,
    [userId, e.id],
  );

  const paused = await poolPaused();
  const owner = await one<{ id: string; name: string }>("SELECT id, name FROM users WHERE id = $1", [e.owner_id]);

  // A guest sees how much of the event's per-guest allowance they have left; hosts have no cap.
  const limits = guestLimits(e);
  const guestAllowance = access.isHost ? null : { ...limits, ...(await guestUsage(e.id, userId)) };

  const autoCover = access.canViewAll && !e.cover_photo_id
    ? (await one<{ id: string }>(
        "SELECT id FROM photos WHERE event_id = $1 AND status = 'ready' ORDER BY sort_at DESC LIMIT 1",
        [e.id],
      ))?.id ?? null
    : null;

  return {
    id: e.id,
    name: e.name,
    kind: e.kind,
    startsOn: e.starts_on,
    endsOn: e.ends_on,
    createdAt: e.created_at,
    owner,
    role: access.role,
    isHost: access.isHost,
    isOwner: access.isOwner,
    can: {
      viewAll: access.canViewAll,
      upload: access.canUpload && !paused,
      faceSearch: access.canFaceSearch,
    },
    settings: {
      joinEnabled: e.join_enabled,
      guestUploads: e.guest_uploads,
      guestsSeeAll: e.guests_see_all,
      faceSearch: e.face_search,
      // Per guest, in all. null = no limit.
      guestMaxItems: limits.maxItems,
      guestMaxBytes: limits.maxBytes,
    },
    guestAllowance,
    joinCode: access.isHost || e.join_enabled ? e.join_code : null,
    coverPhotoId: e.cover_photo_id,
    coverUrl: coverUrl(e.cover_photo_id ?? autoCover),
    coverLargeUrl: coverLargeUrl(e.cover_photo_id ?? autoCover, "preview"),
    external: externalLink(e),
    storage: {
      /** New photos can be added (the same for every event). Otherwise `paused` says why. */
      connected: !paused,
      paused,
      // For hosts: how much of what the event may hold is used.
      usedBytes: access.isHost ? await eventBytes(e.id) : null,
      maxBytes: access.isHost ? eventMaxBytes(e) : null,
    },
    counts: {
      all: access.canViewAll ? counts.all : null,
      /** Of those, how many are videos (videos aren't searched for faces). */
      videos: access.canViewAll ? counts.videos : null,
      me: counts.me,
      favorites: counts.favorites,
      uploads: counts.uploads,
      members: counts.members,
      failed: access.isHost ? counts.failed : null,
      processing: access.isHost ? counts.processing : null,
    },
    /** What others added since your last visit (POST /api/events/:id/seen marks one). `since` null = you haven't opened it yet. */
    newSince: await newSince(access, userId),
    /** The event is over and has enough photos: GET /api/events/:id/recap has the cards. */
    recapReady: await recapReady(access, day),
    /** The first few people, for a row of faces. */
    faces: (await eventFaces(userId, [e.id])).get(e.id) ?? [],
    folders,
    people: people.map((p) => ({ ...serializePerson(p), eventCount: p.event_count })),
  };
}

export async function eventRoutes(app: FastifyInstance) {
  app.addHook("preHandler", requireUser);

  app.get("/api/events", async (req) => {
    const rows = await query<EventRow & {
      role: Role;
      photo_count: number;
      member_count: number;
      my_count: number;
      cover_id: string | null;
      video_count: number;
      new_count: number;
      new_mine: number;
    }>(
      `SELECT e.*, m.role,
              (SELECT count(*)::int FROM photos p WHERE p.event_id = e.id AND p.status = 'ready' AND p.media_type = 'video') AS video_count,
              fresh.n AS new_count, fresh.mine AS new_mine,
              (SELECT count(*)::int FROM photos p WHERE p.event_id = e.id AND p.status = 'ready') AS photo_count,
              (SELECT count(*)::int FROM event_members mm WHERE mm.event_id = e.id) AS member_count,
              (SELECT count(*)::int FROM photo_matches pm JOIN photos p ON p.id = pm.photo_id
                 JOIN people pp ON pp.id = pm.person_id
                WHERE p.event_id = e.id AND p.status = 'ready' AND pp.owner_id = $1 AND pp.kind = 'self') AS my_count,
              COALESCE(e.cover_photo_id, CASE WHEN m.role <> 'member' OR e.guests_see_all THEN
                (SELECT p.id FROM photos p WHERE p.event_id = e.id AND p.status = 'ready' ORDER BY p.sort_at DESC LIMIT 1)
              END) AS cover_id
         FROM events e
         JOIN event_members m ON m.event_id = e.id AND m.user_id = $1
         -- Added by others since this person last opened it, and how many of those they're in.
         CROSS JOIN LATERAL (
           SELECT count(*)::int AS n,
                  count(*) FILTER (WHERE (m.role <> 'member' OR e.face_search) AND EXISTS (SELECT 1 FROM photo_matches pm JOIN people pp ON pp.id = pm.person_id
                                                  WHERE pm.photo_id = p.id AND pp.owner_id = $1 AND pp.kind = 'self'))::int AS mine
             FROM photos p
            WHERE p.event_id = e.id AND p.status = 'ready' AND COALESCE(p.ready_at, p.created_at) > m.last_seen_at
              AND p.uploader_id IS DISTINCT FROM $1 AND (m.role <> 'member' OR e.guests_see_all OR ${ownPhotoPredicate("$1")})
         ) fresh
        ORDER BY COALESCE(e.starts_on, e.created_at::date) DESC, e.created_at DESC`,
      [req.user.id],
    );
    const day = parse(z.object({ today }), req.query).today;
    const peeks = await eventPeeks(req.user.id, 4);
    const faces = await eventFaces(req.user.id, rows.map((e) => e.id));
    return {
      events: rows.map((e) => ({
        id: e.id,
        name: e.name,
        kind: e.kind,
        startsOn: e.starts_on,
        endsOn: e.ends_on,
        createdAt: e.created_at,
        role: e.role,
        photoCount: e.photo_count,
        videoCount: e.video_count,
        /** Added by others since you last opened it, and how many of those you're in. */
        newCount: e.new_count,
        newMine: e.new_mine,
        recapReady: (e.role !== "member" || e.guests_see_all) && eventIsOver(e, day) && e.photo_count >= RECAP_MIN,
        /** Its newest photos (at most four) and first people (at most five). */
        photos: peeks.get(e.id) ?? [],
        faces: faces.get(e.id) ?? [],
        memberCount: e.member_count,
        myCount: e.my_count,
        coverUrl: coverUrl(e.cover_id),
        coverLargeUrl: coverLargeUrl(e.cover_id, "tile"),
        external: externalLink(e),
      })),
    };
  });

  app.post("/api/events", async (req, reply) => {
    const body = parse(z.object(eventFields), req.body);
    checkDates(body.startsOn, body.endsOn);
    const code = await uniqueJoinCode();
    const event = await tx(async (db) => {
      const row = await one<{ id: string }>(
        "INSERT INTO events (owner_id, name, kind, starts_on, ends_on, join_code) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id",
        [req.user.id, body.name, body.kind, body.startsOn, body.endsOn, code],
        db,
      );
      await db.query("INSERT INTO event_members (event_id, user_id, role) VALUES ($1, $2, 'owner')", [row!.id, req.user.id]);
      return row!;
    });
    reply.code(201);
    return { event: await eventDetail(await eventAccess(event.id, req.user.id), req.user.id) };
  });

  app.get("/api/events/:id", async (req) => {
    const access = await eventAccess(parseId(req.params), req.user.id);
    return { event: await eventDetail(access, req.user.id, parse(z.object({ today }), req.query).today) };
  });

  app.patch("/api/events/:id", async (req) => {
    const id = parseId(req.params);
    const access = await hostAccess(id, req.user.id);
    const body = parse(
      z.object({
        ...eventFields,
        joinEnabled: z.boolean(),
        guestUploads: z.boolean(),
        guestsSeeAll: z.boolean(),
        faceSearch: z.boolean(),
        coverPhotoId: z.string().uuid().nullable(),
        // Per-guest upload caps; null lifts one. The owner's call, not a co-host's.
        guestMaxItems: z.number().int().min(1, "At least 1 photo.").max(1_000_000).nullable(),
        guestMaxBytes: z.number().int().min(1024 * 1024, "At least 1 MB.").max(1024 ** 5).nullable(),
      }).partial(),
      req.body,
    );
    if ((body.guestMaxItems !== undefined || body.guestMaxBytes !== undefined) && !access.isOwner) {
      throw forbidden("Only the event owner can change what guests may upload.");
    }
    checkDates(
      body.startsOn !== undefined ? body.startsOn : access.event.starts_on,
      body.endsOn !== undefined ? body.endsOn : access.event.ends_on,
    );
    if (body.coverPhotoId && !(await one("SELECT 1 FROM photos WHERE id = $1 AND event_id = $2", [body.coverPhotoId, id]))) {
      throw badRequest("That photo isn't in this event.");
    }
    const columns: Record<string, unknown> = {
      name: body.name,
      kind: body.kind,
      starts_on: body.startsOn,
      ends_on: body.endsOn,
      join_enabled: body.joinEnabled,
      guest_uploads: body.guestUploads,
      guests_see_all: body.guestsSeeAll,
      face_search: body.faceSearch,
      cover_photo_id: body.coverPhotoId,
      guest_max_items: body.guestMaxItems,
      guest_max_bytes: body.guestMaxBytes,
    };
    const sets: string[] = [];
    const params: unknown[] = [id];
    for (const [col, value] of Object.entries(columns)) {
      if (value === undefined) continue;
      params.push(value);
      sets.push(`${col} = $${params.length}`);
    }
    if (sets.length) await query(`UPDATE events SET ${sets.join(", ")}, updated_at = now() WHERE id = $1`, params);
    toEvent(id, "event:updated", { eventId: id });
    return { event: await eventDetail(await eventAccess(id, req.user.id), req.user.id) };
  });

  /** Re-run work for photos that failed, or (scope=all) face detection for every photo. */
  app.post("/api/events/:id/reprocess", async (req) => {
    const id = parseId(req.params);
    await hostAccess(id, req.user.id);
    const { scope } = parse(z.object({ scope: z.enum(["failed", "all"]).default("failed") }), req.body ?? {});
    const ingest = await query<{ id: string }>(
      "UPDATE photos SET status = 'pending', error = NULL WHERE event_id = $1 AND status = 'failed' RETURNING id",
      [id],
    );
    const faces = await query<{ id: string }>(
      `UPDATE photos SET face_status = 'pending', error = NULL
        WHERE event_id = $1 AND status = 'ready' ${scope === "failed" ? "AND face_status = 'failed'" : ""}
        RETURNING id`,
      [id],
    );
    for (const p of ingest) await enqueueIngest({ photoId: p.id });
    for (const p of faces) await enqueueFaces({ photoId: p.id });
    return { queued: ingest.length + faces.length };
  });

  app.post("/api/events/:id/join-code", async (req) => {
    const id = parseId(req.params);
    await hostAccess(id, req.user.id);
    const code = await uniqueJoinCode();
    await query("UPDATE events SET join_code = $2, updated_at = now() WHERE id = $1", [id, code]);
    return { joinCode: code };
  });

  /** Removes the event for everyone; its files go in the bin of the accounts that kept them. */
  app.delete("/api/events/:id", async (req) => {
    const id = parseId(req.params);
    await ownerAccess(id, req.user.id);
    const trash = await trashOf([id]);
    const spooled = await query<{ spool_path: string }>("SELECT spool_path FROM photos WHERE event_id = $1 AND spool_path IS NOT NULL", [id]);
    await query("DELETE FROM events WHERE id = $1", [id]);
    await enqueueTrash(trash);
    for (const s of spooled) await removeSpool(s.spool_path);
    toEvent(id, "event:deleted", { eventId: id });
    return { ok: true };
  });

  // ─── Albums ────────────────────────────────────────────────────────────
  const folderName = z.object({ name: z.string().trim().min(1, "Name the album.").max(80) });

  app.post("/api/events/:id/folders", async (req, reply) => {
    const id = parseId(req.params);
    await hostAccess(id, req.user.id);
    const { name } = parse(folderName, req.body);
    const row = await one<{ id: string; name: string }>(
      "INSERT INTO folders (event_id, name) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING id, name",
      [id, name],
    );
    if (!row) throw conflict("There's already an album with that name.");
    toEvent(id, "event:updated", { eventId: id });
    reply.code(201);
    return { folder: { ...row, count: 0 } };
  });

  app.patch("/api/folders/:id", async (req) => {
    const folderId = parseId(req.params);
    const folder = await one<{ event_id: string }>("SELECT event_id FROM folders WHERE id = $1", [folderId]);
    if (!folder) throw notFound("Album");
    await hostAccess(folder.event_id, req.user.id);
    const { name } = parse(folderName, req.body);
    const clash = await one("SELECT 1 FROM folders WHERE event_id = $1 AND lower(name) = lower($2) AND id <> $3", [
      folder.event_id,
      name,
      folderId,
    ]);
    if (clash) throw conflict("There's already an album with that name.");
    await query("UPDATE folders SET name = $2 WHERE id = $1", [folderId, name]);
    toEvent(folder.event_id, "event:updated", { eventId: folder.event_id });
    return { ok: true };
  });

  /** Deletes the album only; its photos stay in the event (and the sub-folder stays where it is). */
  app.delete("/api/folders/:id", async (req) => {
    const folderId = parseId(req.params);
    const folder = await one<{ event_id: string }>("SELECT event_id FROM folders WHERE id = $1", [folderId]);
    if (!folder) throw notFound("Album");
    await hostAccess(folder.event_id, req.user.id);
    await query("DELETE FROM folders WHERE id = $1", [folderId]);
    toEvent(folder.event_id, "event:updated", { eventId: folder.event_id });
    return { ok: true };
  });
}
