import { query } from "../db/pool.js";
import { poolAccounts, roomIn, sizeOf } from "../storage/pool.js";
import { formatBytes, ownPhotoPredicate } from "./access.js";
import { DAY_SQL } from "./gallery.js";
import { RECAP_MIN } from "./moments.js";
import { deliver, eventData, pushAvailable, sendDuePhotoBatches, sendHeldPushes } from "./push.js";
import type { NoticeFacts, NoticeKind } from "./voice.js";

/*
 * Notifications with a time of day, on each person's own clock (the phone tells us its offset; no
 * offset, none of these): an event starts today (10 am), the recap the day after it ends (10 am),
 * one year ago (9 am), your favourite of the day (9 pm); and, for the super admin, storage that's
 * nearly full or needs signing in again, looked at every hour. Each goes out once: `push_sent` remembers.
 */

interface Due {
  user_id: string;
  ref: string;
  event_id: string;
  event: string;
  facts?: NoticeFacts;
}

/** Everyone with a phone here, on their own clock; `clock.now` is their wall time. */
const CLOCK = `clock AS (
  SELECT p.user_id, ($1::timestamptz AT TIME ZONE 'UTC') + make_interval(mins => p.utc_offset_minutes) AS now
    FROM notification_prefs p
   WHERE p.utc_offset_minutes IS NOT NULL AND EXISTS (SELECT 1 FROM device_tokens d WHERE d.user_id = p.user_id)
)`;
const atHour = (h: number) => `extract(hour FROM clock.now) = ${h}`;
const unsent = (kind: NoticeKind, ref: string) =>
  `NOT EXISTS (SELECT 1 FROM push_sent s WHERE s.user_id = clock.user_id AND s.kind = '${kind}' AND s.ref = ${ref})`;
const lastDay = "COALESCE(e.ends_on, e.starts_on)";

async function send(kind: NoticeKind, type: string, due: Due[], now: Date, open?: string): Promise<number> {
  let n = 0;
  for (const d of due) {
    // Whoever writes the row sends it.
    const claimed = await query("INSERT INTO push_sent (user_id, kind, ref) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING RETURNING 1", [d.user_id, kind, d.ref]);
    if (!claimed.length) continue;
    if ((await deliver(d.user_id, kind, { event: d.event, ...d.facts }, eventData(type, d.event_id, open), now)) !== "off") n += 1;
  }
  return n;
}

export async function sendTimedPushes(now = new Date()): Promise<number> {
  if (!pushAvailable()) return 0;

  const starting = await query<Due & { days: number }>(
    `WITH ${CLOCK}
     SELECT clock.user_id, e.id AS event_id, e.id::text AS ref, e.name AS event, (${lastDay} - e.starts_on + 1)::int AS days
       FROM clock JOIN event_members m ON m.user_id = clock.user_id JOIN events e ON e.id = m.event_id
      WHERE ${atHour(10)} AND e.starts_on = clock.now::date AND ${unsent("start", "e.id::text")}`,
    [now],
  );
  const over = await query<Due>(
    `WITH ${CLOCK}
     SELECT clock.user_id, e.id AS event_id, e.id::text AS ref, e.name AS event
       FROM clock JOIN event_members m ON m.user_id = clock.user_id JOIN events e ON e.id = m.event_id
      WHERE ${atHour(10)} AND ${lastDay} = clock.now::date - 1 AND (m.role <> 'member' OR e.guests_see_all)
        AND (SELECT count(*) FROM photos p WHERE p.event_id = e.id AND p.status = 'ready') >= ${RECAP_MIN}
        AND ${unsent("recap", "e.id::text")}`,
    [now],
  );
  // One a day at most, from the most recent year.
  const yearsAgo = await query<Due & { years: number }>(
    `WITH ${CLOCK}
     SELECT DISTINCT ON (clock.user_id) clock.user_id, e.id AS event_id, clock.now::date::text AS ref, e.name AS event,
            (extract(year FROM clock.now) - extract(year FROM p.taken_at AT TIME ZONE 'UTC'))::int AS years
       FROM clock JOIN event_members m ON m.user_id = clock.user_id JOIN events e ON e.id = m.event_id
       JOIN photos p ON p.event_id = e.id AND p.status = 'ready' AND p.taken_at IS NOT NULL
      WHERE ${atHour(9)} AND to_char(p.taken_at AT TIME ZONE 'UTC', 'MM-DD') = to_char(clock.now, 'MM-DD')
        AND ${DAY_SQL} < to_char(clock.now, 'YYYY-MM-DD')
        AND (m.role <> 'member' OR e.guests_see_all OR ${ownPhotoPredicate("clock.user_id")})
        AND ${unsent("year", "clock.now::date::text")}
      ORDER BY clock.user_id, p.taken_at DESC`,
    [now],
  );
  const loved = await query<Due>(
    `WITH ${CLOCK}
     SELECT DISTINCT ON (clock.user_id) clock.user_id, e.id AS event_id, clock.now::date::text AS ref, e.name AS event
       FROM clock JOIN favorites f ON f.user_id = clock.user_id JOIN photos p ON p.id = f.photo_id AND p.status = 'ready'
       JOIN events e ON e.id = p.event_id JOIN event_members m ON m.event_id = e.id AND m.user_id = clock.user_id
       JOIN notification_prefs np ON np.user_id = clock.user_id
      WHERE ${atHour(21)}
        AND ((f.created_at AT TIME ZONE 'UTC') + make_interval(mins => np.utc_offset_minutes))::date = clock.now::date
        AND ${unsent("fav", "clock.now::date::text")}
      ORDER BY clock.user_id, f.created_at DESC`,
    [now],
  );
  return (
    (await send("start", "STARTS", starting.map((d) => ({ ...d, facts: { days: d.days } })), now)) +
    (await send("recap", "RECAP", over, now, "play=recap")) +
    (await send("year", "YEAR", yearsAgo.map((d) => ({ ...d, facts: { years: d.years } })), now)) +
    (await send("fav", "FAVOURITE", loved, now, "view=favorites"))
  );
}

