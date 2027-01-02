import { query } from "../db/pool.js";
import { poolPaused } from "../storage/pool.js";
import { enqueueIngestMany } from "./queue.js";

/** Photos that found no account with room wait on the server. Once there's room, send them on their way. */
export async function storeWaiting(): Promise<number> {
  if (await poolPaused()) return 0;
  const rows = await query<{ id: string }>(
    `UPDATE photos SET status = 'pending', error = NULL, updated_at = now()
      WHERE status = 'failed' AND storage_file_id IS NULL AND spool_path IS NOT NULL RETURNING id`,
  );
  await enqueueIngestMany(rows.map((r) => ({ photoId: r.id })));
  return rows.length;
}
