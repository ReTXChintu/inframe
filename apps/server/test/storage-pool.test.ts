import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, beforeEach, describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { citext } from "@electric-sql/pglite/contrib/citext";
import { vector } from "@electric-sql/pglite-pgvector";
import type { FastifyInstance } from "fastify";
import sharp from "sharp";
import { startDatabase } from "./support.js";

/*
 * The super admin's list of storage accounts: photos fill them in order, move on when one is full or
 * refuses the sign-in, wait when none has room; an account in use keeps its place; and an event's old
 * account moves into the list with its photos. The accounts are the in-memory kind.
 */

let app: FastifyInstance;
let database: Awaited<ReturnType<typeof startDatabase>>;
let pool: typeof import("../src/db/pool.js").pool;
let signAccessToken: typeof import("../src/auth/tokens.js").signAccessToken;
let storage: typeof import("../src/storage/pool.js");
let workers: typeof import("../src/jobs/workers.js");
let waiting: typeof import("../src/jobs/waiting.js");
let MemoryProvider: typeof import("../src/storage/memory.js").MemoryProvider;
let memoryTree: typeof import("../src/storage/memory.js").memoryTree;
let StorageError: typeof import("../src/storage/types.js").StorageError;
let spoolDir: string;
let jpeg: Buffer;
const queued: { name: string; data: any }[] = [];

const GB = 1024 ** 3;

before(async () => {
  database = await startDatabase();
  spoolDir = fs.mkdtempSync(path.join(os.tmpdir(), "inframe-pool-test-"));
  Object.assign(process.env, {
    NODE_ENV: "test",
    APP_URL: "https://inframe.test",
    DATABASE_URL: database.url,
    JWT_SECRET: "test-jwt-secret-0123456789",
    ENCRYPTION_KEY: "test-encryption-key-0123456789",
    MEDIA_SECRET: "test-media-secret-0123456789",
    DEV_MEMORY_STORAGE: "true",
    SPOOL_DIR: spoolDir,
  });
  delete process.env.FIREBASE_SERVICE_ACCOUNT_FILE;
  ({ pool } = await import("../src/db/pool.js"));
  ({ signAccessToken } = await import("../src/auth/tokens.js"));
  const { boss } = await import("../src/jobs/queue.js");
  Object.assign(boss, {
    send: async (name: string, data: unknown) => (queued.push({ name, data }), crypto.randomUUID()),
    insert: async (jobs: { name: string; data: unknown }[]) => void queued.push(...jobs),
  });
  const { migrate } = await import("../src/db/migrate.js");
  const { buildApp } = await import("../src/app.js");
  await migrate(() => {});
  storage = await import("../src/storage/pool.js");
  workers = await import("../src/jobs/workers.js");
  waiting = await import("../src/jobs/waiting.js");
  ({ MemoryProvider, memoryTree } = await import("../src/storage/memory.js"));
  ({ StorageError } = await import("../src/storage/types.js"));
  jpeg = await sharp({ create: { width: 600, height: 400, channels: 3, background: "#f58" } }).jpeg().toBuffer();
  app = await buildApp({ logger: false });
  await app.ready();
  admin = await user("asha", true);
  owner = await user("omar");
});

after(async () => {
  await app?.close();
  await pool?.end();
  await database?.stop();
  fs.rmSync(spoolDir, { recursive: true, force: true });
});

beforeEach(async () => {
  queued.length = 0;
  await pool.query("DELETE FROM events");
  await pool.query("DELETE FROM storage_connections");
});

interface User {
  id: string;
  auth: string;
}
let admin: User;
let owner: User;
let n = 0;
async function user(name: string, isAdmin = false): Promise<User> {
  const row = (
    await pool.query("INSERT INTO users (email, name, oidc_sub, is_admin) VALUES ($1, $2, $3, $4) RETURNING id, token_version", [`${name}@example.com`, name, `sub-${name}`, isAdmin])
  ).rows[0];
  return { id: row.id, auth: `Bearer ${await signAccessToken(row.id, row.token_version)}` };
}

