import { one, query } from "../db/pool.js";
import { ownPhotoPredicate, type EventAccess, type Role } from "./access.js";
import { DAY_SQL, galleryFilter, type GalleryQuery } from "./gallery.js";
import { PHOTO_COLUMNS, PHOTO_JOINS, encodeCursor, serializePhoto, type PhotoDto, type PhotoRow } from "./photos.js";

/*
 * The redesigned app's moments, all worked out from photos that are already there: the event as a
 * story in chapters, who added how many, the recap after it ends, your photos across events, and
 * "one year ago today". Nothing here names another guest found in a photo, and favourites stay
 * their owner's.
 */

/** What a member may see of an event's photos (alias `p`), as SQL. `$1` = viewer. */
const visible = (access: Pick<EventAccess, "canViewAll">) => (access.canViewAll ? "TRUE" : ownPhotoPredicate("$1"));

/** For queries across events: `m` = the viewer's membership, `e` = the event. */
const VISIBLE_ANYWHERE = `(m.role <> 'member' OR e.guests_see_all OR ${ownPhotoPredicate("$1")})`;

export interface Adder {
  userId: string;
  name: string;
  isYou: boolean;
  count: number;
}

// ─── The event as a story ────────────────────────────────────────────────

export interface Chapter {
  /** "2027-01-26", "later" (no date in the file), "album:<id>" or "unfiled". */
  key: string;
  kind: "day" | "later" | "album" | "unfiled";
  folderId: string | null;
  /** The album's name; days are named by the client. */
  title: string | null;
  /** First and last day of the photos in it that say when they were taken. */
  from: string | null;
  to: string | null;
  photos: number;
  videos: number;
  /** Added by others since `since`. */
  fresh: number;
  /** Most first, at most four. */
  addedBy: Adder[];
  /** The first few, ready to show; `nextCursor` carries on from there in GET /api/events/:id/photos. */
  items: PhotoDto[];
  nextCursor: string | null;
}

export interface StoryOptions extends GalleryQuery {
  group: "day" | "album" | "auto";
  preview: number;
  since?: Date | null;
}

export async function eventStory(access: EventAccess, userId: string, o: StoryOptions): Promise<{ group: "day" | "album"; chapters: Chapter[] }> {
  const filter = await galleryFilter(access, userId, o);
  const params: unknown[] = [userId, ...filter.params];
  const where = ["p.status = 'ready'", ...filter.where];
  if (filter.ownOnly) where.push(ownPhotoPredicate("$1"));
  const from = `FROM photos p ${PHOTO_JOINS} WHERE ${where.join(" AND ")}`;

  let group: "day" | "album" = o.group === "album" ? "album" : "day";
  if (o.group === "auto") {
    // A wedding sorted into albums reads as Haldi, Sangeet, Varmala; a trip reads by day.
    const a = (await one<{ albums: number; filed: number; all: number }>(
      `SELECT count(DISTINCT folder_id)::int AS albums, count(folder_id)::int AS filed, count(*)::int AS all
         FROM photos WHERE event_id = $1 AND status = 'ready'`,
      [access.event.id],
    ))!;
    if (a.albums >= 2 && a.filed * 2 > a.all) group = "album";
  }
  const key = group === "album" ? "COALESCE('album:' || p.folder_id::text, 'unfiled')" : `COALESCE(${DAY_SQL}, 'later')`;

  interface Row {
    key: string;
    folder_id: string | null;
    title: string | null;
    from_day: string | null;
    to_day: string | null;
    photos: number;
    videos: number;
    fresh: number;
    first_at: Date;
  }
  const chapters = await query<Row>(
    `SELECT x.*, f.name AS title FROM (
       SELECT ${key} AS key, ${group === "album" ? "p.folder_id" : "NULL::uuid"} AS folder_id,
              min(${DAY_SQL}) AS from_day, max(${DAY_SQL}) AS to_day,
              count(*) FILTER (WHERE p.media_type <> 'video')::int AS photos,
              count(*) FILTER (WHERE p.media_type = 'video')::int AS videos,
              count(*) FILTER (WHERE COALESCE(p.ready_at, p.created_at) > $${params.length + 1}::timestamptz
                                 AND p.uploader_id IS DISTINCT FROM $1)::int AS fresh,
              COALESCE(min(p.taken_at), min(p.sort_at)) AS first_at
         ${from} GROUP BY 1, 2
     ) x LEFT JOIN folders f ON f.id = x.folder_id`,
    [...params, o.since ?? null],
  );
  const adders = await query<{ key: string; user_id: string; name: string; n: number }>(
    `SELECT ${key} AS key, p.uploader_id AS user_id, u.name, count(*)::int AS n
       FROM photos p ${PHOTO_JOINS} JOIN users u ON u.id = p.uploader_id WHERE ${where.join(" AND ")}
      GROUP BY 1, 2, 3 ORDER BY n DESC, lower(u.name)`,
    params,
  );
  const dir = o.order === "newest" ? "DESC" : "ASC";
  const shown = await query<PhotoRow & { chapter: string }>(
    `SELECT * FROM (
       SELECT ${PHOTO_COLUMNS}, ${key} AS chapter,
              row_number() OVER (PARTITION BY ${key} ORDER BY p.sort_at ${dir}, p.id ${dir}) AS rn
         ${from}
     ) x WHERE rn <= $${params.length + 1} ORDER BY sort_at ${dir}, id ${dir}`,
    [...params, o.preview],
  );

  // Dated chapters in order of time, the undated ones after them.
  const undated = (c: Row) => c.key === "later" || c.key === "unfiled";
  chapters.sort((a, b) => {
    if (undated(a) !== undated(b)) return undated(a) ? 1 : -1;
    const d = a.first_at.getTime() - b.first_at.getTime();
    return o.order === "newest" ? -d : d;
  });

  return {
    group,
    chapters: chapters.map((c) => {
      const rows = shown.filter((p) => p.chapter === c.key);
      return {
        key: c.key,
        kind: c.key === "later" ? "later" : c.key === "unfiled" ? "unfiled" : group,
        folderId: c.folder_id,
        title: c.title,
        from: c.from_day,
        to: c.to_day,
        photos: c.photos,
        videos: c.videos,
        fresh: c.fresh,
        addedBy: adders
          .filter((a) => a.key === c.key)
          .slice(0, 4)
          .map((a) => ({ userId: a.user_id, name: a.name, isYou: a.user_id === userId, count: a.n })),
        items: rows.map(serializePhoto),
        nextCursor: rows.length < c.photos + c.videos && rows.length > 0 ? encodeCursor(rows[rows.length - 1]!) : null,
      };
    }),
  };
}

