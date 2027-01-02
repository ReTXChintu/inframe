export interface User {
  id: string;
  email: string;
  name: string;
  /** The first account is the super admin (Admin → Settings). */
  isAdmin: boolean;
  createdAt: string;
}

export type SettingKey =
  | "google.clientId"
  | "google.clientSecret"
  | "smtp.host"
  | "smtp.port"
  | "smtp.secure"
  | "smtp.user"
  | "smtp.pass"
  | "smtp.from"
  | "storage.eventMaxBytes"
  | "model.url"
  | "model.apiKey"
  | "model.apiKeyHeader"
  | "model.timeoutMs"
  | "model.matchThreshold";

export interface AdminSettings {
  settings: Record<SettingKey, { value: string | number | boolean | null; set: boolean; source: "admin" | "env" | "default" }>;
  googleRedirectUri: string;
}

export interface Person {
  id: string;
  kind: "self" | "family";
  name: string;
  relation: string | null;
  hasSelfie: boolean;
  enrolledAt: string | null;
  selfieUrl: string | null;
  matchCount: number;
  /** Present on event detail: matches inside that event. */
  eventCount?: number;
}

export interface Me {
  user: User;
  self: Person | null;
  pendingInvites: number;
}

export type EventKind = "trip" | "wedding" | "party" | "other";
export type Role = "owner" | "cohost" | "member";
export type ProviderName = "gdrive" | "mega" | "memory";

/** Another app of the suite that created and steers the event (Trippin). `linked: false` once it was unlinked. */
export interface ExternalLink {
  source: "trippin";
  url: string | null;
  linked: boolean;
}

export interface EventSummary {
  id: string;
  name: string;
  kind: EventKind;
  startsOn: string | null;
  endsOn: string | null;
  createdAt: string;
  role: Role;
  photoCount: number;
  memberCount: number;
  myCount: number;
  coverUrl: string | null;
  external: ExternalLink | null;
  /** Of `photoCount`, the ones that are videos. */
  videoCount: number;
  /** Added since this person last looked, and how many of those they're in. */
  newCount: number;
  newMine: number;
  recapReady: boolean;
  /** The cover big enough for a poster card. */
  coverLargeUrl: string | null;
  /** Up to four to show on the card. */
  photos: Photo[];
  /** Up to five of the people in it. */
  faces: Face[];
}

/** Someone in the event, by name. Only your own photo is ever shown; the rest are initials. */
export interface Face {
  userId: string;
  name: string;
  isYou: boolean;
}

export interface Folder {
  id: string;
  name: string;
  count: number;
}

export interface GuestAllowance {
  maxItems: number | null;
  maxBytes: number | null;
  usedItems: number;
  usedBytes: number;
}

/** Files and bytes a guest may still add; null on a side that isn't limited. */
export function allowanceLeft(a: GuestAllowance) {
  const clamp = (max: number | null, used: number) => (max === null ? null : Math.max(0, max - used));
  const items = clamp(a.maxItems, a.usedItems);
  const bytes = clamp(a.maxBytes, a.usedBytes);
  return { items, bytes, limited: items !== null || bytes !== null, exhausted: items === 0 || bytes === 0 };
}

export interface EventDetail {
  id: string;
  name: string;
  kind: EventKind;
  startsOn: string | null;
  endsOn: string | null;
  createdAt: string;
  owner: { id: string; name: string };
  role: Role;
  isHost: boolean;
  isOwner: boolean;
  can: { viewAll: boolean; upload: boolean; faceSearch: boolean };
  settings: {
    joinEnabled: boolean;
    guestUploads: boolean;
    guestsSeeAll: boolean;
    faceSearch: boolean;
    /** What each guest may add in all; null = no limit. */
    guestMaxItems: number | null;
    guestMaxBytes: number | null;
  };
  /** This viewer's share of the per-guest allowance; null for hosts, who have no cap. */
  guestAllowance: GuestAllowance | null;
  joinCode: string | null;
  coverPhotoId: string | null;
  coverUrl: string | null;
  coverLargeUrl: string | null;
  recapReady: boolean;
  newSince: { since: string | null; count: number; mine: number } | null;
  faces: Face[];
  external: ExternalLink | null;
  storage: {
    /** New photos can be added (the same for every event). Otherwise `paused` says why. */
    connected: boolean;
    paused: StoragePaused | null;
    /** For hosts: how much of what the event may hold is used. */
    usedBytes: number | null;
    maxBytes: number | null;
  };
  counts: {
    all: number | null;
    videos: number | null;
    me: number;
    favorites: number;
    uploads: number;
    members: number;
    failed: number | null;
    processing: number | null;
  };
  folders: Folder[];
  people: Person[];
}

