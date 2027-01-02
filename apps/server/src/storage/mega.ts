import { Storage, type MutableFile } from "megajs";
import type { Readable } from "node:stream";
import { StorageError, type ByteRange, type FolderRef, type StorageProvider } from "./types.js";

export interface MegaCredentials {
  email: string;
  password: string;
}

// Logging in to MEGA derives keys from the password and downloads the whole
// file tree, so keep one session per connection alive for a while.
const SESSION_TTL_MS = 20 * 60 * 1000;
const sessions = new Map<string, { storage: Promise<Storage>; at: number }>();

function login({ email, password }: MegaCredentials): Promise<Storage> {
  return new Storage({ email, password, keepalive: false, userAgent: "InFrame/0.1" }).ready.catch((err: Error) => {
    // MEGA API codes: -26 EMFAREQUIRED (2FA on), -9 ENOENT (wrong email/password), -16 EBLOCKED (suspended).
    if (/EMFAREQUIRED|-26\b|second factor/i.test(err.message)) {
      throw new StorageError("This MEGA account uses two-factor login, which InFrame can't keep signed in.", "broken");
    }
    if (/ENOENT|EKEY|-9\b|incorrect/i.test(err.message)) throw new StorageError("MEGA rejected that email or password.", "broken");
    if (/EBLOCKED|-16\b/.test(err.message)) throw new StorageError("MEGA has blocked this account.", "broken");
    // Anything else (no network, MEGA busy) passes by itself.
    throw new StorageError(`Couldn't reach MEGA: ${err.message}`);
  });
}

/** Signs in once to check credentials; returns nothing on success. */
export async function verifyMegaLogin(creds: MegaCredentials) {
  const storage = await login(creds);
  await storage.close().catch(() => {});
}

export function forgetMegaSession(connectionId: string) {
  const entry = sessions.get(connectionId);
  sessions.delete(connectionId);
  entry?.storage.then((s) => s.close()).catch(() => {});
}

const call = <T>(fn: (cb: (err: Error | null, value?: T) => void) => void) =>
  new Promise<T>((resolve, reject) => fn((err, value) => (err ? reject(err) : resolve(value as T))));

export class MegaProvider implements StorageProvider {
  readonly name = "mega" as const;

  constructor(
    private connectionId: string,
    private creds: MegaCredentials,
  ) {}

  private async storage(fresh = false): Promise<Storage> {
    const now = Date.now();
    const entry = sessions.get(this.connectionId);
    if (entry && now - entry.at < SESSION_TTL_MS) {
      const storage = await entry.storage.catch(() => null);
      if (storage) {
        if (fresh) await storage.reload(true).catch(() => {});
        return storage;
      }
    }
    if (entry) forgetMegaSession(this.connectionId);
    const storage = login(this.creds);
    sessions.set(this.connectionId, { storage, at: now });
    storage.catch(() => sessions.delete(this.connectionId));
    return storage;
  }

  private async node(id: string, fresh = false): Promise<MutableFile> {
    const storage = await this.storage(fresh);
    const node = storage.files[id] ?? (fresh ? undefined : (await this.storage(true)).files[id]);
    if (!node) throw new StorageError("That MEGA file or folder isn't in the connected account (or was deleted).", "missing");
    return node;
  }

  /** MEGA's refusals in our words. An expired session is dropped, so the retry signs in again. */
  private async writing<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (err) {
      if (err instanceof StorageError) throw err;
      const message = (err as Error)?.message ?? String(err);
      if (/EOVERQUOTA|EGOINGOVERQUOTA/.test(message)) throw new StorageError("That MEGA account is full.", "full");
      if (/ESID/.test(message)) forgetMegaSession(this.connectionId);
      throw new StorageError(`MEGA didn't take it: ${message}`);
    }
  }

  private async folderRef(node: MutableFile): Promise<FolderRef> {
    return { id: node.nodeId!, name: node.name ?? "Folder", url: null };
  }

  async space(): Promise<{ used: number; total: number } | null> {
    const info = await (await this.storage()).getAccountInfo();
    return info.spaceTotal > 0 ? { used: info.spaceUsed, total: info.spaceTotal } : null;
  }

  async createFolder(name: string, parentId?: string): Promise<FolderRef> {
    const storage = await this.storage();
    const parent = parentId ? await this.node(parentId) : storage.root;
    return this.folderRef(await this.writing(() => parent.mkdir(name)));
  }

  async ensureSubfolder(parentId: string, name: string): Promise<string> {
    const parent = await this.node(parentId);
    const existing = parent.children?.find((c) => c.directory && c.name === name);
    return existing?.nodeId ?? (await this.writing(() => parent.mkdir(name))).nodeId!;
  }

  async upload(folderId: string, name: string, _mimeType: string, data: Buffer): Promise<string> {
    const folder = await this.node(folderId);
    // megajs encrypts the buffer it's given IN PLACE (cipher.update(buf).copy(buf)) for
    // uploads that fit in one chunk. Hand it a copy, or the caller's bytes — which we
    // keep in the thumbnail cache and pass on to face detection — become ciphertext.
    const copy = Buffer.from(data);
    const file = await this.writing(() => call<MutableFile>((cb) => folder.upload({ name, size: copy.length }, copy, cb)));
    return file.nodeId!;
  }

  async uploadStream(folderId: string, name: string, _mimeType: string, stream: Readable, size: number): Promise<string> {
    const folder = await this.node(folderId);
    return this.writing(() => new Promise<string>((resolve, reject) => {
      // Without a source buffer, megajs returns a writable that encrypts and uploads as data arrives.
      const upload = folder.upload({ name, size }, undefined, (err, file) => (err ? reject(err) : resolve(file.nodeId!)));
      stream.once("error", (err) => {
        upload.destroy(err);
        reject(err);
      });
      upload.once("error", reject);
      stream.pipe(upload);
    }));
  }

  async putFile(folderId: string, name: string, mimeType: string, data: Buffer): Promise<string> {
    // MEGA has no in-place content update: drop any same-named file, then upload.
    const folder = await this.node(folderId);
    for (const child of folder.children ?? []) {
      if (!child.directory && child.name === name) await child.delete(true).catch(() => {});
    }
    return this.upload(folderId, name, mimeType, data);
  }

  async download(fileId: string): Promise<Buffer> {
    const file = await this.node(fileId);
    try {
      return await file.downloadBuffer({});
    } catch (err) {
      throw new StorageError(`MEGA download failed: ${(err as Error).message}`);
    }
  }

  async openStream(fileId: string, range?: ByteRange) {
    const file = await this.node(fileId);
    // megajs ranges are inclusive, like HTTP's.
    const stream = range ? file.download({ start: range.start, end: range.end }) : file.download({});
    return { stream, size: range ? range.end - range.start + 1 : (file.size ?? null), mimeType: null };
  }

  async trash(fileId: string): Promise<void> {
    const storage = await this.storage();
    const file = storage.files[fileId];
    if (file) await file.delete(false); // false = rubbish bin, not permanent
  }
}