// ─── New since you last looked ───────────────────────────────────────────

/** Photos others added that you may see and haven't yet, and how many you're in. `since` null = you've never opened it. */
export async function newSince(access: EventAccess, userId: string) {
  const seen = await one<{ last_seen_at: Date | null }>("SELECT last_seen_at FROM event_members WHERE event_id = $1 AND user_id = $2", [
    access.event.id,
    userId,
  ]);
  const since = seen?.last_seen_at ?? null;
  if (!since) return { since: null, count: 0, mine: 0 };
  const row = await one<{ n: number; mine: number }>(
    `SELECT count(*)::int AS n,
            count(*) FILTER (WHERE EXISTS (SELECT 1 FROM photo_matches pm JOIN people pp ON pp.id = pm.person_id
                                            WHERE pm.photo_id = p.id AND pp.owner_id = $1 AND pp.kind = 'self'))::int AS mine
       FROM photos p
      WHERE p.event_id = $2 AND p.status = 'ready' AND COALESCE(p.ready_at, p.created_at) > $3
        AND p.uploader_id IS DISTINCT FROM $1 AND ${visible(access)}`,
    [userId, access.event.id, since],
  );
  // With face search off for guests, not even the number of photos they're in is told.
  return { since, count: row?.n ?? 0, mine: access.canFaceSearch ? (row?.mine ?? 0) : 0 };
}

// ─── Who added how many ──────────────────────────────────────────────────

/** Most first. A guest who can't see everyone's photos only gets their own line. */
export async function eventAdders(access: EventAccess, userId: string) {
  const rows = await query<{ user_id: string | null; name: string | null; photos: number; videos: number }>(
    `SELECT p.uploader_id AS user_id, u.name,
            count(*) FILTER (WHERE p.media_type <> 'video')::int AS photos,
            count(*) FILTER (WHERE p.media_type = 'video')::int AS videos
       FROM photos p LEFT JOIN users u ON u.id = p.uploader_id
      WHERE p.event_id = $2 AND p.status = 'ready' AND ($3 OR p.uploader_id = $1)
      GROUP BY 1, 2 ORDER BY count(*) DESC, lower(u.name)`,
    [userId, access.event.id, access.canViewAll],
  );
  return {
    addedBy: rows
      .filter((r) => r.user_id)
      .map((r) => ({ userId: r.user_id!, name: r.name ?? "Someone", isYou: r.user_id === userId, photos: r.photos, videos: r.videos, count: r.photos + r.videos })),
    /** Files that were already in the storage folder, or whose uploader deleted their account. */
    unknown: rows.filter((r) => !r.user_id).reduce((n, r) => n + r.photos + r.videos, 0),
  };
}

