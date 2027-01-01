import fs from "node:fs";
import { SignJWT, importPKCS8 } from "jose";
import { one, query } from "../db/pool.js";
import { defaults, noticePrefs, noticePrefsOf, quietUntil } from "./notice-prefs.js";
import { words, type NoticeFacts, type NoticeKind } from "./voice.js";

/*
 * Push notifications to the phone app, through Firebase Cloud Messaging (HTTP v1).
 *
 * Configured by the Firebase project's service-account key file, named in
 * FIREBASE_SERVICE_ACCOUNT_FILE (the suite shares one project with SpendLog and Trippin).
 * Without it nothing is sent and nothing fails.
 *
 * Every push carries `type`, `eventId` and `link` (inframe://app/events/<id>, the same route an
 * App Link opens) so a tap opens the event. A link may add `?view=me`, `?view=favorites`,
 * `?view=person&personId=<id>` or `?play=recap`; an app that doesn't know them opens the event.
 *
 * What people hear about, in which voice and when is theirs to choose (services/notice-prefs.ts,
 * services/voice.ts). Anything that comes up in their quiet hours waits until those end.
 */

export interface PushMessage {
  title: string;
  body: string;
  data: Record<string, string>;
}

interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

type Sender = (token: string, message: PushMessage) => Promise<"sent" | "gone" | "failed">;

let account: ServiceAccount | null | undefined;
let accessToken: { value: string; expires: number } | null = null;
let testSender: Sender | null = null;

function serviceAccount(): ServiceAccount | null {
  if (account !== undefined) return account;
  const file = (process.env.FIREBASE_SERVICE_ACCOUNT_FILE ?? "").trim();
  try {
    if (!file) throw new Error("not set");
    const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as ServiceAccount;
    if (!parsed.project_id || !parsed.client_email || !parsed.private_key) throw new Error("incomplete");
    account = parsed;
  } catch {
    account = null;
  }
  return account;
}

export function pushAvailable(): boolean {
  return testSender !== null || serviceAccount() !== null;
}

/** Stands in for Firebase in the tests; null puts it back. */
export function setPushSenderForTests(sender: Sender | null): void {
  testSender = sender;
}

async function googleAccessToken(sa: ServiceAccount): Promise<string> {
  if (accessToken && accessToken.expires > Date.now() + 60_000) return accessToken.value;
  const key = await importPKCS8(sa.private_key, "RS256");
  const assertion = await new SignJWT({ scope: "https://www.googleapis.com/auth/firebase.messaging" })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuer(sa.client_email)
    .setAudience("https://oauth2.googleapis.com/token")
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(key);
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`Google token endpoint answered ${res.status}`);
  const body = (await res.json()) as { access_token: string; expires_in: number };
  accessToken = { value: body.access_token, expires: Date.now() + body.expires_in * 1000 };
  return body.access_token;
}

