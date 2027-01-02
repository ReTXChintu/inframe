import { one, query } from "../db/pool.js";
import { NOTICE_KINDS, OFF_BY_DEFAULT, VOICES, words, type NoticeFacts, type NoticeKind, type Voice } from "./voice.js";

/*
 * What each person wants to hear about, in which voice, and their quiet hours.
 * Someone who never changed anything has no row and gets the defaults.
 */

export interface NoticePrefs {
  kinds: Record<NoticeKind, boolean>;
  voice: Voice;
  /** Hours of the day on the person's own clock: from 22 to 8 = 10 pm to 8 am. */
  quiet: { on: boolean; from: number; to: number };
  /** Minutes ahead of UTC, as the phone last told us. null = we don't know their clock. */
  utcOffsetMinutes: number | null;
}

interface PrefsRow {
  user_id: string;
  kinds: Partial<Record<NoticeKind, boolean>>;
  voice: Voice;
  quiet_on: boolean;
  quiet_from: number;
  quiet_to: number;
  utc_offset_minutes: number | null;
}

export const defaultOn = (kind: NoticeKind) => !OFF_BY_DEFAULT.includes(kind);

function toPrefs(row?: PrefsRow): NoticePrefs {
  const kinds = {} as Record<NoticeKind, boolean>;
  for (const k of NOTICE_KINDS) kinds[k] = row?.kinds?.[k] ?? defaultOn(k);
  return {
    kinds,
    voice: row?.voice ?? "mix",
    quiet: { on: row?.quiet_on ?? true, from: row?.quiet_from ?? 22, to: row?.quiet_to ?? 8 },
    utcOffsetMinutes: row?.utc_offset_minutes ?? null,
  };
}

export async function noticePrefs(userId: string): Promise<NoticePrefs> {
  return toPrefs(await one<PrefsRow>("SELECT * FROM notification_prefs WHERE user_id = $1", [userId]));
}

/** Everyone's in one go; people without a row are left out (use `defaults`). */
export async function noticePrefsOf(userIds: string[]): Promise<Map<string, NoticePrefs>> {
  const rows = await query<PrefsRow>("SELECT * FROM notification_prefs WHERE user_id = ANY($1::uuid[])", [userIds]);
  return new Map(rows.map((r) => [r.user_id, toPrefs(r)]));
}

export const defaults = (): NoticePrefs => toPrefs();

export interface PrefsPatch {
  kinds?: Partial<Record<NoticeKind, boolean>>;
  voice?: Voice;
  quiet?: { on?: boolean; from?: number; to?: number };
  utcOffsetMinutes?: number | null;
}

export async function saveNoticePrefs(userId: string, patch: PrefsPatch): Promise<NoticePrefs> {
  const row = await one<PrefsRow>(
    `INSERT INTO notification_prefs (user_id, kinds, voice, quiet_on, quiet_from, quiet_to, utc_offset_minutes)
     VALUES ($1, COALESCE($2::jsonb, '{}'), COALESCE($3, 'mix'), COALESCE($4, true), COALESCE($5, 22), COALESCE($6, 8), $7)
     ON CONFLICT (user_id) DO UPDATE SET
       kinds = notification_prefs.kinds || COALESCE($2::jsonb, '{}'),
       voice = COALESCE($3, notification_prefs.voice),
       quiet_on = COALESCE($4, notification_prefs.quiet_on),
       quiet_from = COALESCE($5, notification_prefs.quiet_from),
       quiet_to = COALESCE($6, notification_prefs.quiet_to),
       utc_offset_minutes = COALESCE($7, notification_prefs.utc_offset_minutes),
       updated_at = now()
     RETURNING *`,
    [
      userId,
      patch.kinds ? JSON.stringify(patch.kinds) : null,
      patch.voice ?? null,
      patch.quiet?.on ?? null,
      patch.quiet?.from ?? null,
      patch.quiet?.to ?? null,
      patch.utcOffsetMinutes ?? null,
    ],
  );
  return toPrefs(row);
}

const DAY = 24 * 60;

/**
 * When the person's quiet hours end, if they're in them right now; else null.
 * Someone whose clock we don't know is never held back.
 */
export function quietUntil(p: NoticePrefs, now: Date): Date | null {
  if (!p.quiet.on || p.utcOffsetMinutes === null || p.quiet.from === p.quiet.to) return null;
  const utcMinutes = now.getUTCHours() * 60 + now.getUTCMinutes();
  const local = (((utcMinutes + p.utcOffsetMinutes) % DAY) + DAY) % DAY;
  const from = p.quiet.from * 60;
  const to = p.quiet.to * 60;
  const quiet = from < to ? local >= from && local < to : local >= from || local < to;
  if (!quiet) return null;
  const left = (((to - local) % DAY) + DAY) % DAY || DAY;
  const until = new Date(now.getTime() + left * 60_000);
  until.setUTCSeconds(0, 0);
  return until;
}

export type NoticeSamples = Record<NoticeKind, Record<Voice, { title: string; body: string }>>;

/**
 * How every kind reads in every voice, for the settings page. Built from the person's own newest
 * event and family, so the example is about them; the counts are only examples.
 */
export async function noticeSamples(userId: string): Promise<NoticeSamples> {
  const event = await one<{ name: string; days: number; people: number; who: string | null }>(
    `SELECT e.name, COALESCE(e.ends_on - e.starts_on, 0)::int + 1 AS days,
            (SELECT count(*)::int FROM event_members c WHERE c.event_id = e.id) AS people,
            (SELECT u.name FROM event_members o JOIN users u ON u.id = o.user_id
              WHERE o.event_id = e.id AND o.user_id <> $1 ORDER BY o.joined_at LIMIT 1) AS who
       FROM event_members m JOIN events e ON e.id = m.event_id
      WHERE m.user_id = $1
      ORDER BY COALESCE(e.starts_on, e.created_at::date) DESC, e.created_at DESC
      LIMIT 1`,
    [userId],
  );
  const family = await one<{ name: string }>("SELECT name FROM people WHERE owner_id = $1 AND kind = 'family' ORDER BY created_at LIMIT 1", [userId]);
  const facts: NoticeFacts = {
    ...(event ? { event: event.name } : {}),
    n: 6,
    people: event?.people ?? 0,
    days: event?.days ?? 1,
    who: event?.who?.split(" ")[0] ?? null,
    store: "photo storage",
    used: "4.6 TB",
    size: "5 TB",
    room: 90_000,
  };
  return Object.fromEntries(
    NOTICE_KINDS.map((k) => [k, Object.fromEntries(VOICES.map((v) => [v, words(k, v, k === "family" ? { ...facts, who: family?.name.split(" ")[0] ?? null } : facts)]))]),
  ) as NoticeSamples;
}