// ─── The recap ───────────────────────────────────────────────────────────

/** Fewer photos than this and there's no story to tell. */
export const RECAP_MIN = 6;

/** The day after its last day (or only day), on the viewer's calendar. */
export const eventIsOver = (e: { starts_on: string | null; ends_on: string | null }, today: string) => {
  const last = e.ends_on ?? e.starts_on;
  return Boolean(last && last < today);
};

export async function recapReady(access: EventAccess, today: string): Promise<boolean> {
  if (!access.canViewAll || !eventIsOver(access.event, today)) return false;
  const row = await one<{ n: number }>("SELECT count(*)::int AS n FROM photos WHERE event_id = $1 AND status = 'ready'", [access.event.id]);
  return (row?.n ?? 0) >= RECAP_MIN;
}

export async function eventRecap(access: EventAccess, userId: string) {
  const id = access.event.id;
  const photos = (where: string, order: string, limit: number, extra: unknown[] = []) =>
    query<PhotoRow>(
      `SELECT ${PHOTO_COLUMNS} FROM photos p ${PHOTO_JOINS}
        WHERE p.event_id = $2 AND p.status = 'ready' AND ${where} ORDER BY ${order} LIMIT ${limit}`,
      [userId, id, ...extra],
    );
  const image = "p.media_type = 'image' AND p.thumb_file_id IS NOT NULL";
  // Nothing about where you were found when the hosts turned face search off for guests.
  const mineSql = `(${access.canFaceSearch} AND EXISTS (SELECT 1 FROM photo_matches pm JOIN people pp ON pp.id = pm.person_id
                            WHERE pm.photo_id = p.id AND pp.owner_id = $1 AND pp.kind = 'self'))`;

  const totals = (await one<{ photos: number; videos: number; people: number; days: number; mine: number }>(
    `SELECT count(*) FILTER (WHERE p.media_type <> 'video')::int AS photos,
            count(*) FILTER (WHERE p.media_type = 'video')::int AS videos,
            count(DISTINCT p.uploader_id)::int AS people,
            count(DISTINCT ${DAY_SQL})::int AS days,
            count(*) FILTER (WHERE ${mineSql})::int AS mine
       FROM photos p WHERE p.event_id = $2 AND p.status = 'ready'`,
    [userId, id],
  ))!;

  // The wall: spread over the whole event rather than the last eight of the same dance.
  const wall = await query<PhotoRow>(
    `SELECT * FROM (
       SELECT ${PHOTO_COLUMNS}, ntile(8) OVER (ORDER BY p.sort_at, p.id) AS part,
              row_number() OVER (ORDER BY p.sort_at, p.id) AS rn
         FROM photos p ${PHOTO_JOINS} WHERE p.event_id = $2 AND p.status = 'ready' AND ${image}
     ) x WHERE rn IN (SELECT min(rn) FROM (
           SELECT ntile(8) OVER (ORDER BY p.sort_at, p.id) AS part, row_number() OVER (ORDER BY p.sort_at, p.id) AS rn
             FROM photos p WHERE p.event_id = $2 AND p.status = 'ready' AND ${image}) y GROUP BY part)
      ORDER BY sort_at, id`,
    [userId, id],
  );

  // Your best: one you gave a heart if you did, else the clearest view of your face.
  const mine = totals.mine > 0 ? await query<PhotoRow>(
    `SELECT ${PHOTO_COLUMNS} FROM photos p ${PHOTO_JOINS}
       JOIN LATERAL (SELECT max(pm.score) AS score FROM photo_matches pm JOIN people pp ON pp.id = pm.person_id
                      WHERE pm.photo_id = p.id AND pp.owner_id = $1 AND pp.kind = 'self') s ON s.score IS NOT NULL
      WHERE p.event_id = $2 AND p.status = 'ready' AND ${image}
      ORDER BY (fv.user_id IS NOT NULL) DESC, s.score DESC, p.id LIMIT 8`,
    [userId, id],
  ) : [];

  const { addedBy } = await eventAdders(access, userId);
  const top = addedBy.slice(0, 4);
  const you = addedBy.find((a) => a.isYou);
  if (you && !top.includes(you)) top[top.length - 1] = you;

  const hours = await query<{ day: string; hour: number; n: number }>(
    `SELECT ${DAY_SQL} AS day, extract(hour FROM p.taken_at AT TIME ZONE 'UTC')::int AS hour, count(*)::int AS n
       FROM photos p WHERE p.event_id = $1 AND p.status = 'ready' AND p.taken_at IS NOT NULL GROUP BY 1, 2`,
    [id],
  );
  const peak = hours.reduce<(typeof hours)[number] | null>((a, b) => (!a || b.n > a.n || (b.n === a.n && b.day + b.hour < a.day + a.hour) ? b : a), null);
  let busiest = null;
  // One hour can only be "the busiest" if there were others.
  if (peak && hours.length > 1) {
    const [photo] = await photos(`${image} AND ${DAY_SQL} = $3 AND extract(hour FROM p.taken_at AT TIME ZONE 'UTC') = $4`, "p.face_count DESC, p.sort_at, p.id", 1, [peak.day, peak.hour]);
    const sameDay = hours.filter((h) => h.day === peak.day);
    busiest = {
      day: peak.day,
      hour: peak.hour,
      count: peak.n,
      /** That day hour by hour, from its first photo to its last. */
      hours: sameDay.length ? range(Math.min(...sameDay.map((h) => h.hour)), Math.max(...sameDay.map((h) => h.hour))).map((hour) => ({
        hour,
        count: sameDay.find((h) => h.hour === hour)?.n ?? 0,
      })) : [],
      photo: photo ? serializePhoto(photo) : null,
    };
  }
  const [last] = await photos(`${image} AND p.taken_at IS NOT NULL`, "p.taken_at DESC, p.id DESC", 1);

  return {
    totals: { photos: totals.photos, videos: totals.videos, people: totals.people, days: totals.days },
    wall: wall.map(serializePhoto),
    you: { count: totals.mine, best: mine[0] ? serializePhoto(mine[0]) : null, photos: mine.map(serializePhoto) },
    addedBy: top,
    busiest,
    last: last ? serializePhoto(last) : null,
  };
}

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