const as = (who: User, method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", url: string, payload?: object) =>
  app.inject({ method, url, headers: { authorization: who.auth }, ...(payload ? { payload } : {}) });

/** An account at the end of the list, with `room` bytes free of 20 GB. */
async function account(label: string, room = 10 * GB, o: { maxBytes?: number } = {}) {
  const row = (
    await pool.query(
      `INSERT INTO storage_connections (added_by, provider, account_label, secret, position, space_used, space_total, space_checked_at, max_bytes)
       VALUES ($1, 'memory', $2, $3, (SELECT COALESCE(max(position), 0) + 1 FROM storage_connections), $4, $5, now(), $6) RETURNING id`,
      [admin.id, label, (await import("../src/lib/crypto.js")).encryptJson({}), 20 * GB - room, 20 * GB, o.maxBytes ?? null],
    )
  ).rows[0];
  return row.id as string;
}

async function event(name = "Goa") {
  const res = await as(owner, "POST", "/api/events", { name, kind: "trip" });
  assert.equal(res.statusCode, 201, res.body);
  return res.json().event.id as string;
}

/** A photo that just arrived on the server. */
async function arrived(eventId: string, o: { size?: number; album?: string } = {}) {
  const file = path.join(spoolDir, `p${++n}`);
  fs.writeFileSync(file, jpeg);
  const row = (
    await pool.query(
      `INSERT INTO photos (event_id, folder_id, uploader_id, source, original_name, mime_type, media_type, size_bytes, spool_path)
       VALUES ($1, $2, $3, 'upload', $4, 'image/jpeg', 'image', $5, $6) RETURNING id`,
      [eventId, o.album ?? null, owner.id, `IMG_${n}.jpg`, o.size ?? jpeg.length, file],
    )
  ).rows[0];
  return row.id as string;
}

const store = (photoId: string, retryCount = 0) => workers.ingest({ data: { photoId }, retryCount, retryLimit: 4 });
const photoRow = async (id: string) => (await pool.query("SELECT * FROM photos WHERE id = $1", [id])).rows[0];
const accountRow = async (id: string) => (await pool.query("SELECT * FROM storage_connections WHERE id = $1", [id])).rows[0];
const order = async () => (await storage.poolAccounts()).map((a) => a.account_label);

/** The next upload to storage fails with this, once. */
async function failingOnce(err: Error, work: () => Promise<void>) {
  const real = MemoryProvider.prototype.uploadStream;
  let left = 1;
  MemoryProvider.prototype.uploadStream = async function (this: InstanceType<typeof MemoryProvider>, ...args: Parameters<typeof real>) {
    args[3].resume();
    if (left-- > 0) throw err;
    MemoryProvider.prototype.uploadStream = real;
    return real.call(this, args[0], args[1], args[2], fs.createReadStream(String((args[3] as fs.ReadStream).path)), args[4]);
  };
  try {
    await work();
  } finally {
    MemoryProvider.prototype.uploadStream = real;
  }
}

describe("where a new photo goes", () => {
  test("the first account with room, in the admin's order; each photo remembers its own", async () => {
    const [a, b] = [await account("A"), await account("B")];
    const e = await event();
    const first = await arrived(e);
    await store(first);
    assert.equal((await photoRow(first)).status, "ready");
    assert.equal((await photoRow(first)).storage_connection_id, a);
    assert.ok((await accountRow(a)).used_at, "A is in use now");
    assert.equal((await accountRow(b)).used_at, null);

    await pool.query("UPDATE storage_connections SET space_used = space_total WHERE id = $1", [a]);
    const second = await arrived(e);
    await store(second);
    assert.equal((await photoRow(second)).storage_connection_id, b, "A is full: on to B, same event");
    assert.equal((await photoRow(first)).storage_connection_id, a);

    const folders = (await pool.query("SELECT connection_id, remote_id, own FROM event_storage_folders WHERE event_id = $1", [e])).rows;
    assert.equal(folders.length, 2, "a folder of its own in each account");
    const inA = folders.find((f) => f.connection_id === a)!;
    assert.equal(memoryTree(inA.remote_id).filter((f) => f.endsWith(".jpg")).length, 1);

    // Both open, wherever they are.
    for (const id of [first, second]) {
      const p = (await as(owner, "GET", `/api/events/${e}/photos`)).json().items.find((x: { id: string }) => x.id === id);
      const original = await app.inject({ url: p.originalUrl });
      assert.equal(original.statusCode, 200);
      assert.equal(original.rawPayload.length, jpeg.length);
      assert.equal((await app.inject({ url: p.thumbUrl })).statusCode, 200);
    }
  });

  test("an account that turns out to be full, or refuses the sign-in, is passed over", async () => {
    const [a, b] = [await account("A"), await account("B")];
    const e = await event();
    const one = await arrived(e);
    await failingOnce(new StorageError("That MEGA account is full.", "full"), () => store(one));
    assert.equal((await photoRow(one)).storage_connection_id, b);
    assert.ok((await accountRow(a)).full_at);
    assert.equal((await accountRow(a)).status, "ok");

    await pool.query("UPDATE storage_connections SET full_at = NULL WHERE id = $1", [a]);
    const two = await arrived(e);
    await failingOnce(new StorageError("MEGA rejected that email or password.", "broken"), () => store(two));
    assert.equal((await photoRow(two)).storage_connection_id, b);
    assert.equal((await accountRow(a)).status, "error");
  });

  test("a dropped connection is only tried again: the account stays good", async () => {
    const a = await account("A");
    const id = await arrived(await event());
    await failingOnce(new StorageError("Couldn't reach MEGA: fetch failed"), async () => {
      await assert.rejects(store(id), /fetch failed/);
    });
    assert.equal((await accountRow(a)).status, "ok");
    await store(id, 1);
    assert.equal((await photoRow(id)).status, "ready");
  });

  test("the admin's cap counts what InFrame keeps there, not the rest of the account", async () => {
    const [a, b] = [await account("A", 10 * GB, { maxBytes: 2 * GB }), await account("B")];
    const e = await event();
    const big = await arrived(e);
    await store(big);
    await pool.query("UPDATE photos SET size_bytes = $2 WHERE id = $1", [big, 2 * GB - 1000]);
    const next = await arrived(e);
    await store(next);
    assert.equal((await photoRow(big)).storage_connection_id, a);
    assert.equal((await photoRow(next)).storage_connection_id, b);
  });

  test("with no room anywhere photos wait on the server, and go in once there is", async () => {
    await account("A", 0);
    const e = await event();
    const id = await arrived(e);
    await store(id);
    let p = await photoRow(id);
    assert.equal(p.status, "failed");
    assert.match(p.error, /storage is full/);
    assert.ok(fs.existsSync(p.spool_path), "the file is still here");
    assert.equal(await waiting.storeWaiting(), 0, "still no room");
    assert.equal((await as(admin, "GET", "/api/admin/storage")).json().waitingPhotos, 1);

    const b = await account("B");
    assert.equal(await waiting.storeWaiting(), 1);
    assert.deepEqual(queued.at(-1), { name: "photo-ingest", data: { photoId: id } });
    await store(id);
    p = await photoRow(id);
    assert.equal(p.status, "ready");
    assert.equal(p.storage_connection_id, b);
    assert.equal(p.spool_path, null);
  });

  test("albums get a sub-folder in each account; a folder deleted over there is made again", async () => {
    const a = await account("A");
    const e = await event();
    const album = (await as(owner, "POST", `/api/events/${e}/folders`, { name: "Beach" })).json().folder.id;
    await store(await arrived(e, { album }));
    const root = (await pool.query("SELECT remote_id FROM event_storage_folders WHERE event_id = $1", [e])).rows[0].remote_id;
    assert.ok(memoryTree(root).some((f) => /^Beach\/IMG_.*\.jpg$/.test(f)));

    await new MemoryProvider().trash(root);
    await new MemoryProvider().trash((await pool.query("SELECT remote_id FROM album_storage_folders")).rows[0].remote_id);
    const next = await arrived(e, { album });
    await store(next);
    assert.equal((await photoRow(next)).status, "ready");
    assert.notEqual((await pool.query("SELECT remote_id FROM event_storage_folders WHERE event_id = $1 AND connection_id = $2", [e, a])).rows[0].remote_id, root);
  });
});

describe("the order", () => {
  test("accounts not used yet can be moved; one in use keeps its exact place", async () => {
    const ids = [await account("A"), await account("B"), await account("C"), await account("D")] as const;
    const [a, b, c, d] = ids;
    const put = (list: string[]) => as(admin, "PUT", "/api/admin/storage/order", { ids: list });
    assert.equal((await put([d, c, b, a])).statusCode, 200);
    assert.deepEqual(await order(), ["D", "C", "B", "A"]);
    assert.equal((await put([a, b, c, d])).statusCode, 200);

    await storage.noteStored(a, 1);
    await storage.noteStored(c, 1);
    assert.equal((await put([a, d, c, b])).statusCode, 200, "B and D swap around C");
    assert.deepEqual(await order(), ["A", "D", "C", "B"]);
    for (const list of [[d, a, c, b], [a, c, d, b], [b, d, c, a]]) {
      const res = await put(list);
      assert.equal(res.statusCode, 409);
      assert.match(res.json().message, /already holds photos, so its place in the order is fixed/);
    }
    assert.equal((await put([a, d, c])).statusCode, 409, "one is missing");
    assert.equal((await put([a, d, c, c])).statusCode, 409, "one is there twice");
    assert.deepEqual(await order(), ["A", "D", "C", "B"]);
    assert.deepEqual((await as(admin, "GET", "/api/admin/storage")).json().accounts.map((x: any) => [x.label, x.locked]), [["A", true], ["D", false], ["C", true], ["B", false]]);
  });

  test("an account with photos can't be taken off the list; an empty one can", async () => {
    const [a, b] = [await account("A"), await account("B")];
    await store(await arrived(await event()));
    const no = await as(admin, "DELETE", `/api/admin/storage/accounts/${a}`);
    assert.equal(no.statusCode, 400);
    assert.match(no.json().message, /^A holds 1 photo\./);
    assert.equal((await as(admin, "DELETE", `/api/admin/storage/accounts/${b}`)).statusCode, 200);
    assert.deepEqual(await order(), ["A"]);
  });

  test("the same account again renews its sign-in, in its place", async () => {
    const first = await storage.saveAccount("gdrive", "Pics@Example.com", "old", admin.id);
    await storage.saveAccount("mega", "pics@example.com", "x", admin.id);
    await pool.query("UPDATE storage_connections SET status = 'error' WHERE id = $1", [first.id]);
    assert.deepEqual(await storage.saveAccount("gdrive", "pics@example.com", "new", admin.id), { id: first.id, added: false });
    const row = await accountRow(first.id);
    assert.deepEqual([row.status, row.secret, row.position], ["ok", "new", 1]);
    assert.equal((await storage.poolAccounts()).length, 2);
  });
});

describe("who sees what", () => {
  test("only the super admin reaches the accounts, and no secret ever leaves", async () => {
    const a = await account("keeper@example.com");
    const e = await event();
    for (const [method, url, body] of [
      ["GET", "/api/admin/storage"],
      ["POST", "/api/admin/storage/mega", { email: "x@example.com", password: "x" }],
      ["POST", "/api/admin/storage/google/start", {}],
      ["POST", "/api/admin/storage/dev-memory"],
      ["PUT", "/api/admin/storage/order", { ids: [a] }],
      ["PATCH", `/api/admin/storage/accounts/${a}`, { maxBytes: null }],
      ["POST", `/api/admin/storage/accounts/${a}/check`],
      ["DELETE", `/api/admin/storage/accounts/${a}`],
      ["PATCH", `/api/admin/storage/events/${e}`, { maxBytes: 100 * GB }],
    ] as const) {
      assert.equal((await as(owner, method, url, body)).statusCode, 403, `${method} ${url}`);
    }
    const seen = (await as(owner, "GET", `/api/events/${e}`)).body;
    assert.ok(!seen.includes("keeper@example.com"));
    const list = await as(admin, "GET", "/api/admin/storage");
    assert.equal(list.statusCode, 200);
    assert.ok(!list.body.includes("secret"));
    assert.equal(list.json().accounts[0].state, "filling");
  });

  test("the last account gone: nothing can be added, and the event says why", async () => {
    const e = await event();
    const detail = (await as(owner, "GET", `/api/events/${e}`)).json().event;
    assert.deepEqual([detail.can.upload, detail.storage.connected, detail.storage.paused], [false, false, "setup"]);
    const a = await account("A");
    assert.equal((await as(owner, "GET", `/api/events/${e}`)).json().event.can.upload, true);
    await pool.query("UPDATE storage_connections SET status = 'error' WHERE id = $1", [a]);
    assert.equal((await as(owner, "GET", `/api/events/${e}`)).json().event.storage.paused, "broken");
  });
});

/** A multipart upload of the small picture. */
function upload(who: User, eventId: string) {
  const boundary = "----inframe-pool-test";
  return app.inject({
    method: "POST",
    url: `/api/events/${eventId}/photos`,
    payload: Buffer.concat([
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="x.jpg"\r\nContent-Type: image/jpeg\r\n\r\n`),
      jpeg,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]),
    headers: { "content-type": `multipart/form-data; boundary=${boundary}`, authorization: who.auth },
  });
}

describe("how much one event may hold", () => {
  test("25 GB unless the admin says otherwise, for all events or for one", async () => {
    await account("A");
    const e = await event();
    const hosted = async () => (await as(owner, "GET", `/api/events/${e}`)).json().event.storage;
    assert.deepEqual(await hosted(), { connected: true, paused: null, usedBytes: 0, maxBytes: 25 * GB });
    assert.equal((await upload(owner, e)).statusCode, 202);
    await pool.query("UPDATE photos SET size_bytes = $1", [25 * GB]);
    const full = await upload(owner, e);
    assert.equal(full.statusCode, 409);
    assert.deepEqual([full.json().code, full.json().message], ["event_full", "This event can hold 25 GB; it's full."]);

    assert.equal((await as(admin, "PATCH", `/api/admin/storage/events/${e}`, { maxBytes: 60 * GB })).statusCode, 200);
    assert.equal((await upload(owner, e)).statusCode, 202);
    assert.equal((await as(admin, "PATCH", `/api/admin/storage/events/${e}`, { maxBytes: null })).statusCode, 200);
    assert.equal((await as(admin, "PUT", "/api/admin/settings", { "storage.eventMaxBytes": 2 * GB })).statusCode, 200);
    assert.equal((await hosted()).maxBytes, 2 * GB);
    await pool.query("UPDATE photos SET size_bytes = $1 WHERE id = (SELECT id FROM photos LIMIT 1)", [2 * GB - 100]);
    await pool.query("DELETE FROM photos WHERE size_bytes < 1000000");
    assert.match((await upload(owner, e)).json().message, /this file would take it over/);
    assert.equal((await as(admin, "PUT", "/api/admin/settings", { "storage.eventMaxBytes": null })).statusCode, 200);
  });
});

describe("deleting an event", () => {
  test("its files go in the bin of every account that kept some", async () => {
    const [a, b] = [await account("A"), await account("B")];
    const e = await event();
    await store(await arrived(e));
    await pool.query("UPDATE storage_connections SET space_used = space_total WHERE id = $1", [a]);
    const second = await arrived(e);
    await store(second);
    // In B the folder was there before InFrame: only our files go, not the folder.
    await pool.query("UPDATE event_storage_folders SET own = false WHERE connection_id = $1", [b]);
    const folders = Object.fromEntries((await pool.query("SELECT connection_id, remote_id FROM event_storage_folders")).rows.map((r) => [r.connection_id, r.remote_id]));
    const p = await photoRow(second);

    queued.length = 0;
    assert.equal((await as(owner, "DELETE", `/api/events/${e}`)).statusCode, 200);
    const jobs = queued.filter((j) => j.name === "storage-trash").map((j) => j.data);
    assert.deepEqual(jobs.find((j) => j.connectionId === a).ids, [folders[a]]);
    assert.deepEqual(jobs.find((j) => j.connectionId === b).ids, [p.storage_file_id, p.thumb_file_id, p.preview_file_id]);
    for (const j of jobs) await workers.emptyOut(j);
    assert.deepEqual(memoryTree(folders[b]).filter((f) => !f.endsWith("/")), []);
    assert.equal((await as(admin, "DELETE", `/api/admin/storage/accounts/${a}`)).statusCode, 200, "empty again, so it can go");
  });
});

describe("moving in", () => {
  test("the admin's account becomes the first of the list with its photos; others' accounts only keep theirs", async () => {
    const db = await PGlite.create({ extensions: { vector, citext } });
    const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src/db/migrations");
    const files = fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
    const at = files.indexOf("010_storage_pool.sql");
    for (const f of files.slice(0, at)) await db.exec(fs.readFileSync(path.join(dir, f), "utf8"));
    await db.exec(`
      INSERT INTO users (id, email, name, oidc_sub, is_admin) VALUES
        ('00000000-0000-0000-0000-000000000001', 'a@example.com', 'A', 'a', true),
        ('00000000-0000-0000-0000-000000000002', 'b@example.com', 'B', 'b', false);
      INSERT INTO storage_connections (id, user_id, provider, account_label, secret, status, last_error) VALUES
        ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000001', 'mega', 'a@example.com', 's', 'error', 'fetch failed'),
        ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-000000000002', 'mega', 'b@example.com', 's', 'ok', NULL);
      INSERT INTO events (id, owner_id, name, join_code, storage_connection_id, storage_folder_id) VALUES
        ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-000000000001', 'One', 'ONE11111', '00000000-0000-0000-0000-0000000000a1', 'fa'),
        ('00000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-000000000002', 'Two', 'TWO22222', '00000000-0000-0000-0000-0000000000b1', 'fb'),
        ('00000000-0000-0000-0000-0000000000e3', '00000000-0000-0000-0000-000000000001', 'None', 'NONE3333', NULL, NULL);
      INSERT INTO folders (event_id, name, storage_folder_id) VALUES ('00000000-0000-0000-0000-0000000000e1', 'Beach', 'fa-beach');
      INSERT INTO photos (event_id, source, original_name, status, storage_file_id, storage_parent_id) VALUES
        ('00000000-0000-0000-0000-0000000000e1', 'upload', '1.jpg', 'ready', 'x1', 'fa'),
        ('00000000-0000-0000-0000-0000000000e1', 'upload', '2.jpg', 'pending', NULL, NULL),
        ('00000000-0000-0000-0000-0000000000e2', 'upload', '3.jpg', 'ready', 'x3', 'fb');
    `);
    await db.exec(fs.readFileSync(path.join(dir, files[at]!), "utf8"));
    const rows = async (sql: string) => (await db.query<Record<string, unknown>>(sql)).rows.map((r) => Object.values(r));
    assert.deepEqual(await rows("SELECT account_label, position, used_at IS NOT NULL, status, last_error FROM storage_connections ORDER BY 1"), [
      ["a@example.com", 1, true, "ok", null],
      ["b@example.com", null, true, "ok", null],
    ]);
    assert.deepEqual(await rows("SELECT p.original_name, c.account_label FROM photos p LEFT JOIN storage_connections c ON c.id = p.storage_connection_id ORDER BY 1"), [
      ["1.jpg", "a@example.com"],
      ["2.jpg", null],
      ["3.jpg", "b@example.com"],
    ]);
    assert.deepEqual(await rows("SELECT remote_id, own FROM event_storage_folders ORDER BY 1"), [["fa", false], ["fb", false]]);
    assert.deepEqual(await rows("SELECT remote_id FROM album_storage_folders"), [["fa-beach"]]);
    // Whoever added an account can leave; the account and its photos stay.
    await db.exec("DELETE FROM users WHERE id = '00000000-0000-0000-0000-000000000002'");
    assert.deepEqual(await rows("SELECT count(*)::int AS n, count(added_by)::int AS known FROM storage_connections"), [[2, 1]]);
    await db.close();
  });
});