export interface Photo {
  id: string;
  eventId: string;
  eventName?: string;
  folderId: string | null;
  uploaderId: string | null;
  uploaderName: string | null;
  source: "upload" | "storage";
  mediaType: "image" | "video";
  durationMs: number | null;
  originalName: string;
  sizeBytes: number | null;
  width: number | null;
  height: number | null;
  takenAt: string | null;
  sortAt: string;
  createdAt: string;
  addedAt: string;
  status: "pending" | "processing" | "ready" | "failed";
  faceStatus: "pending" | "processing" | "done" | "failed" | "skipped";
  faceCount: number;
  error: string | null;
  favorite: boolean;
  people: { id: string; name: string; kind: "self" | "family" }[];
  thumbUrl: string | null;
  /** A middle size, for rows of photos. */
  tileUrl: string | null;
  previewUrl: string | null;
  originalUrl: string | null;
}

export interface PhotoDetail extends Photo {
  folderName: string | null;
  canDelete: boolean;
  canSetCover: boolean;
}

export interface PhotoPage {
  items: Photo[];
  nextCursor: string | null;
}

export interface Member {
  userId: string;
  name: string;
  email: string | null;
  role: Role;
  joinedAt: string;
  isYou: boolean;
  /** How many they added; null when the album is the host's alone. */
  addedCount: number | null;
}

export interface PendingInvite {
  id: string;
  email: string;
  role: "cohost" | "member";
  createdAt: string;
  expiresAt: string;
  invitedBy: string | null;
}

export interface MyInvite {
  id: string;
  role: "cohost" | "member";
  createdAt: string;
  invitedBy: string | null;
  eventId: string;
  eventName: string;
  eventKind: EventKind;
  startsOn: string | null;
  endsOn: string | null;
  memberCount: number;
  photoCount: number;
}

export interface EventPreview {
  id: string;
  name: string;
  kind: EventKind;
  startsOn: string | null;
  endsOn: string | null;
  ownerName: string;
  memberCount: number;
  photoCount: number;
}

/** Nowhere connected yet, no room left, or an account that needs signing in again. */
export type StoragePaused = "setup" | "full" | "broken";

/** One of the accounts everyone's photos are kept in (Admin). */
export interface StorageAccount {
  id: string;
  provider: ProviderName;
  label: string;
  /** new photos go here now | its turn comes | no room | needs signing in again */
  state: "filling" | "waiting" | "full" | "broken";
  error: string | null;
  /** It holds photos, so its place in the order is fixed. */
  locked: boolean;
  photos: number;
  keptBytes: number;
  maxBytes: number | null;
  usedBytes: number | null;
  totalBytes: number | null;
  /** null = no limit known. */
  roomBytes: number | null;
  sizeBytes: number | null;
  checkedAt: string | null;
}

export interface StorageOverview {
  accounts: StorageAccount[];
  paused: StoragePaused | null;
  waitingPhotos: number;
  googleEnabled: boolean;
  devMemoryStorage: boolean;
  /** What an event may hold unless it has a limit of its own. */
  eventMaxBytes: number;
  events: { id: string; name: string; owner: string; photos: number; bytes: number; maxBytes: number | null }[];
}

// ─── The event told as a story ─────────────────────────────────────────
export interface AddedBy extends Face {
  count: number;
}

export interface Chapter {
  key: string;
  kind: "day" | "later" | "album" | "unfiled";
  folderId: string | null;
  title: string | null;
  /** First and last day in it, "YYYY-MM-DD" on the cameras' clocks. */
  from: string | null;
  to: string | null;
  photos: number;
  videos: number;
  /** Arrived since you last looked. */
  fresh: number;
  addedBy: AddedBy[];
  items: Photo[];
  nextCursor: string | null;
}

export interface Story {
  group: "day" | "album";
  chapters: Chapter[];
}

export interface AddedByList {
  addedBy: (AddedBy & { photos: number; videos: number })[];
  /** Files that came straight from the storage folder. */
  unknown: number;
}

export type Recap =
  | { ready: false; reason: "hidden" | "no-dates" | "not-over" | "too-few"; needs?: number }
  | {
      ready: true;
      recap: {
        totals: { photos: number; videos: number; people: number; days: number | null };
        wall: Photo[];
        you: { count: number; best: Photo | null; photos: Photo[] };
        addedBy: AddedBy[];
        busiest: { day: string; hour: number; count: number; hours: { hour: number; count: number }[]; photo: Photo | null } | null;
        last: Photo | null;
      };
    };

export interface Found {
  total: number;
  events: { id: string; name: string; kind: EventKind; startsOn: string | null; endsOn: string | null; count: number; photos: Photo[] }[];
  fresh: { count: number; photos: Photo[] };
}

export interface Memory {
  eventId: string;
  eventName: string;
  kind: EventKind;
  day: string;
  yearsAgo: number;
  count: number;
  mine: number;
  photo: Photo | null;
}

export type NewsKind = "me" | "family" | "add" | "inv" | "join" | "trip" | "start" | "recap" | "year" | "fav" | "full" | "up";
export type Voice = "mix" | "cheeky" | "hinglish" | "coach";

export interface NewsSettings {
  /** Whether this server can send to phones at all. */
  available: boolean;
  kinds: Record<NewsKind, boolean>;
  voice: Voice;
  /** Whole hours, 0 to 23. */
  quiet: { on: boolean; from: number; to: number };
  samples?: Partial<Record<NewsKind, Partial<Record<Voice, { title: string; body: string }>>>>;
}