// ─── The events list ─────────────────────────────────────────────────────

/** The newest few photos of each of your events, for its cover prints. Only ones you may see. */
export async function eventPeeks(userId: string, each: number): Promise<Map<string, PhotoDto[]>> {
  const rows = await query<PhotoRow>(
    `SELECT x.* FROM event_members m JOIN events e ON e.id = m.event_id
       CROSS JOIN LATERAL (
         SELECT ${PHOTO_COLUMNS} FROM photos p ${PHOTO_JOINS}
          WHERE p.event_id = e.id AND p.status = 'ready' AND p.media_type = 'image' AND p.thumb_file_id IS NOT NULL AND ${VISIBLE_ANYWHERE}
          ORDER BY p.sort_at DESC, p.id DESC LIMIT $2) x
      WHERE m.user_id = $1 ORDER BY x.sort_at DESC, x.id DESC`,
    [userId, each],
  );
  const out = new Map<string, PhotoDto[]>();
  for (const r of rows) out.set(r.event_id, [...(out.get(r.event_id) ?? []), serializePhoto(r)]);
  return out;
}

export interface EventFace {
  userId: string;
  name: string;
  isYou: boolean;
}

/** The first few people in each of your events: the owner, then whoever added most. */
export async function eventFaces(userId: string, eventIds: string[], each = 5): Promise<Map<string, EventFace[]>> {
  const rows = await query<{ event_id: string; user_id: string; name: string }>(
    `SELECT event_id, user_id, name FROM (
       SELECT m.event_id, m.user_id, u.name,
              row_number() OVER (PARTITION BY m.event_id ORDER BY (m.role = 'owner') DESC, a.n DESC, m.joined_at, u.id) AS rn
         FROM event_members m JOIN users u ON u.id = m.user_id
         CROSS JOIN LATERAL (SELECT count(*) AS n FROM photos p WHERE p.event_id = m.event_id AND p.uploader_id = m.user_id) a
        WHERE m.event_id = ANY($1::uuid[])
     ) x WHERE rn <= $2 ORDER BY event_id, rn`,
    [eventIds, each],
  );
  const out = new Map<string, EventFace[]>();
  for (const r of rows) out.set(r.event_id, [...(out.get(r.event_id) ?? []), { userId: r.user_id, name: r.name, isYou: r.user_id === userId }]);
  return out;
}

// ─── You, across every event ─────────────────────────────────────────────

