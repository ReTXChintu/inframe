import crypto from "node:crypto";
import { config } from "../config.js";
import { one, query } from "../db/pool.js";
import { decryptJson } from "../lib/crypto.js";
import { notFound } from "../lib/errors.js";
import { GoogleDriveProvider } from "./gdrive.js";
import { MegaProvider, type MegaCredentials } from "./mega.js";
import { MemoryProvider } from "./memory.js";
import { META_FOLDER, StorageError, type ProviderName, type StorageProvider } from "./types.js";

export interface ConnectionRow {
  id: string;
  /** The super admin who connected it. */
  added_by: string | null;
  provider: ProviderName;
  account_label: string;
  secret: string;
  status: "ok" | "error";
  last_error: string | null;
}

export function providerFor(conn: ConnectionRow): StorageProvider {
  if (conn.provider === "gdrive") {
    const { refreshToken } = decryptJson<{ refreshToken: string }>(conn.secret);
    return new GoogleDriveProvider(refreshToken);
  }
  if (conn.provider === "memory") {
    if (!config.devMemoryStorage) throw new StorageError("Development memory storage is disabled on this server.", "broken");
    return new MemoryProvider();
  }
  return new MegaProvider(conn.id, decryptJson<MegaCredentials>(conn.secret));
}

export async function loadConnection(id: string): Promise<ConnectionRow> {
  const conn = await one<ConnectionRow>("SELECT * FROM storage_connections WHERE id = $1", [id]);
  if (!conn) throw notFound("Storage connection");
  return conn;
}

/** Where this photo is kept. */
export async function photoStorage(photo: { storage_connection_id: string | null }): Promise<{ provider: StorageProvider; conn: ConnectionRow }> {
  const conn = photo.storage_connection_id
    ? await one<ConnectionRow>("SELECT * FROM storage_connections WHERE id = $1", [photo.storage_connection_id])
    : undefined;
  if (!conn) throw new StorageError("The account that kept this photo isn't connected any more.", "missing");
  return { provider: providerFor(conn), conn };
}

/** Record that an account refuses our sign-in, so the super admin can renew it. */
export async function markConnection(connId: string, err: unknown) {
  if (err instanceof StorageError && err.connectionBroken) {
    await query(
      "UPDATE storage_connections SET status = 'error', last_error = $2, updated_at = now() WHERE id = $1 AND status <> 'error'",
      [connId, err.message],
    );
  }
}

// ─── Derivatives: <folder>/.inframe/<name>.<hash>.{thumb,preview}.webp ────
const metaFolders = new Map<string, string>();

/** Id of the hidden ".inframe" folder inside `parentId` (created on first use, then remembered). */
export async function metaFolderFor(provider: StorageProvider, parentId: string): Promise<string> {
  const key = `${provider.name}:${parentId}`;
  const cached = metaFolders.get(key);
  if (cached) return cached;
  const id = await provider.ensureSubfolder(parentId, META_FOLDER);
  metaFolders.set(key, id);
  return id;
}

export function forgetMetaFolder(provider: StorageProvider, parentId: string) {
  metaFolders.delete(`${provider.name}:${parentId}`);
}

/**
 * "IMG_2041.jpg" → "IMG_2041.3fa9c1.thumb.webp". The short hash of the
 * original's storage id keeps two same-named photos from sharing derivatives,
 * and stays stable so re-processing overwrites instead of piling up copies.
 */
export function derivativeName(originalName: string, originalFileId: string, variant: "thumb" | "preview") {
  const base = originalName.replace(/\.[^.]+$/, "") || "photo";
  const hash = crypto.createHash("sha1").update(originalFileId).digest("hex").slice(0, 6);
  return `${base}.${hash}.${variant}.webp`;
}

export { StorageError };