const fcmSender: Sender = async (token, message) => {
  const sa = serviceAccount();
  if (!sa) return "failed";
  const res = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
    method: "POST",
    headers: { Authorization: `Bearer ${await googleAccessToken(sa)}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      message: {
        token,
        notification: { title: message.title, body: message.body },
        data: message.data,
        android: { priority: "HIGH" },
      },
    }),
    signal: AbortSignal.timeout(15_000),
  }).catch(() => null);
  if (res?.ok) return "sent";
  if (res && (res.status === 404 || res.status === 400)) return "gone";
  return "failed";
};

/** Sends to every phone of the user's; tokens Firebase no longer knows are dropped. Never throws. */
export async function pushToUser(userId: string, message: PushMessage): Promise<number> {
  try {
    if (!pushAvailable()) return 0;
    const devices = await query<{ token: string }>("SELECT token FROM device_tokens WHERE user_id = $1", [userId]);
    const send = testSender ?? fcmSender;
    let sent = 0;
    const gone: string[] = [];
    for (const { token } of devices) {
      const result = await send(token, message).catch(() => "failed" as const);
      if (result === "sent") sent += 1;
      else if (result === "gone") gone.push(token);
    }
    if (gone.length > 0) await query("DELETE FROM device_tokens WHERE token = ANY($1::text[])", [gone]);
    return sent;
  } catch (err) {
    console.error("[push] couldn't send:", err instanceof Error ? err.message : err);
    return 0;
  }
}

/**
 * One notification of a kind people can switch off, in their own voice. Held until morning
 * during their quiet hours. Never throws; says whether it was sent or held.
 */
export async function deliver(userId: string, kind: NoticeKind, facts: NoticeFacts, data: Record<string, string>, now = new Date()): Promise<"sent" | "held" | "off"> {
  try {
    if (!pushAvailable()) return "off";
    const prefs = await noticePrefs(userId);
    if (!prefs.kinds[kind]) return "off";
    const message: PushMessage = { ...words(kind, prefs.voice, facts), data };
    const until = quietUntil(prefs, now);
    if (until) {
      await query("INSERT INTO push_outbox (user_id, message, send_after) VALUES ($1, $2, $3)", [userId, JSON.stringify(message), until]);
      return "held";
    }
    await pushToUser(userId, message);
    return "sent";
  } catch (err) {
    console.error("[push] couldn't send:", err instanceof Error ? err.message : err);
    return "off";
  }
}

/** Fire and forget: never holds up, or fails, what caused it. */
export function notify(userId: string, kind: NoticeKind, facts: NoticeFacts, data: Record<string, string>): void {
  void deliver(userId, kind, facts, data);
}

/** Sends what waited for quiet hours to end. Taken off the list first, so it goes once. */
export async function sendHeldPushes(now = new Date()): Promise<number> {
  if (!pushAvailable()) return 0;
  const due = await query<{ user_id: string; message: PushMessage }>(
    `WITH due AS (SELECT id FROM push_outbox WHERE send_after <= $1 ORDER BY id LIMIT 500 FOR UPDATE SKIP LOCKED)
     DELETE FROM push_outbox o USING due WHERE o.id = due.id RETURNING o.user_id, o.message`,
    [now],
  );
  for (const d of due) await pushToUser(d.user_id, d.message);
  return due.length;
}

/** `open` is what the app should show once the event is open, e.g. "view=me". */
export const eventData = (type: string, eventId: string, open?: string): Record<string, string> => ({
  type,
  eventId,
  link: `inframe://app/events/${eventId}${open ? `?${open}` : ""}`,
});

export async function registerDevice(userId: string, token: string, platform = "android"): Promise<void> {
  await query(
    `INSERT INTO device_tokens (token, user_id, platform) VALUES ($1, $2, $3)
     ON CONFLICT (token) DO UPDATE SET user_id = EXCLUDED.user_id, platform = EXCLUDED.platform, last_seen_at = now()`,
    [token, userId, platform],
  );
}

export async function unregisterDevice(userId: string, token: string): Promise<void> {
  await query("DELETE FROM device_tokens WHERE token = $1 AND user_id = $2", [token, userId]);
}

// ─── New photos, in batches ─────────────────────────────────────────────

/** At most one message per event per person in this many minutes. */
export const PHOTO_BATCH_MINUTES = 60;
/** Photos still being stored or searched hold a batch back, so 200 of them make one message; but not longer than this. */
const SETTLE_MINUTES = 15;

/**
 * A photo just became ready: everyone but its uploader who may see it has one more coming. Owners
 * and co-hosts see everything; members see others' photos only when the event shares them all.
 * Whoever added it has one more finished, if they asked to hear about that.
 * Runs in the media workers, so it only writes; the API process sends (sendDuePhotoBatches).
 */
