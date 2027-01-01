import { z } from "zod";
import { one } from "../db/pool.js";
import { badRequest, forbidden, notFound } from "../lib/errors.js";
import type { EventAccess } from "./access.js";

/** Which of an event's photos a gallery shows: shared by the listing and its chapters. */
export const galleryQuery = z.object({
  view: z.enum(["all", "me", "person", "favorites", "uploads", "folder"]).default("all"),
  personId: z.string().uuid().optional(),
  folderId: z.string().uuid().optional(),
  order: z.enum(["newest", "oldest"]).default("newest"),
});
export type GalleryQuery = z.infer<typeof galleryQuery>;

export interface GalleryFilter {
  /** Conditions on `p` (photos) and `fv` (the viewer's favourites): `$1` = viewer, `$2` = event, then `params`. */
  where: string[];
  params: unknown[];
  /** Only the viewer's own photos: the event hides everyone's from them. */
  ownOnly: boolean;
}

/**
 * The day a photo belongs to. A camera writes the time on the wall where the photo was taken, with
 * no time zone, and that is stored as if it were UTC; so UTC is the clock to read it back with.
 */
export const DAY_SQL = "to_char(p.taken_at AT TIME ZONE 'UTC', 'YYYY-MM-DD')";

export async function galleryFilter(access: EventAccess, userId: string, q: GalleryQuery): Promise<GalleryFilter> {
  const where = ["p.event_id = $2"];
  const params: unknown[] = [access.event.id];
  const add = (sql: (n: string) => string, value: unknown) => {
    params.push(value);
    where.push(sql(`$${params.length + 1}`));
  };
  let ownOnly = !access.canViewAll;

  switch (q.view) {
    case "all":
    case "folder":
      if (!access.canViewAll) throw forbidden("The hosts have hidden the full gallery for this event.");
      if (q.view === "folder") {
        if (!q.folderId) throw badRequest("Pick an album.");
        add((n) => `p.folder_id = ${n}`, q.folderId);
      }
      break;
    case "me":
    case "person": {
      if (!access.canFaceSearch) throw forbidden("Face search is turned off for this event.");
      const person = q.view === "me"
        ? await one<{ id: string }>("SELECT id FROM people WHERE owner_id = $1 AND kind = 'self'", [userId])
        : q.personId
          ? await one<{ id: string }>("SELECT id FROM people WHERE id = $1 AND owner_id = $2", [q.personId, userId])
          : undefined;
      if (!person) throw notFound("Person");
      add((n) => `EXISTS (SELECT 1 FROM photo_matches pm WHERE pm.photo_id = p.id AND pm.person_id = ${n})`, person.id);
      ownOnly = false; // a match is already "theirs"
      break;
    }
    case "favorites":
      where.push("fv.user_id IS NOT NULL");
      ownOnly = false;
      break;
    case "uploads":
      where.push("p.uploader_id = $1");
      ownOnly = false;
      break;
  }
  return { where, params, ownOnly };
}