/** Nearly full: this much of all the accounts together is used. */
export const FULL_AT = 0.9;
const STORE_NAMES: Record<string, string> = { gdrive: "Google Drive", mega: "MEGA", memory: "storage" };
/** Opens the list of accounts in the phone app. */
const STORAGE_DATA = { type: "STORAGE", link: "inframe://app/storage" };

/**
 * Tells the super admins when an account refuses our sign-in (once each time it happens), and once a
 * month while all the accounts together are nearly full. It goes by what the accounts said last: the
 * workers look at them (jobs/workers.ts).
 */
export async function checkStorageRoom(now = new Date()): Promise<number> {
  if (!pushAvailable()) return 0;
  const admins = await query<{ id: string }>(
    "SELECT id FROM users u WHERE is_admin AND EXISTS (SELECT 1 FROM device_tokens d WHERE d.user_id = u.id)",
  );
  if (!admins.length) return 0;
  const accounts = await poolAccounts();
  const due: { ref: string; facts: NoticeFacts }[] = accounts
    .filter((a) => a.status === "error")
    .map((a) => ({
      ref: `${a.id}:signin:${a.updated_at.toISOString()}`,
      facts: { store: STORE_NAMES[a.provider] ?? "storage", account: a.account_label },
    }));

  const working = accounts.filter((a) => a.status === "ok");
  const size = working.reduce((n, a) => n + sizeOf(a), 0);
  const room = working.reduce((n, a) => n + roomIn(a), 0);
  if (working.length && Number.isFinite(size) && room <= size * (1 - FULL_AT)) {
    const avg = (
      await query<{ n: string | null }>("SELECT avg(size_bytes)::bigint::text AS n FROM photos WHERE media_type = 'image' AND size_bytes > 0")
    )[0]?.n;
    due.push({
      ref: `all:${now.toISOString().slice(0, 7)}`,
      facts: {
        store: "photo storage",
        used: formatBytes(size - room),
        size: formatBytes(size),
        room: avg && Number(avg) > 0 ? Math.floor(room / Number(avg)) : null,
      },
    });
  }

  let n = 0;
  for (const admin of admins) {
    for (const d of due) {
      const claimed = await query("INSERT INTO push_sent (user_id, kind, ref) VALUES ($1, 'full', $2) ON CONFLICT DO NOTHING RETURNING 1", [admin.id, d.ref]);
      if (claimed.length && (await deliver(admin.id, "full", d.facts, STORAGE_DATA, now)) !== "off") n += 1;
    }
  }
  return n;
}

let loop: NodeJS.Timeout | null = null;
let roomLoop: NodeJS.Timeout | null = null;

/** Everything that's due, every minute, from the API process. */
export function startPushLoop(log: { warn: (o: object, m: string) => void }): void {
  if (loop) return;
  const guard = (what: string, job: () => Promise<unknown>) => void job().catch((err) => log.warn({ err }, `push: couldn't send ${what}`));
  loop = setInterval(() => {
    guard("photo batches", sendDuePhotoBatches);
    guard("held notifications", sendHeldPushes);
    guard("timed notifications", sendTimedPushes);
  }, 60_000);
  roomLoop = setInterval(() => guard("storage warnings", checkStorageRoom), 60 * 60_000);
  loop.unref?.();
  roomLoop.unref?.();
}

export function stopPushLoop(): void {
  if (loop) clearInterval(loop);
  if (roomLoop) clearInterval(roomLoop);
  loop = roomLoop = null;
}
