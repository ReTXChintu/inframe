import { one } from "../db/pool.js";
import { AppError, forbidden, notFound } from "../lib/errors.js";
import { PAUSED_TEXT, type Paused } from "../storage/pool.js";

export type Role = "owner" | "cohost" | "member";

export interface EventRow {
  id: string;
  owner_id: string;
  name: string;
  kind: "trip" | "wedding" | "party" | "other";
  starts_on: string | null;
  ends_on: string | null;
  cover_photo_id: string | null;
  join_code: string;
  join_enabled: boolean;
  guest_uploads: boolean;
  guests_see_all: boolean;
  face_search: boolean;
  /** How much it may hold, if it has a limit of its own. */
  storage_max_bytes: number | string | null;
  /** Set when another app of the suite (Trippin) created and steers this event. */
  external_source: string | null;
  external_id: string | null;
  external_url: string | null;
  /** false = it was linked once and has since been unlinked (it's a normal event now). */
  external_linked: boolean | null;
  /** What each guest may add in all: files, and bytes (pg hands bigint back as a string). NULL = no limit. */
  guest_max_items: number | null;
  guest_max_bytes: number | string | null;
  created_at: Date;
}

export interface GuestLimits {
  maxItems: number | null;
  maxBytes: number | null;
}

export interface GuestAllowance extends GuestLimits {
  usedItems: number;
  usedBytes: number;
}

export const guestLimits = (e: Pick<EventRow, "guest_max_items" | "guest_max_bytes">): GuestLimits => ({
  maxItems: e.guest_max_items ?? null,
  maxBytes: e.guest_max_bytes === null || e.guest_max_bytes === undefined ? null : Number(e.guest_max_bytes),
});

/** What this guest has added to the event so far (failed uploads don't count). */
export async function guestUsage(eventId: string, userId: string): Promise<{ usedItems: number; usedBytes: number }> {
  const row = await one<{ items: number; bytes: string | null }>(
    `SELECT count(*)::int AS items, COALESCE(sum(size_bytes), 0)::text AS bytes
       FROM photos WHERE event_id = $1 AND uploader_id = $2 AND source = 'upload' AND status <> 'failed'`,
    [eventId, userId],
  );
  return { usedItems: row?.items ?? 0, usedBytes: Number(row?.bytes ?? 0) };
}

export function formatBytes(n: number): string {
  if (n >= 1024 ** 4) return `${+(n / 1024 ** 4).toFixed(n % 1024 ** 4 === 0 ? 0 : 1)} TB`;
  if (n >= 1024 ** 3) return `${+(n / 1024 ** 3).toFixed(n % 1024 ** 3 === 0 ? 0 : 1)} GB`;
  if (n >= 1024 ** 2) return `${Math.round(n / 1024 ** 2)} MB`;
  return `${Math.max(1, Math.round(n / 1024))} KB`;
}

/**
 * The reason a guest's upload is refused by the event's per-guest limit, or
 * null when it fits. `nextBytes` is the size of the file about to be added
 * (unknown before it's read: pass 0 to check only the count).
 */
export function guestLimitError(limits: GuestLimits, used: { usedItems: number; usedBytes: number }, nextBytes: number): AppError | null {
  if (limits.maxItems !== null && used.usedItems >= limits.maxItems) {
    return new AppError(
      409,
      "guest_limit",
      `This event allows ${limits.maxItems} ${limits.maxItems === 1 ? "photo" : "photos"} per guest; you've reached it.`,
      { limit: "items", maxItems: limits.maxItems, usedItems: used.usedItems },
    );
  }
  if (limits.maxBytes !== null && used.usedBytes + nextBytes > limits.maxBytes) {
    const detail = used.usedBytes >= limits.maxBytes
      ? "you've reached it."
      : `you've used ${formatBytes(used.usedBytes)}, and this file would take you over it.`;
    return new AppError(409, "guest_limit", `This event allows ${formatBytes(limits.maxBytes)} per guest; ${detail}`, {
      limit: "bytes",
      maxBytes: limits.maxBytes,
      usedBytes: used.usedBytes,
    });
  }
  return null;
}

export interface EventAccess {
  event: EventRow;
  role: Role;
  isHost: boolean;
  isOwner: boolean;
  /** May browse every photo (not just their own matches / uploads / favourites). */
  canViewAll: boolean;
  canUpload: boolean;
  /** May use face search ("Me" and family tabs). */
  canFaceSearch: boolean;
}

/**
 * The caller's standing in an event. Non-members get a 404 rather than a 403
 * so event ids can't be probed for existence.
 */
export async function eventAccess(eventId: string, userId: string): Promise<EventAccess> {
  const row = await one<EventRow & { role: Role }>(
    `SELECT e.*, m.role FROM events e
       JOIN event_members m ON m.event_id = e.id AND m.user_id = $2
      WHERE e.id = $1`,
    [eventId, userId],
  );
  if (!row) throw notFound("Event");
  const { role, ...event } = row;
  const isHost = role === "owner" || role === "cohost";
  return {
    event,
    role,
    isHost,
    isOwner: role === "owner",
    canViewAll: isHost || event.guests_see_all,
    canUpload: isHost || event.guest_uploads,
    canFaceSearch: isHost || event.face_search,
  };
}

/** Nothing new can be added to any event right now: there's nowhere to keep it. */
export const storagePausedError = (why: Paused) => new AppError(409, "storage_paused", PAUSED_TEXT[why]);

/** Why the event can't take `nextBytes` more, or null when it can. */
export function eventFullError(max: number, used: number, nextBytes: number): AppError | null {
  if (used < max && used + nextBytes <= max) return null;
  const detail = used >= max ? "it's full." : `${formatBytes(used)} is used, and this file would take it over.`;
  return new AppError(409, "event_full", `This event can hold ${formatBytes(max)}; ${detail}`, { maxBytes: max, usedBytes: used });
}

export async function hostAccess(eventId: string, userId: string) {
  const access = await eventAccess(eventId, userId);
  if (!access.isHost) throw forbidden("Only the event's hosts can do that.");
  return access;
}

export async function ownerAccess(eventId: string, userId: string) {
  const access = await eventAccess(eventId, userId);
  if (!access.isOwner) throw forbidden("Only the event owner can do that.");
  return access;
}

/**
 * SQL predicate (on alias `p` = photos) for photos a member may see even when
 * the event hides "All photos": their uploads, their favourites, and photos
 * matched to one of their people. `$userParam` is the placeholder for the user id.
 */
export const ownPhotoPredicate = (userParam: string) => `(
  p.uploader_id = ${userParam}
  OR EXISTS (SELECT 1 FROM favorites fv WHERE fv.photo_id = p.id AND fv.user_id = ${userParam})
  OR EXISTS (SELECT 1 FROM photo_matches pm JOIN people pp ON pp.id = pm.person_id
              WHERE pm.photo_id = p.id AND pp.owner_id = ${userParam})
)`;
