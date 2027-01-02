import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, beforeEach, describe, test } from "node:test";
import type { FastifyInstance } from "fastify";
import { startDatabase } from "./support.js";

/*
 * What the redesigned phone app asks for: the event in chapters, new since the last visit, who added
 * how many, the recap, your photos across events, one year ago, notification choices with voices and
 * quiet hours, "You're in N new photos", and an event made in one step.
 * Everything runs on a throwaway in-process Postgres; Firebase is a fake.
 */

let app: FastifyInstance;
let database: Awaited<ReturnType<typeof startDatabase>>;
let pool: typeof import("../src/db/pool.js").pool;
let signAccessToken: typeof import("../src/auth/tokens.js").signAccessToken;
let push: typeof import("../src/services/push.js");
let timed: typeof import("../src/services/timed-pushes.js");
let spoolDir: string;

const sent: { token: string; title: string; body: string; data: Record<string, string> }[] = [];

before(async () => {
  database = await startDatabase();
  spoolDir = fs.mkdtempSync(path.join(os.tmpdir(), "inframe-moments-test-"));
  Object.assign(process.env, {
    NODE_ENV: "test",
    APP_URL: "https://inframe.test",
    DATABASE_URL: database.url,
    JWT_SECRET: "test-jwt-secret-0123456789",
    ENCRYPTION_KEY: "test-encryption-key-0123456789",
    MEDIA_SECRET: "test-media-secret-0123456789",
    GOOGLE_CLIENT_ID: "test-google-client",
    GOOGLE_CLIENT_SECRET: "test-google-secret",
    DEV_MEMORY_STORAGE: "true",
    SPOOL_DIR: spoolDir,
  });
  delete process.env.FIREBASE_SERVICE_ACCOUNT_FILE;
  ({ pool } = await import("../src/db/pool.js"));
  ({ signAccessToken } = await import("../src/auth/tokens.js"));
  push = await import("../src/services/push.js");
  timed = await import("../src/services/timed-pushes.js");
  push.setPushSenderForTests(async (token, message) => {
    sent.push({ token, ...message });
    return "sent";
  });
  const { boss } = await import("../src/jobs/queue.js");
  (boss as unknown as { send: () => Promise<string> }).send = async () => crypto.randomUUID();
  const { migrate } = await import("../src/db/migrate.js");
  const { buildApp } = await import("../src/app.js");
  await migrate(() => {});
  app = await buildApp({ logger: false });
  await app.ready();
});

after(async () => {
  push?.setPushSenderForTests(null);
  await app?.close();
  await pool?.end();
  await database?.stop();
  fs.rmSync(spoolDir, { recursive: true, force: true });
});

beforeEach(() => {
  sent.length = 0;
});

let n = 0;
async function user(name: string) {
  n += 1;
  const row = (
    await pool.query("INSERT INTO users (email, name, oidc_sub) VALUES ($1, $2, $3) RETURNING id, token_version", [`${name}${n}@example.com`, name, `sub-${name}-${n}`])
  ).rows[0];
  const phone = `fcm-${name}-${n}-${crypto.randomBytes(4).toString("hex")}`;
  await pool.query("INSERT INTO device_tokens (token, user_id) VALUES ($1, $2)", [phone, row.id]);
  const self = (await pool.query("INSERT INTO people (owner_id, kind, name) VALUES ($1, 'self', $2) RETURNING id", [row.id, name])).rows[0].id as string;
  return { id: row.id as string, name, phone, self, auth: `Bearer ${await signAccessToken(row.id, row.token_version)}` };
}
type User = Awaited<ReturnType<typeof user>>;