export async function notePhotoReady(eventId: string, uploaderId: string | null): Promise<void> {
  await query(
    `INSERT INTO photo_push_batches (event_id, user_id, pending, uploader_ids)
     SELECT m.event_id, m.user_id, 1, CASE WHEN $2::uuid IS NULL THEN '{}'::uuid[] ELSE ARRAY[$2::uuid] END
       FROM event_members m JOIN events e ON e.id = m.event_id
      WHERE m.event_id = $1
        -- A photo found in the storage folder (no uploader) is the owner's own.
        AND m.user_id IS DISTINCT FROM COALESCE($2::uuid, e.owner_id)
        AND (m.role <> 'member' OR e.guests_see_all)
     ON CONFLICT (event_id, user_id) DO UPDATE SET
       pending = photo_push_batches.pending + 1,
       uploader_ids = CASE WHEN $2::uuid IS NULL OR $2::uuid = ANY(photo_push_batches.uploader_ids) THEN photo_push_batches.uploader_ids
                           ELSE photo_push_batches.uploader_ids || $2::uuid END`,
    [eventId, uploaderId],
  );
  if (!uploaderId) return;
  await query(
    `INSERT INTO photo_push_batches (event_id, user_id, own)
     SELECT m.event_id, m.user_id, 1 FROM event_members m
       JOIN notification_prefs p ON p.user_id = m.user_id AND (p.kinds->>'up')::boolean
      WHERE m.event_id = $1 AND m.user_id = $2
     ON CONFLICT (event_id, user_id) DO UPDATE SET own = photo_push_batches.own + 1`,
    [eventId, uploaderId],
  );
}

/**
 * Faces were found in a new photo: people whose own face, or whose family's, is in it have one more
 * to hear about. Not for photos they added themselves, nor where the event has face search off for
 * them, nor when old photos are searched again (someone re-ran detection).
 */
export async function noteMatches(photoId: string, hits: { owner_id: string; person_id: string; kind: "self" | "family" }[]): Promise<void> {
  const byOwner = new Map<string, { self: boolean; family: string[] }>();
  for (const h of hits) {
    const entry = byOwner.get(h.owner_id) ?? { self: false, family: [] };
    if (h.kind === "self") entry.self = true;
    else entry.family.push(h.person_id);
    byOwner.set(h.owner_id, entry);
  }
  for (const [ownerId, found] of byOwner) {
    await query(
      `INSERT INTO photo_push_batches (event_id, user_id, mine, family, family_ids)
       SELECT m.event_id, m.user_id, $3, $4, $5::uuid[]
         FROM photos p JOIN events e ON e.id = p.event_id JOIN event_members m ON m.event_id = e.id AND m.user_id = $2
        WHERE p.id = $1
          AND COALESCE(p.uploader_id, e.owner_id) <> $2
          AND (m.role <> 'member' OR e.face_search)
          AND COALESCE(p.ready_at, p.created_at) > now() - interval '1 day'
       ON CONFLICT (event_id, user_id) DO UPDATE SET
         mine = photo_push_batches.mine + EXCLUDED.mine,
         family = photo_push_batches.family + EXCLUDED.family,
         family_ids = ARRAY(SELECT DISTINCT unnest(photo_push_batches.family_ids || EXCLUDED.family_ids))`,
      [photoId, ownerId, found.self ? 1 : 0, found.family.length ? 1 : 0, found.family],
    );
  }
}

interface Batch {
  event_id: string;
  user_id: string;
  pending: number;
  mine: number;
  family: number;
  own: number;
  uploader_ids: string[];
  family_ids: string[];
  name: string;
  total: number;
}

/**
 * One message for everyone with new photos waiting whose last message was long enough ago: the best
 * thing there is to say ("You're in 6 new photos", else family, else "12 new photos in Goa").
 * Claims what's due first (so two processes never send the same batch), then sends it. People in
 * their quiet hours keep collecting until those end. Returns how many messages went out.
 */
