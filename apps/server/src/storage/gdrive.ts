import { Readable } from "node:stream";
import { google, type drive_v3 } from "googleapis";
import { googleSettings } from "../services/settings.js";
import { StorageError, type ByteRange, type FolderRef, type StorageProvider } from "./types.js";

// Only the files and folders InFrame itself makes: the rest of the account stays out of its reach.
export const GOOGLE_SCOPES = ["https://www.googleapis.com/auth/drive.file"];

const FOLDER_MIME = "application/vnd.google-apps.folder";

export function oauthClient() {
  const g = googleSettings();
  if (!g.enabled) throw new StorageError("Google Drive isn't set up yet. The admin can add it in Admin → Settings.");
  return new google.auth.OAuth2(g.clientId!, g.clientSecret!, g.redirectUri);
}

const quote = (s: string) => `'${s.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;

function wrap(err: unknown): StorageError {
  const e = err as any;
  const status = e?.code ?? e?.response?.status;
  const reason = e?.response?.data?.error_description ?? e?.response?.data?.error?.message ?? e?.message;
  if (e?.response?.data?.error === "invalid_grant" || status === 401) {
    return new StorageError("Google Drive access was revoked or expired. Sign in to Google again.", "broken");
  }
  if (status === 404) return new StorageError("That Google Drive folder or file doesn't exist, or this account can't see it.", "missing");
  if (/storageQuotaExceeded|teamDriveFileLimitExceeded/.test(JSON.stringify(e?.response?.data?.error?.errors ?? e?.errors ?? "")) || /storage quota/i.test(reason ?? "")) {
    return new StorageError("That Google Drive is full.", "full");
  }
  if (status === 403) return new StorageError(`Google Drive refused the request: ${reason}`);
  return new StorageError(`Google Drive error: ${reason ?? "unknown"}`);
}

export class GoogleDriveProvider implements StorageProvider {
  readonly name = "gdrive" as const;
  private drive: drive_v3.Drive;

  constructor(refreshToken: string) {
    const auth = oauthClient();
    auth.setCredentials({ refresh_token: refreshToken });
    this.drive = google.drive({ version: "v3", auth });
  }

  /** Display label for the connection, e.g. "you@gmail.com". */
  async accountEmail(): Promise<string> {
    try {
      const { data } = await this.drive.about.get({ fields: "user(emailAddress,displayName)" });
      return data.user?.emailAddress ?? data.user?.displayName ?? "Google Drive";
    } catch (err) {
      throw wrap(err);
    }
  }

  async space(): Promise<{ used: number; total: number } | null> {
    try {
      const { data } = await this.drive.about.get({ fields: "storageQuota(limit,usage)" });
      const total = Number(data.storageQuota?.limit ?? 0);
      return total > 0 ? { used: Number(data.storageQuota?.usage ?? 0), total } : null;
    } catch (err) {
      throw wrap(err);
    }
  }

  async createFolder(name: string, parentId?: string): Promise<FolderRef> {
    try {
      const { data } = await this.drive.files.create({
        requestBody: { name, mimeType: FOLDER_MIME, parents: parentId ? [parentId] : undefined },
        fields: "id,name,webViewLink",
        supportsAllDrives: true,
      });
      return { id: data.id!, name: data.name ?? name, url: data.webViewLink ?? null };
    } catch (err) {
      throw wrap(err);
    }
  }

  async ensureSubfolder(parentId: string, name: string): Promise<string> {
    try {
      const { data } = await this.drive.files.list({
        q: `${quote(parentId)} in parents and name = ${quote(name)} and mimeType = '${FOLDER_MIME}' and trashed = false`,
        fields: "files(id)",
        pageSize: 1,
        supportsAllDrives: true,
        includeItemsFromAllDrives: true,
      });
      const existing = data.files?.[0]?.id;
      if (existing) return existing;
    } catch (err) {
      throw wrap(err);
    }
    return (await this.createFolder(name, parentId)).id;
  }

  async upload(folderId: string, name: string, mimeType: string, data: Buffer): Promise<string> {
    try {
      const res = await this.drive.files.create({
        requestBody: { name, parents: [folderId] },
        media: { mimeType, body: Readable.from(data) },
        fields: "id",
        supportsAllDrives: true,
      });
      return res.data.id!;
    } catch (err) {
      throw wrap(err);
    }
  }

  async uploadStream(folderId: string, name: string, mimeType: string, stream: Readable, _size: number): Promise<string> {
    try {
      // googleapis uses a resumable/multipart upload and reads the stream as it goes.
      const res = await this.drive.files.create({
        requestBody: { name, parents: [folderId] },
        media: { mimeType, body: stream },
        fields: "id",
        supportsAllDrives: true,
      });
      return res.data.id!;
    } catch (err) {
      throw wrap(err);
    }
  }

  async putFile(folderId: string, name: string, mimeType: string, data: Buffer): Promise<string> {
    try {
      const { data: found } = await this.drive.files.list({
        q: `${quote(folderId)} in parents and name = ${quote(name)} and trashed = false`,
        fields: "files(id)",
        pageSize: 1,
        supportsAllDrives: true,
        includeItemsFromAllDrives: true,
      });
      const existing = found.files?.[0]?.id;
      if (existing) {
        await this.drive.files.update({
          fileId: existing,
          media: { mimeType, body: Readable.from(data) },
          supportsAllDrives: true,
        });
        return existing;
      }
    } catch (err) {
      throw wrap(err);
    }
    return this.upload(folderId, name, mimeType, data);
  }

  async download(fileId: string): Promise<Buffer> {
    try {
      const res = await this.drive.files.get(
        { fileId, alt: "media", supportsAllDrives: true },
        { responseType: "arraybuffer" },
      );
      return Buffer.from(res.data as ArrayBuffer);
    } catch (err) {
      throw wrap(err);
    }
  }

  async openStream(fileId: string, range?: ByteRange) {
    try {
      const res = await this.drive.files.get(
        { fileId, alt: "media", supportsAllDrives: true },
        { responseType: "stream", headers: range ? { Range: `bytes=${range.start}-${range.end}` } : undefined },
      );
      const len = res.headers["content-length"];
      return {
        stream: res.data as unknown as Readable,
        size: len ? Number(len) : null,
        mimeType: (res.headers["content-type"] as string | undefined) ?? null,
      };
    } catch (err) {
      throw wrap(err);
    }
  }

  async trash(fileId: string): Promise<void> {
    try {
      await this.drive.files.update({ fileId, requestBody: { trashed: true }, supportsAllDrives: true });
    } catch (err) {
      const e = wrap(err);
      // Already gone is fine — that's what we wanted.
      if (e.kind !== "missing") throw e;
    }
  }
}