async function event(owner: User, name: string, o: { startsOn?: string; endsOn?: string; guestsSeeAll?: boolean; faceSearch?: boolean; kind?: string } = {}) {
  const row = (
    await pool.query(
      `INSERT INTO events (owner_id, name, join_code, guests_see_all, face_search, starts_on, ends_on, kind)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
      [owner.id, name, `MOM${++n}X`, o.guestsSeeAll ?? true, o.faceSearch ?? true, o.startsOn ?? null, o.endsOn ?? null, o.kind ?? "trip"],
    )
  ).rows[0];
  await member(row.id, owner, "owner");
  return row.id as string;
}
const member = (eventId: string, u: User, role: "owner" | "cohost" | "member") =>
  pool.query("INSERT INTO event_members (event_id, user_id, role) VALUES ($1, $2, $3)", [eventId, u.id, role]);

/** A finished photo. `taken` is the camera's clock ("2026-12-11 20:15"), or null for a file that doesn't say. */
async function photo(eventId: string, by: User | null, taken: string | null, o: { video?: boolean; album?: string; faces?: number; readyAt?: string } = {}) {
  const row = (
    await pool.query(
      `INSERT INTO photos (event_id, uploader_id, folder_id, source, original_name, media_type, taken_at, sort_at, status, face_status,
                           face_count, thumb_file_id, preview_file_id, width, height, size_bytes, ready_at)
       VALUES ($1, $2, $3, $4, 'x.jpg', $5, $6::timestamptz, COALESCE($6::timestamptz, now()), 'ready', 'done', $7, 't', 'p', 4000, 3000, 2000000, COALESCE($8::timestamptz, now()))
       RETURNING id`,
      [eventId, by?.id ?? null, o.album ?? null, by ? "upload" : "storage", o.video ? "video" : "image", taken ? `${taken}:00Z` : null, o.faces ?? 0, o.readyAt ?? null],
    )
  ).rows[0];
  return row.id as string;
}
const found = (photoId: string, personId: string, score = 0.7) =>
  pool.query("INSERT INTO photo_matches (photo_id, person_id, score) VALUES ($1, $2, $3)", [photoId, personId, score]);
const album = async (eventId: string, name: string) =>
  (await pool.query("INSERT INTO folders (event_id, name) VALUES ($1, $2) RETURNING id", [eventId, name])).rows[0].id as string;

const as = (u: User, method: "GET" | "POST" | "PATCH" | "DELETE", url: string, payload?: object) =>
  app.inject({ method, url, headers: { authorization: u.auth }, ...(payload ? { payload } : {}) });
const get = async (u: User, url: string) => {
  const res = await as(u, "GET", url);
  assert.equal(res.statusCode, 200, `${url}: ${res.body}`);
  return res.json();
};
const settle = () => new Promise((r) => setTimeout(r, 100));
const to = (u: User) => sent.filter((s) => s.token === u.phone);

describe("face search turned off for guests", () => {
  test("a guest isn't told they were found anywhere; a host still is", async () => {
    const [riya, aarav] = [await user("riya"), await user("aarav")];
    const id = await event(riya, "Quiet party", { startsOn: "2025-12-11", endsOn: "2025-12-11", faceSearch: false });
    await member(id, aarav, "member");
    await pool.query("UPDATE event_members SET last_seen_at = now() - interval '1 hour' WHERE event_id = $1", [id]);
    for (let h = 10; h < 17; h += 1) {
      const p = await photo(id, riya, `2025-12-11 ${h}:00`);
      await found(p, aarav.self);
      const q = await photo(id, aarav, `2025-12-11 ${h}:30`);
      await found(q, riya.self);
      await found(q, aarav.self);
    }
    const own = (await pool.query("SELECT id FROM photos WHERE event_id = $1 AND uploader_id = $2 LIMIT 1", [id, aarav.id])).rows[0].id as string;
    const seenBy = async (u: User) => ({
      list: (await get(u, "/api/events?today=2026-12-11")).events[0].newMine,
      detail: (await get(u, `/api/events/${id}?today=2026-12-11`)).event.newSince.mine,
      recap: (await get(u, `/api/events/${id}/recap?today=2026-12-11`)).recap.you,
      memory: (await get(u, "/api/me/memories?today=2026-12-11")).memories[0].mine,
    });
    assert.deepEqual(await seenBy(aarav), { list: 0, detail: 0, recap: { count: 0, best: null, photos: [] }, memory: 0 });
    const host = await seenBy(riya);
    assert.deepEqual([host.list, host.detail, host.recap.count, host.memory], [7, 7, 7, 7]);
    const status = (await as(aarav, "POST", "/api/photos/status", { photoIds: [own] })).json();
    assert.deepEqual(status.photos[0].people, []);
  });
});

describe("the event as a story", () => {
  test("chapters are days with totals, adders and first photos; undated files come last; the rest pages on", async () => {
    const [riya, aarav] = [await user("riya"), await user("aarav")];
    const id = await event(riya, "Goa", { startsOn: "2027-01-23", endsOn: "2027-01-28" });
    await member(id, aarav, "member");
    // 11:40 pm is still the 23rd wherever the phone is now: the camera's own clock counts.
    const first = await photo(id, aarav, "2027-01-23 09:10");
    await photo(id, aarav, "2027-01-23 23:40");
    await photo(id, riya, "2027-01-23 12:00", { video: true });
    await photo(id, riya, "2027-01-24 00:20");
    await photo(id, riya, null);
    await pool.query("INSERT INTO favorites (user_id, photo_id) VALUES ($1, $2)", [riya.id, first]);
    await found(first, aarav.self);

    const story = await get(riya, `/api/events/${id}/story?order=oldest&preview=2`);
    assert.equal(story.group, "day");
    assert.deepEqual(story.chapters.map((c: any) => [c.key, c.kind, c.photos, c.videos]), [
      ["2027-01-23", "day", 2, 1],
      ["2027-01-24", "day", 1, 0],
      ["later", "later", 1, 0],
    ]);
    const day = story.chapters[0];
    assert.deepEqual(day.addedBy.map((a: any) => [a.name, a.count, a.isYou]), [["aarav", 2, false], ["riya", 1, true]]);
    assert.equal(day.items.length, 2);
    assert.equal(day.items[0].id, first);
    assert.equal(day.items[0].uploaderName, "aarav");
    assert.equal(day.items[0].favorite, true);
    assert.match(day.items[0].tileUrl, /^\/media\/p\/.+\/tile\?/);
    assert.deepEqual(day.items[0].people, [], "someone else found in it is never named");
    const rest = await get(riya, `/api/events/${id}/photos?day=2027-01-23&order=oldest&cursor=${day.nextCursor}`);
    assert.equal(rest.items.length, 1);
    assert.equal(rest.nextCursor, null);
    assert.equal((await get(riya, `/api/events/${id}/photos?day=later`)).items.length, 1);

    const newest = await get(riya, `/api/events/${id}/story?order=newest`);
    assert.deepEqual(newest.chapters.map((c: any) => c.key), ["2027-01-24", "2027-01-23", "later"]);
    // Filters keep their meaning: Aarav's own photos of Aarav.
    const mine = await get(aarav, `/api/events/${id}/story?view=me`);
    assert.deepEqual(mine.chapters.map((c: any) => [c.key, c.photos]), [["2027-01-23", 1]]);
    // …and his page never says it's one of someone's favourites.
    assert.equal(mine.chapters[0].items[0].favorite, false);
  });

  test("an event sorted into albums reads by album", async () => {
    const meera = await user("meera");
    const id = await event(meera, "Wedding", { startsOn: "2026-12-11", endsOn: "2026-12-13" });
    const [haldi, sangeet] = [await album(id, "Haldi"), await album(id, "Sangeet")];
    await photo(id, meera, "2026-12-12 20:00", { album: sangeet });
    await photo(id, meera, "2026-12-11 10:00", { album: haldi });
    await photo(id, meera, "2026-12-11 11:00", { album: haldi });
    await photo(id, meera, "2026-12-13 11:00");
    const story = await get(meera, `/api/events/${id}/story?order=oldest`);
    assert.equal(story.group, "album");
    assert.deepEqual(story.chapters.map((c: any) => [c.title, c.kind, c.photos, c.from]), [
      ["Haldi", "album", 2, "2026-12-11"],
      ["Sangeet", "album", 1, "2026-12-12"],
      [null, "unfiled", 1, "2026-12-13"],
    ]);
    assert.equal((await get(meera, `/api/events/${id}/photos?unfiled=1`)).items.length, 1);
    assert.equal((await get(meera, `/api/events/${id}/story?group=day`)).chapters.length, 3);
  });

  test("a guest who may not see everyone's photos gets no full story, no totals and no recap", async () => {
    const [host, guest] = [await user("host"), await user("guest")];
    const id = await event(host, "Private", { startsOn: "2026-12-01", guestsSeeAll: false });
    await member(id, guest, "member");
    for (let i = 0; i < 7; i++) await photo(id, host, `2026-12-01 1${i}:00`);
    await photo(id, guest, "2026-12-01 18:00");
    assert.equal((await as(guest, "GET", `/api/events/${id}/story`)).statusCode, 403);
    assert.equal((await get(guest, `/api/events/${id}/story?view=uploads`)).chapters[0].photos, 1);
    assert.deepEqual((await get(guest, `/api/events/${id}/added-by`)).addedBy.map((a: any) => [a.name, a.count]), [["guest", 1]]);
    assert.deepEqual((await get(guest, `/api/events/${id}/members`)).members.map((m: any) => [m.name, m.addedCount]), [["host", null], ["guest", 1]]);
    assert.deepEqual(await get(guest, `/api/events/${id}/recap?today=2026-12-31`), { ready: false, reason: "hidden" });
    const list = (await get(guest, "/api/events?today=2026-12-31")).events[0];
    assert.equal(list.recapReady, false);
    assert.equal(list.photos.length, 1, "only their own photo peeks out");
    const stranger = await user("stranger");
    for (const what of ["story", "added-by", "recap"]) assert.equal((await as(stranger, "GET", `/api/events/${id}/${what}`)).statusCode, 404);
  });
});

describe("new since your last visit", () => {
  test("counts what others added after you looked, and how many you're in", async () => {
    const [riya, zoya] = [await user("riya"), await user("zoya")];
    const id = await event(riya, "Goa");
    await member(id, zoya, "member");
    await photo(id, zoya, "2027-01-26 10:00", { readyAt: "2026-01-01" });
    assert.deepEqual((await get(riya, `/api/events/${id}`)).event.newSince, { since: null, count: 0, mine: 0 }, "a first visit has nothing 'new'");

    assert.equal((await as(riya, "POST", `/api/events/${id}/seen`)).statusCode, 200);
    await pool.query("UPDATE event_members SET last_seen_at = now() - interval '1 hour' WHERE event_id = $1", [id]);
    const p = await photo(id, zoya, "2027-01-26 11:00");
    await found(p, riya.self);
    await photo(id, zoya, "2027-01-26 12:00");
    await photo(id, riya, "2027-01-26 13:00"); // your own isn't news

    const detail = (await get(riya, `/api/events/${id}`)).event;
    assert.equal(detail.newSince.count, 2);
    assert.equal(detail.newSince.mine, 1);
    const story = await get(riya, `/api/events/${id}/story?since=${encodeURIComponent(detail.newSince.since)}`);
    assert.equal(story.chapters[0].fresh, 2);
    const row = (await get(riya, "/api/events")).events.find((e: any) => e.id === id);
    assert.deepEqual([row.newCount, row.newMine, row.photos.length], [2, 1, 4]);
    // The square little cover stays for older apps; the whole one is beside it.
    assert.ok(row.coverUrl.includes("/thumb") && row.coverLargeUrl.includes("/tile"), row.coverLargeUrl);
    assert.deepEqual(row.faces.map((f: any) => [f.name, f.isYou]), [["riya", true], ["zoya", false]]);

    const seen = (await as(riya, "POST", `/api/events/${id}/seen`)).json();
    assert.equal(seen.newSince.count, 2, "the visit says what was new until now");
    assert.equal((await get(riya, `/api/events/${id}`)).event.newSince.count, 0);
  });
});

describe("the recap", () => {
  test("waits until the event is over, then tells totals, your best, the podium, the busiest hour and the last photo", async () => {
    const [meera, aarav, kabir] = [await user("meera"), await user("aarav"), await user("kabir")];
    const id = await event(meera, "Wedding", { startsOn: "2026-12-11", endsOn: "2026-12-13", kind: "wedding" });
    await member(id, aarav, "member");
    await member(id, kabir, "member");
    for (let i = 0; i < 4; i++) await photo(id, aarav, `2026-12-12 20:1${i}`, { faces: i });
    await photo(id, aarav, "2026-12-12 22:00");
    await photo(id, kabir, "2026-12-11 10:00");
    const clear = await photo(id, kabir, "2026-12-13 11:00");
    const blurry = await photo(id, kabir, "2026-12-13 11:05");
    const last = await photo(id, meera, "2026-12-13 23:52");
    await photo(id, meera, "2026-12-13 23:55", { video: true });
    await found(clear, meera.self, 0.9);
    await found(blurry, meera.self, 0.5);

    assert.deepEqual(await get(meera, `/api/events/${id}/recap?today=2026-12-13`), { ready: false, reason: "not-over" });
    assert.equal((await get(meera, `/api/events/${id}?today=2026-12-13`)).event.recapReady, false);
    assert.equal((await get(meera, `/api/events/${id}?today=2026-12-14`)).event.recapReady, true);
    const { ready, recap } = await get(meera, `/api/events/${id}/recap?today=2026-12-14`);
    assert.equal(ready, true);
    assert.deepEqual(recap.totals, { photos: 9, videos: 1, people: 3, days: 3 });
    assert.equal(recap.wall.length, 8);
    assert.equal(recap.you.count, 2);
    assert.equal(recap.you.best.id, clear);
    assert.deepEqual(recap.addedBy.map((a: any) => [a.name, a.count]), [["aarav", 5], ["kabir", 3], ["meera", 2]]);
    assert.deepEqual([recap.busiest.day, recap.busiest.hour, recap.busiest.count], ["2026-12-12", 20, 4]);
    assert.deepEqual(recap.busiest.hours, [{ hour: 20, count: 4 }, { hour: 21, count: 0 }, { hour: 22, count: 1 }]);
    assert.equal(recap.last.id, last, "a video isn't the last photo");
    assert.equal(recap.last.uploaderName, "meera");

    await pool.query("INSERT INTO favorites (user_id, photo_id) VALUES ($1, $2)", [meera.id, blurry]);
    assert.equal((await get(meera, `/api/events/${id}/recap?today=2026-12-14`)).recap.you.best.id, blurry, "one you love beats the clearest");
    assert.equal((await get(kabir, `/api/events/${id}/recap?today=2026-12-14`)).recap.you.best, null);
  });

  test("an event with no dates or a handful of photos has none", async () => {
    const u = await user("ann");
    const bare = await event(u, "Sometime");
    assert.equal((await get(u, `/api/events/${bare}/recap?today=2026-12-31`)).reason, "no-dates");
    const small = await event(u, "Lunch", { startsOn: "2026-12-01" });
    await photo(small, u, "2026-12-01 13:00");
    assert.deepEqual(await get(u, `/api/events/${small}/recap?today=2026-12-31`), { ready: false, reason: "too-few", needs: 6 });
  });
});

describe("you, across events", () => {
  test("counts per event with a few photos, and what arrived today; only for your own people", async () => {
    const [riya, other] = [await user("riya"), await user("oz")];
    const goa = await event(riya, "Goa", { startsOn: "2027-01-23" });
    const old = await event(riya, "Old", { startsOn: "2026-01-23" });
    await member(goa, other, "member");
    for (let i = 0; i < 3; i++) await found(await photo(goa, other, `2027-01-23 1${i}:00`), riya.self);
    await found(await photo(old, riya, "2026-01-23 10:00", { readyAt: "2026-01-24" }), riya.self);
    const res = await get(riya, `/api/me/found?each=2&since=${new Date(Date.now() - 3600_000).toISOString()}`);
    assert.equal(res.total, 4);
    assert.deepEqual(res.events.map((e: any) => [e.name, e.count, e.photos.length]), [["Goa", 3, 2], ["Old", 1, 1]]);
    assert.equal(res.fresh.count, 3);
    assert.equal(res.fresh.photos[0].eventName, "Goa");
    assert.equal((await as(other, "GET", `/api/me/found?personId=${riya.self}`)).statusCode, 404);
  });

  test("one year ago today, on the viewer's date", async () => {
    const riya = await user("riya");
    const id = await event(riya, "Dadi's 80th", { startsOn: "2026-01-26" });
    await photo(id, riya, "2026-01-26 16:15");
    const me = await photo(id, riya, "2026-01-26 16:40");
    await found(me, riya.self);
    await photo(id, riya, "2026-01-27 09:00");
    const { memories } = await get(riya, "/api/me/memories?today=2027-01-26");
    assert.deepEqual(memories.map((m: any) => [m.eventName, m.yearsAgo, m.count, m.mine, m.photo.id]), [["Dadi's 80th", 1, 2, 1, me]]);
    assert.deepEqual((await get(riya, "/api/me/memories?today=2027-01-25")).memories, []);
    assert.deepEqual((await get(riya, "/api/me/memories?today=2026-01-26")).memories, [], "today itself isn't a memory");
  });
});

describe("notifications", () => {
  test("choices: defaults, changing some, and nothing made up", async () => {
    const u = await user("pat");
    const first = await get(u, "/api/me/notifications");
    assert.equal(first.available, true);
    assert.equal(first.voice, "mix");
    assert.deepEqual(first.quiet, { on: true, from: 22, to: 8 });
    assert.equal(first.kinds.me, true);
    assert.equal(first.kinds.up, false);
    assert.deepEqual(first.samples.me.coach, { title: "You're in 6 new photos", body: "From your event. Which one is your favourite?" });
    const kabir = await user("kabir");
    const goa = await event(u, "Goa", { startsOn: "2030-05-01", endsOn: "2030-05-03" });
    await member(goa, kabir, "member");
    const { samples } = await get(u, "/api/me/notifications");
    assert.equal(samples.join.mix.title, "kabir joined Goa");
    assert.equal(samples.start.coach.title, "Goa starts today");
    assert.equal(Object.keys(samples).length, 12);
    const res = await as(u, "PATCH", "/api/me/notifications", { kinds: { add: false }, voice: "hinglish", quiet: { from: 23 } });
    assert.equal(res.statusCode, 200, res.body);
    await as(u, "PATCH", "/api/me/notifications", { kinds: { up: true } });
    const now = await get(u, "/api/me/notifications");
    assert.deepEqual([now.kinds.add, now.kinds.up, now.kinds.me, now.voice, now.quiet.from, now.quiet.to], [false, true, true, "hinglish", 23, 8]);
    assert.equal((await as(u, "PATCH", "/api/me/notifications", { kinds: { likes: true } })).statusCode, 400);
    assert.equal((await as(u, "PATCH", "/api/me/notifications", { voice: "shouty" })).statusCode, 400);
    // The phone says its clock when it registers.
    await as(u, "POST", "/api/me/devices", { token: "fcm-clock-0123456789", utcOffsetMinutes: 330 });
    assert.equal((await pool.query("SELECT utc_offset_minutes AS o FROM notification_prefs WHERE user_id = $1", [u.id])).rows[0].o, 330);
  });

  test("\"You're in 2 new photos\": one message, the best news in it, and not for your own photos", async () => {
    const [riya, zoya, maaOwner] = [await user("riya"), await user("zoya"), await user("kabir")];
    const id = await event(zoya, "Goa");
    await member(id, riya, "member");
    await member(id, maaOwner, "member");
    const maa = (await pool.query("INSERT INTO people (owner_id, kind, name) VALUES ($1, 'family', 'Maa') RETURNING id", [maaOwner.id])).rows[0].id;
    for (let i = 0; i < 3; i++) {
      const p = await photo(id, zoya, `2027-01-26 1${i}:00`);
      await push.notePhotoReady(id, zoya.id);
      if (i < 2) {
        await push.noteMatches(p, [
          { owner_id: riya.id, person_id: riya.self, kind: "self" },
          { owner_id: zoya.id, person_id: zoya.self, kind: "self" },
          { owner_id: maaOwner.id, person_id: maa, kind: "family" },
        ]);
      }
    }
    assert.equal(await push.sendDuePhotoBatches(new Date()), 2);
    assert.deepEqual(to(riya).map((s) => [s.title, s.data.type, s.data.link]), [["You're in 2 new photos", "FOUND", `inframe://app/events/${id}?view=me`]]);
    assert.deepEqual(to(maaOwner).map((s) => [s.title, s.data.link]), [["Maa ki 2 nayi photos aayi hain", `inframe://app/events/${id}?view=person&personId=${maa}`]]);
    assert.equal(to(zoya).length, 0, "Zoya added them");
  });

  test("photos still being searched hold the message back; switched-off kinds fall back or stay silent", async () => {
    const [riya, zoya] = [await user("riya"), await user("zoya")];
    const id = await event(zoya, "Pune");
    await member(id, riya, "member");
    const p = await photo(id, zoya, "2027-01-26 10:00");
    await push.notePhotoReady(id, zoya.id);
    await push.noteMatches(p, [{ owner_id: riya.id, person_id: riya.self, kind: "self" }]);
    await pool.query("UPDATE photos SET face_status = 'processing' WHERE id = $1", [p]);
    assert.equal(await push.sendDuePhotoBatches(new Date()), 0);
    await pool.query("UPDATE photos SET face_status = 'done' WHERE id = $1", [p]);
    await as(riya, "PATCH", "/api/me/notifications", { kinds: { me: false } });
    assert.equal(await push.sendDuePhotoBatches(new Date()), 1);
    assert.deepEqual(to(riya).map((s) => [s.title, s.body]), [["1 new photo in Pune", "From zoya. The album has 1 photo now."]]);

    sent.length = 0;
    await as(riya, "PATCH", "/api/me/notifications", { kinds: { add: false } });
    await push.notePhotoReady(id, zoya.id);
    assert.equal(await push.sendDuePhotoBatches(new Date(Date.now() + 2 * 3600_000)), 0);
    assert.equal(sent.length, 0);
  });

  test("quiet hours: photos keep collecting, other news waits for the morning", async () => {
    const [riya, zoya] = [await user("riya"), await user("zoya")];
    const id = await event(riya, "Goa");
    const code = (await pool.query("SELECT join_code FROM events WHERE id = $1", [id])).rows[0].join_code;
    await as(riya, "PATCH", "/api/me/notifications", { utcOffsetMinutes: 330, voice: "coach" });
    const at = (hhmm: string, day = "2027-01-26") => new Date(`${day}T${hhmm}:00+05:30`);
    await push.notePhotoReady(id, zoya.id);
    assert.equal(await push.sendDuePhotoBatches(at("23:30")), 0);
    await push.notePhotoReady(id, zoya.id);
    assert.equal(await push.sendDuePhotoBatches(at("07:59", "2027-01-27")), 0);
    assert.equal(await push.sendDuePhotoBatches(at("08:00", "2027-01-27")), 1);
    assert.equal(to(riya)[0]?.title, "2 new photos in Goa");

    sent.length = 0;
    assert.equal(await push.deliver(riya.id, "join", { who: "zoya", event: "Goa", people: 2 }, push.eventData("JOINED", id), at("23:30")), "held");
    assert.equal(await push.sendHeldPushes(at("06:00", "2027-01-27")), 0);
    assert.equal(await push.sendHeldPushes(at("08:01", "2027-01-27")), 1);
    assert.deepEqual(to(riya).map((s) => s.title), ["zoya joined Goa"]);
    assert.equal(await push.sendHeldPushes(at("08:02", "2027-01-27")), 0, "once");
    void code;
    // Someone whose clock we don't know (an older app) is never held back.
    assert.equal(await push.deliver(zoya.id, "join", { who: "x", event: "Goa" }, push.eventData("JOINED", id), at("23:30")), "sent");
  });

  test("a time of day, once each: starts today, recap, one year ago, favourite of the day", async () => {
    const [riya, old] = [await user("riya"), await user("old-app")];
    await as(riya, "PATCH", "/api/me/notifications", { utcOffsetMinutes: 330, voice: "coach" });
    const at = (hhmm: string, day: string) => new Date(`${day}T${hhmm}:00+05:30`);
    const trip = await event(riya, "Goa", { startsOn: "2027-03-01", endsOn: "2027-03-03" });
    await member(trip, old, "member");
    for (let i = 0; i < 6; i++) await photo(trip, riya, `2027-03-02 1${i}:00`);

    assert.equal(await timed.sendTimedPushes(at("08:30", "2027-03-01")), 0);
    assert.equal(await timed.sendTimedPushes(at("10:05", "2027-03-01")), 1);
    assert.equal(await timed.sendTimedPushes(at("10:06", "2027-03-01")), 0, "once");
    assert.deepEqual(to(riya).map((s) => s.title), ["Goa starts today"]);

    sent.length = 0;
    assert.equal(await timed.sendTimedPushes(at("10:05", "2027-03-04")), 1);
    assert.deepEqual(to(riya).map((s) => [s.title, s.data.link]), [["Your Goa recap is ready", `inframe://app/events/${trip}?play=recap`]]);

    sent.length = 0;
    assert.equal(await timed.sendTimedPushes(at("09:10", "2028-03-02")), 1);
    assert.deepEqual(to(riya).map((s) => [s.title, s.data.type]), [["One year ago: Goa", "YEAR"]]);

    sent.length = 0;
    const loved = (await pool.query("SELECT id FROM photos WHERE event_id = $1 LIMIT 1", [trip])).rows[0].id;
    await pool.query("INSERT INTO favorites (user_id, photo_id, created_at) VALUES ($1, $2, $3)", [riya.id, loved, at("20:00", "2027-03-02")]);
    assert.equal(await timed.sendTimedPushes(at("21:00", "2027-03-02")), 1);
    assert.deepEqual(to(riya).map((s) => [s.title, s.data.link]), [["Your favourite of the day", `inframe://app/events/${trip}?view=favorites`]]);
    assert.equal(to(old).length, 0, "no clock, nothing timed");
  });

  test("storage nearly full, or refusing the sign-in: the super admin hears, nobody else", async () => {
    const [riya, zoya] = [await user("riya"), await user("zoya")];
    await pool.query("UPDATE users SET is_admin = (id = $1)", [riya.id]);
    await as(riya, "PATCH", "/api/me/notifications", { utcOffsetMinutes: 0, voice: "coach", quiet: { on: false } });
    const id = await event(zoya, "Goa");
    await pool.query("DELETE FROM photos");
    await photo(id, zoya, "2027-01-26 10:00"); // 2,000,000 bytes
    await pool.query("DELETE FROM storage_connections");
    await pool.query(
      `INSERT INTO storage_connections (added_by, provider, account_label, secret, position, space_used, space_total, space_checked_at)
       VALUES ($1, 'mega', 'a@example.com', 'x', 1, $2, $3, now()), ($1, 'gdrive', 'b@example.com', 'x', 2, 0, $3, now())`,
      [riya.id, 10 * 1024 ** 3, 10 * 1024 ** 3],
    );
    const at = (day: string) => new Date(`${day}T12:00:00Z`);
    assert.equal(await timed.checkStorageRoom(at("2027-01-26")), 0, "one is full, the next has plenty of room");
    await pool.query("UPDATE storage_connections SET space_used = $1 WHERE position = 2", [10 * 1024 ** 3 - 64 * 1024 ** 2 - 200_000_000]);
    assert.equal(await timed.checkStorageRoom(at("2027-01-26")), 1);
    assert.equal(await timed.checkStorageRoom(at("2027-01-27")), 0, "once a month");
    assert.deepEqual(to(riya).map((s) => [s.title, s.body, s.data.link]), [
      ["Your photo storage is nearly full", "19.8 GB of 20 GB used. That's room for about 100 more photos.", "inframe://app/storage"],
    ]);

    sent.length = 0;
    await pool.query("UPDATE storage_connections SET status = 'error', updated_at = now() WHERE position = 2");
    await pool.query("UPDATE storage_connections SET space_used = 0 WHERE position = 1");
    assert.equal(await timed.checkStorageRoom(at("2027-01-28")), 1);
    assert.equal(await timed.checkStorageRoom(at("2027-01-29")), 0, "once each time it happens");
    assert.deepEqual(to(riya).map((s) => [s.title, s.body]), [["Google Drive needs you to sign in again", "InFrame can't get into b@example.com any more."]]);
    assert.equal(to(zoya).length, 0);
    await pool.query("DELETE FROM storage_connections");
  });
});