export async function sendDuePhotoBatches(now = new Date()): Promise<number> {
  if (!pushAvailable()) return 0;
  const waiting = await query<{ event_id: string; user_id: string }>(
    `SELECT b.event_id, b.user_id FROM photo_push_batches b
      WHERE b.pending + b.mine + b.family + b.own > 0
        AND (b.last_sent_at IS NULL OR b.last_sent_at <= $1::timestamptz - make_interval(mins => $2))
        AND NOT EXISTS (SELECT 1 FROM photos p
                         WHERE p.event_id = b.event_id AND p.created_at > $1::timestamptz - make_interval(mins => $3)
                           AND (p.status IN ('pending', 'processing')
                                OR (p.status = 'ready' AND p.face_status IN ('pending', 'processing'))))`,
    [now, PHOTO_BATCH_MINUTES, SETTLE_MINUTES],
  );
  if (waiting.length === 0) return 0;
  const prefs = await noticePrefsOf([...new Set(waiting.map((w) => w.user_id))]);
  let sent = 0;
  for (const w of waiting) {
    const p = prefs.get(w.user_id) ?? defaults();
    if (quietUntil(p, now)) continue;
    const [batch] = await query<Batch>(
      `WITH due AS (
         SELECT * FROM photo_push_batches
          WHERE event_id = $1 AND user_id = $2 AND pending + mine + family + own > 0
            AND (last_sent_at IS NULL OR last_sent_at <= $3::timestamptz - make_interval(mins => $4))
          FOR UPDATE SKIP LOCKED
       ), cleared AS (
         UPDATE photo_push_batches b SET pending = 0, mine = 0, family = 0, own = 0, uploader_ids = '{}', family_ids = '{}'
           FROM due WHERE b.event_id = due.event_id AND b.user_id = due.user_id
         RETURNING b.event_id
       )
       SELECT due.*, e.name, (SELECT count(*)::int FROM photos ph WHERE ph.event_id = e.id AND ph.status = 'ready') AS total
         FROM due JOIN cleared USING (event_id) JOIN events e ON e.id = due.event_id`,
      [w.event_id, w.user_id, now, PHOTO_BATCH_MINUTES],
    );
    if (!batch) continue;
    const message = await batchMessage(batch, p);
    if (message) {
      await query("UPDATE photo_push_batches SET last_sent_at = $3 WHERE event_id = $1 AND user_id = $2", [w.event_id, w.user_id, now]);
      await pushToUser(w.user_id, message);
      sent += 1;
    }
    // Your own upload finishing is separate news from what others added.
    if (batch.own > 0 && p.kinds.up) {
      await pushToUser(w.user_id, { ...words("up", p.voice, { n: batch.own, event: batch.name }), data: eventData("UPLOADED", batch.event_id, "view=uploads") });
      sent += 1;
    }
  }
  return sent;
}

async function batchMessage(b: Batch, p: { kinds: Record<NoticeKind, boolean>; voice: Parameters<typeof words>[1] }): Promise<PushMessage | null> {
  if (b.mine > 0 && p.kinds.me) {
    return { ...words("me", p.voice, { n: b.mine, event: b.name }), data: eventData("FOUND", b.event_id, "view=me") };
  }
  if (b.family > 0 && p.kinds.family) {
    const only = b.family_ids.length === 1 ? await one<{ id: string; name: string }>("SELECT id, name FROM people WHERE id = $1", [b.family_ids[0]]) : undefined;
    return {
      ...words("family", p.voice, { n: b.family, event: b.name, who: only?.name ?? null }),
      data: eventData("FAMILY", b.event_id, only ? `view=person&personId=${only.id}` : undefined),
    };
  }
  if (b.pending > 0 && p.kinds.add) {
    const who = b.uploader_ids.length === 1 ? await displayName(b.uploader_ids[0]!) : null;
    return { ...words("add", p.voice, { n: b.pending, event: b.name, who, total: b.total }), data: eventData("PHOTOS_ADDED", b.event_id) };
  }
  return null;
}

/** Who to name in a notification. */
export async function displayName(userId: string): Promise<string> {
  const u = await one<{ name: string | null; email: string }>("SELECT name, email FROM users WHERE id = $1", [userId]);
  return u?.name?.trim() || u?.email || "Someone";
}
