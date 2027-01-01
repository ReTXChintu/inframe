import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { requireUser } from "../auth/guard.js";
import { one, query } from "../db/pool.js";
import { notFound, parse } from "../lib/errors.js";
import { eventAccess } from "../services/access.js";
import { galleryQuery } from "../services/gallery.js";
import { eventAdders, eventIsOver, eventRecap, eventStory, foundIn, memories, newSince, RECAP_MIN, recapReady } from "../services/moments.js";
import { noticePrefs, noticeSamples, saveNoticePrefs, type NoticePrefs } from "../services/notice-prefs.js";
import { pushAvailable } from "../services/push.js";
import { NOTICE_KINDS, VOICES, type NoticeKind } from "../services/voice.js";
import { parseId } from "./shared.js";

/** The viewer's own date. Without it, the server's (UTC) one. */
export const today = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a YYYY-MM-DD date.")
  .optional()
  .transform((v) => v ?? new Date().toISOString().slice(0, 10));

const instant = z
  .string()
  .max(40)
  .refine((v) => !Number.isNaN(Date.parse(v)), "Use an ISO date and time.")
  .optional()
  .transform((v) => (v ? new Date(v) : null));

const hour = z.number().int().min(0).max(23);

const serializePrefs = (p: NoticePrefs) => ({
  /** false = this server has no push set up: nothing will arrive whatever is switched on. */
  available: pushAvailable(),
  kinds: p.kinds,
  voice: p.voice,
  quiet: p.quiet,
});

export async function momentRoutes(app: FastifyInstance) {
  app.addHook("preHandler", requireUser);

  /**
   * The event in chapters (days, or albums), each with its totals, who added how many and its first
   * photos. Same filters and rules about what a guest may see as GET /api/events/:id/photos.
   */
  app.get("/api/events/:id/story", async (req) => {
    const id = parseId(req.params);
    const access = await eventAccess(id, req.user.id);
    const q = parse(
      galleryQuery.extend({
        group: z.enum(["day", "album", "auto"]).default("auto"),
        preview: z.coerce.number().int().min(1).max(24).default(8),
        since: instant,
      }),
      req.query,
    );
    return eventStory(access, req.user.id, q);
  });

  /** You've looked at the event: what's there now is no longer new. Returns what was new until this moment. */
  app.post("/api/events/:id/seen", async (req) => {
    const id = parseId(req.params);
    const access = await eventAccess(id, req.user.id);
    const fresh = await newSince(access, req.user.id);
    await query("UPDATE event_members SET last_seen_at = now() WHERE event_id = $1 AND user_id = $2", [id, req.user.id]);
    return { newSince: fresh };
  });

  /** Who added how many, most first. */
  app.get("/api/events/:id/added-by", async (req) => {
    const access = await eventAccess(parseId(req.params), req.user.id);
    return eventAdders(access, req.user.id);
  });

  /** Everything the recap's cards need, or why there isn't one. */
  app.get("/api/events/:id/recap", async (req) => {
    const access = await eventAccess(parseId(req.params), req.user.id);
    const q = parse(z.object({ today }), req.query);
    if (!access.canViewAll) return { ready: false, reason: "hidden" as const };
    if (!access.event.starts_on && !access.event.ends_on) return { ready: false, reason: "no-dates" as const };
    if (!eventIsOver(access.event, q.today)) return { ready: false, reason: "not-over" as const };
    if (!(await recapReady(access, q.today))) return { ready: false, reason: "too-few" as const, needs: RECAP_MIN };
    return { ready: true, recap: await eventRecap(access, req.user.id) };
  });

  /** One of your people (default: you), event by event. */
  app.get("/api/me/found", async (req) => {
    const q = parse(
      z.object({ personId: z.string().uuid().optional(), each: z.coerce.number().int().min(0).max(12).default(5), since: instant }),
      req.query,
    );
    const person = q.personId
      ? await one<{ id: string }>("SELECT id FROM people WHERE id = $1 AND owner_id = $2", [q.personId, req.user.id])
      : await one<{ id: string }>("SELECT id FROM people WHERE owner_id = $1 AND kind = 'self'", [req.user.id]);
    if (!person) throw notFound("Person");
    return foundIn(req.user.id, person.id, q);
  });

  /** "One year ago today": your events with photos from this day in an earlier year. */
  app.get("/api/me/memories", async (req) => {
    const q = parse(z.object({ today }), req.query);
    return { memories: await memories(req.user.id, q.today) };
  });

  // ─── Notifications ─────────────────────────────────────────────────────
  /** `samples`: how each kind reads in each voice, for the preview. */
  app.get("/api/me/notifications", async (req) => ({ ...serializePrefs(await noticePrefs(req.user.id)), samples: await noticeSamples(req.user.id) }));

  /** Any subset. `utcOffsetMinutes` is the phone's clock, so quiet hours and "at 9 pm" mean theirs. */
  app.patch("/api/me/notifications", async (req) => {
    const body = parse(
      z.object({
        kinds: z.object(Object.fromEntries(NOTICE_KINDS.map((k) => [k, z.boolean()])) as Record<NoticeKind, z.ZodBoolean>).partial().strict(),
        voice: z.enum(VOICES),
        quiet: z.object({ on: z.boolean(), from: hour, to: hour }).partial(),
        utcOffsetMinutes: z.number().int().min(-720).max(840),
      }).partial(),
      req.body ?? {},
    );
    return serializePrefs(await saveNoticePrefs(req.user.id, body));
  });
}