describe("making an event, and connecting Drive from the phone", () => {
  test("an event needs no place for its photos; what an older app says about one is ignored", async () => {
    const riya = await user("riya");
    const made = await as(riya, "POST", "/api/events", { name: "Zoya turns 25", kind: "party", startsOn: "2027-02-06" });
    assert.equal(made.statusCode, 201, made.body);
    const e = made.json().event;
    assert.equal(e.can.upload, e.storage.connected);
    assert.equal((await as(riya, "POST", "/api/events", { name: "X", kind: "party", storage: { connectionId: "nope" } })).statusCode, 201);
    assert.deepEqual((await as(riya, "GET", "/api/storage/connections")).json().connections, []);
  });

  test("Google's page comes back to the app for the app, and to the website for the website", async () => {
    const riya = await user("riya");
    await pool.query("UPDATE users SET is_admin = true WHERE id = $1", [riya.id]);
    const start = async (body: object) => new URL((await as(riya, "POST", "/api/admin/storage/google/start", body)).json().url).searchParams.get("state")!;
    const phone = await app.inject({ url: `/api/storage/google/callback?error=access_denied&state=${encodeURIComponent(await start({ app: true }))}` });
    assert.equal(phone.statusCode, 200);
    assert.match(phone.headers["content-type"] as string, /text\/html/);
    assert.ok(phone.body.includes("inframe://app/storage?storage=cancelled"));
    const web = await app.inject({ url: `/api/storage/google/callback?error=access_denied&state=${encodeURIComponent(await start({ returnTo: "/new" }))}` });
    assert.equal(web.statusCode, 302);
    assert.equal(web.headers.location, "https://inframe.test/new?storage=cancelled");
  });
});