/** Where one of your people was found: every event with a count and a few photos, and what arrived since `since`. */
export async function foundIn(userId: string, personId: string, o: { each: number; since?: Date | null }) {
  const base = `FROM photo_matches pm JOIN photos p ON p.id = pm.photo_id AND p.status = 'ready'
       JOIN events e ON e.id = p.event_id
       JOIN event_members m ON m.event_id = e.id AND m.user_id = $1
       ${PHOTO_JOINS}
      WHERE pm.person_id = $2 AND (m.role <> 'member' OR e.face_search)`;
  const events = await query<{ id: string; name: string; kind: string; starts_on: string | null; ends_on: string | null; role: Role; n: number }>(
    `SELECT e.id, e.name, e.kind, e.starts_on, e.ends_on, m.role, count(*)::int AS n ${base}
      GROUP BY e.id, m.role ORDER BY COALESCE(e.starts_on, e.created_at::date) DESC, e.created_at DESC`,
    [userId, personId],
  );
  const shown = o.each > 0 ? await query<PhotoRow>(
    `SELECT * FROM (SELECT ${PHOTO_COLUMNS}, e.name AS event_name,
                           row_number() OVER (PARTITION BY p.event_id ORDER BY p.sort_at DESC, p.id DESC) AS rn ${base}) x
      WHERE rn <= $3 ORDER BY sort_at DESC, id DESC`,
    [userId, personId, o.each],
  ) : [];
  const fresh = o.since ? await query<PhotoRow>(
    `SELECT ${PHOTO_COLUMNS}, e.name AS event_name ${base} AND COALESCE(p.ready_at, p.created_at) > $3
      ORDER BY COALESCE(p.ready_at, p.created_at) DESC, p.sort_at DESC, p.id DESC`,
    [userId, personId, o.since],
  ) : [];
  return {
    total: events.reduce((n, e) => n + e.n, 0),
    events: events.map((e) => ({
      id: e.id,
      name: e.name,
      kind: e.kind,
      startsOn: e.starts_on,
      endsOn: e.ends_on,
      count: e.n,
      photos: shown.filter((p) => p.event_id === e.id).map(serializePhoto),
    })),
    fresh: { count: fresh.length, photos: fresh.slice(0, 12).map(serializePhoto) },
  };
}

// ─── One year ago today ──────────────────────────────────────────────────

/** Your events with photos taken on this day in an earlier year: the most recent year first. `today` is the viewer's date. */
export async function memories(userId: string, today: string) {
  const rows = await query<{ event_id: string; name: string; kind: string; day: string; n: number; mine: number; photo_id: string }>(
    `SELECT e.id AS event_id, e.name, e.kind, ${DAY_SQL} AS day, count(*)::int AS n,
            count(*) FILTER (WHERE s.me)::int AS mine,
            (array_agg(p.id ORDER BY s.me DESC, (fv.user_id IS NOT NULL) DESC, p.face_count DESC, p.sort_at)
               FILTER (WHERE p.media_type = 'image' AND p.thumb_file_id IS NOT NULL))[1] AS photo_id
       FROM event_members m JOIN events e ON e.id = m.event_id
       JOIN photos p ON p.event_id = e.id AND p.status = 'ready' AND p.taken_at IS NOT NULL
       ${PHOTO_JOINS}
       CROSS JOIN LATERAL (SELECT (m.role <> 'member' OR e.face_search)
                                  AND EXISTS (SELECT 1 FROM photo_matches pm JOIN people pp ON pp.id = pm.person_id
                                               WHERE pm.photo_id = p.id AND pp.owner_id = $1 AND pp.kind = 'self') AS me) s
      WHERE m.user_id = $1 AND to_char(p.taken_at AT TIME ZONE 'UTC', 'MM-DD') = substr($2, 6)
        AND ${DAY_SQL} < $2 AND ${VISIBLE_ANYWHERE}
      GROUP BY e.id, 4 ORDER BY day DESC, n DESC LIMIT 5`,
    [userId, today],
  );
  const withPhoto = rows.filter((r) => r.photo_id);
  const photos = withPhoto.length ? await query<PhotoRow>(
    `SELECT ${PHOTO_COLUMNS} FROM photos p ${PHOTO_JOINS} WHERE p.id = ANY($2::uuid[])`,
    [userId, withPhoto.map((r) => r.photo_id)],
  ) : [];
  return withPhoto.map((r) => ({
    eventId: r.event_id,
    eventName: r.name,
    kind: r.kind,
    day: r.day,
    yearsAgo: Number(today.slice(0, 4)) - Number(r.day.slice(0, 4)),
    count: r.n,
    mine: r.mine,
    photo: serializePhoto(photos.find((p) => p.id === r.photo_id)!),
  }));
}
