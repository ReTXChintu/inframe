import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { startDatabase } from "./support.js";

/* Starting the job queue on a database an older InFrame used: its folder scans are gone, but their finished jobs may still be listed. */

let database: Awaited<ReturnType<typeof startDatabase>>;
let jobs: typeof import("../src/jobs/queue.js");

before(async () => {
  database = await startDatabase();
  Object.assign(process.env, {
    NODE_ENV: "test",
    APP_URL: "https://inframe.test",
    DATABASE_URL: database.url,
    JWT_SECRET: "test-jwt-secret-0123456789",
    ENCRYPTION_KEY: "test-encryption-key-0123456789",
    MEDIA_SECRET: "test-media-secret-0123456789",
  });
  jobs = await import("../src/jobs/queue.js");
});

after(async () => {
  await jobs?.boss.stop({ graceful: false, wait: true });
  await database?.stop();
});

test("starts with finished jobs of a retired queue still there, and stops its schedule", async () => {
  const { boss, startQueue } = jobs;
  await boss.start();
  for (const name of ["event-sync", "event-sync-all"]) await boss.createQueue(name);
  await boss.schedule("event-sync-all", "0 * * * *");
  await boss.send("event-sync-all", {});
  const [job] = await boss.fetch("event-sync-all");
  await boss.complete("event-sync-all", job!.id);

  await startQueue();

  assert.equal(await boss.getQueue("event-sync"), null, "an empty one is removed");
  assert.deepEqual(await boss.getSchedules(), []);
  assert.ok(await boss.getQueue("storage-check"));
});