describe("what an upload's status says", () => {
  test("your own people in it are named; anyone else is only counted", async () => {
    const [riya, zoya] = [await user("riya"), await user("zoya")];
    const id = await event(riya, "Goa");
    const p = await photo(id, riya, "2027-01-26 10:00");
    await found(p, riya.self);
    await found(p, zoya.self);
    const res = await as(riya, "POST", "/api/photos/status", { photoIds: [p] });
    const [row] = res.json().photos;
    assert.equal(row.matchCount, 2);
    assert.deepEqual(row.people, [{ id: riya.self, name: "riya", kind: "self" }]);
    await settle();
  });
});

describe("before you join", () => {
  test("an invitation and a code say how many people and photos are waiting, and show none of them", async () => {
    const [riya, zoya] = [await user("riya"), await user("zoya")];
    const id = await event(riya, "Goa");
    await photo(id, riya, "2027-01-26 10:00");
    await photo(id, riya, "2027-01-26 11:00");
    const email = (await pool.query("SELECT email FROM users WHERE id = $1", [zoya.id])).rows[0].email as string;
    const invited = await as(riya, "POST", `/api/events/${id}/invites`, { emails: [email], role: "member" });
    assert.equal(invited.statusCode, 200, invited.body);
    const code = (await as(riya, "GET", `/api/events/${id}`)).json().event.joinCode;
    const preview = (await as(zoya, "GET", `/api/join/${code}`)).json();
    assert.equal(preview.event.photoCount, 2);
    assert.equal(preview.event.memberCount, 1);
    const invites = (await as(zoya, "GET", "/api/invites")).json().invites;
    assert.deepEqual(invites.map((i: { photoCount: number; memberCount: number }) => [i.photoCount, i.memberCount]), [[2, 1]]);
    assert.ok(!JSON.stringify([preview, invites]).includes("/media/"));
    await settle();
  });
});
