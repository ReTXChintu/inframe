import type { Readable } from "node:stream";

export type ProviderName = "gdrive" | "mega" | "memory";
export type MediaType = "image" | "video";

/** Hidden sub-folder, inside any photo folder, that holds InFrame's thumbnails and previews. */
export const META_FOLDER = ".inframe";

export interface FolderRef {
  id: string;
  name: string;
  url: string | null;
}

export interface RemoteStream {
  stream: Readable;
  size: number | null;
  mimeType: string | null;
}

/** Inclusive byte range, like an HTTP `Range: bytes=start-end` header. */
export interface ByteRange {
  start: number;
  end: number;
}

/** One connected account. */
export interface StorageProvider {
  readonly name: ProviderName;
  /** How full the account is, in bytes. null = it has no limit or doesn't say. */
  space?(): Promise<{ used: number; total: number } | null>;
  createFolder(name: string, parentId?: string): Promise<FolderRef>;
  /** Finds or creates `name` directly inside `parentId`; returns its id. */
  ensureSubfolder(parentId: string, name: string): Promise<string>;
  /** Adds a new file from memory (names may repeat). */
  upload(folderId: string, name: string, mimeType: string, data: Buffer): Promise<string>;
  /** Adds a new file from a stream of known size — used for originals, which can be large videos. */
  uploadStream(folderId: string, name: string, mimeType: string, stream: Readable, size: number): Promise<string>;
  /** Creates or replaces the file called `name` in the folder (safe to repeat). */
  putFile(folderId: string, name: string, mimeType: string, data: Buffer): Promise<string>;
  download(fileId: string): Promise<Buffer>;
  /** Stream a file, or part of it (for video seeking). */
  openStream(fileId: string, range?: ByteRange): Promise<RemoteStream>;
  /** Moves to the provider's trash/rubbish bin, so it stays recoverable. Missing files are ignored. */
  trash(fileId: string): Promise<void>;
}

/**
 * What went wrong, where it matters:
 * - broken: the account refuses our sign-in (revoked, wrong password). Only signing in again helps.
 * - full: no room left in the account.
 * - missing: the folder or file isn't there.
 * A network failure is none of these: it passes by itself.
 */
export type StorageProblem = "broken" | "full" | "missing" | "other";

export class StorageError extends Error {
  constructor(
    message: string,
    public kind: StorageProblem = "other",
  ) {
    super(message);
  }

  get connectionBroken() {
    return this.kind === "broken";
  }
}
