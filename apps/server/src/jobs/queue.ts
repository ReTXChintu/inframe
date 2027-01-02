import PgBoss from "pg-boss";
import { config } from "../config.js";
import type { TrashJob } from "../storage/pool.js";

/*
 * Background work runs on pg-boss: a job queue that lives in the same Neon
 * Postgres database (schema "pgboss"), so there's no Redis to run. Jobs are
 * retried with exponential backoff; the handlers are written to be safe to
 * re-run from the top.
 */

export const Q = {
  /** Make the thumbnail + preview and store them in the photo's ".inframe" folder. */
  ingest: "photo-ingest",
  /** Send the photo to the face model, store faces, compute matches. */
  faces: "photo-faces",
  /** Put files of a deleted event in the bin of the account that kept them. */
  trash: "storage-trash",
  /** Cron: look how full the accounts are, and send waiting photos on their way. */
  storageCheck: "storage-check",
} as const;

export interface IngestJob {
  photoId: string;
}
export interface FacesJob {
  photoId: string;
}

export const boss = new PgBoss({
  connectionString: config.DATABASE_URL,
  schema: "pgboss",
  max: 4,
  // Keep finished jobs around briefly for debugging, then let maintenance purge them.
  deleteAfterDays: 3,
});

boss.on("error", (err) => console.error("[jobs]", err.message));

const queues: PgBoss.Queue[] = [
  { name: Q.ingest, retryLimit: 4, retryDelay: 15, retryBackoff: true, expireInSeconds: 15 * 60 },
  { name: Q.faces, retryLimit: 6, retryDelay: 20, retryBackoff: true, expireInSeconds: 10 * 60 },
  { name: Q.trash, retryLimit: 8, retryDelay: 60, retryBackoff: true, expireInSeconds: 30 * 60 },
  { name: Q.storageCheck, policy: "singleton", retryLimit: 0 },
];

/** From when InFrame scanned each event's folder for files put there by hand. */
const RETIRED = ["event-sync", "event-sync-all"];

export async function startQueue() {
  await boss.start();
  for (const q of queues) {
    const existing = await boss.getQueue(q.name);
    if (existing) await boss.updateQueue(q.name, q);
    else await boss.createQueue(q.name, q);
  }
  for (const name of RETIRED) {
    if (!(await boss.getQueue(name))) continue;
    await boss.unschedule(name);
    // Postgres keeps the queue for as long as finished jobs are still listed in it. Maintenance
    // clears those within days, and the next start removes the empty queue.
    await boss.deleteQueue(name).catch((err: Error) => console.log(`[jobs] ${name} stays for now: ${err.message}`));
  }
}

export const enqueueIngest = (job: IngestJob) => boss.send(Q.ingest, job);
export const enqueueFaces = (job: FacesJob) => boss.send(Q.faces, job);

export async function enqueueTrash(jobs: TrashJob[]) {
  for (const job of jobs) await boss.send(Q.trash, job);
}

export async function enqueueIngestMany(jobs: IngestJob[]) {
  for (let i = 0; i < jobs.length; i += 500) {
    await boss.insert(jobs.slice(i, i + 500).map((data) => ({ name: Q.ingest, data })));
  }
}

export const isLastAttempt = (job: Pick<PgBoss.JobWithMetadata<unknown>, "retryCount" | "retryLimit">) => job.retryCount >= job.retryLimit;
