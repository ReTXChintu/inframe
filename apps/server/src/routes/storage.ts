import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { requireAdmin, requireUser } from "../auth/guard.js";
import { signState, verifyState } from "../auth/tokens.js";
import { config } from "../config.js";
import { one, query } from "../db/pool.js";
import { storeWaiting } from "../jobs/waiting.js";
import { encryptJson } from "../lib/crypto.js";
import { AppError, badRequest, notFound, parse } from "../lib/errors.js";
import { googleSettings } from "../services/settings.js";
import { GOOGLE_SCOPES, GoogleDriveProvider, oauthClient } from "../storage/gdrive.js";
import { StorageError } from "../storage/index.js";
import { verifyMegaLogin } from "../storage/mega.js";
import {
  defaultEventBytes,
  isFull,
  poolAccounts,
  poolPaused,
  refreshSpace,
  removeAccount,
  reorder,
  roomIn,
  saveAccount,
  sizeOf,
  type PoolAccount,
} from "../storage/pool.js";
import { email, parseId } from "./shared.js";

/*
 * Where everyone's photos are kept: the super admin's list of Google Drive and MEGA accounts
 * (storage/pool.ts). Nobody else sees the accounts, or chooses between them.
 */

const finite = (n: number) => (Number.isFinite(n) ? n : null);

function serializeAccount(a: PoolAccount, filling: string | undefined) {
  const full = isFull(a);
  return {
    id: a.id,
    provider: a.provider,
    label: a.account_label,
    /** new photos go here now | next in line | no room | needs signing in again */
    state: a.status === "error" ? "broken" : full ? "full" : a.id === filling ? "filling" : "waiting",
    error: a.last_error,
    /** It holds (or held) photos, so its place in the order is fixed. */
    locked: a.used_at !== null,
    photos: a.kept_photos,
    /** What InFrame keeps in it, in bytes. */
    keptBytes: Number(a.kept_bytes),
    maxBytes: a.max_bytes === null ? null : Number(a.max_bytes),
    /** What the account says about itself; null = no limit, or it doesn't say. */
    usedBytes: a.space_used === null ? null : Number(a.space_used),
    totalBytes: a.space_total === null ? null : Number(a.space_total),
    /** How much more fits, and the most it can hold for InFrame. null = no limit known. */
    roomBytes: finite(roomIn(a)),
    sizeBytes: finite(sizeOf(a)),
    checkedAt: a.space_checked_at,
  };
}

async function overview() {
  const accounts = await poolAccounts();
  const filling = accounts.find((a) => a.status === "ok" && !isFull(a))?.id;
  const events = await query<{ id: string; name: string; owner: string; photos: number; bytes: string; max: string | null }>(
    `SELECT e.id, e.name, u.name AS owner, COALESCE(p.n, 0)::int AS photos, COALESCE(p.bytes, 0)::text AS bytes, e.storage_max_bytes::text AS max
       FROM events e JOIN users u ON u.id = e.owner_id
       LEFT JOIN (SELECT event_id, count(*) AS n, sum(size_bytes) AS bytes FROM photos WHERE status <> 'failed' GROUP BY 1) p ON p.event_id = e.id
      ORDER BY COALESCE(p.bytes, 0) DESC, e.created_at DESC LIMIT 200`,
  );
  const waiting = await one<{ n: number }>(
    "SELECT count(*)::int AS n FROM photos WHERE status = 'failed' AND storage_file_id IS NULL AND spool_path IS NOT NULL",
  );
  return {
    accounts: accounts.map((a) => serializeAccount(a, filling)),
    /** Why nothing new can be added right now, or null. */
    paused: await poolPaused(),
    /** Photos kept on the server until there's room. */
    waitingPhotos: waiting?.n ?? 0,
    googleEnabled: googleSettings().enabled,
    devMemoryStorage: config.devMemoryStorage,
    eventMaxBytes: defaultEventBytes(),
    events: events.map((e) => ({
      id: e.id,
      name: e.name,
      owner: e.owner,
      photos: e.photos,
      bytes: Number(e.bytes),
      /** Its own limit; null = the usual one. */
      maxBytes: e.max === null ? null : Number(e.max),
    })),
  };
}

/** A new or renewed account: see how full it is, and let waiting photos in. */
async function settleIn(id: string) {
  const account = (await poolAccounts()).find((a) => a.id === id);
  if (account) await refreshSpace(account).catch(() => {}); // it says so in the list
  await storeWaiting();
}

/** Turn provider failures into 400s with the provider's own explanation. */
function storageFailure(err: unknown): never {
  if (err instanceof StorageError) throw new AppError(400, "storage", err.message);
  throw err;
}

/** Where the phone app picks up after Google's page. */
const APP_RETURN = "inframe://app/storage";

/**
 * Google can only send people back to this server, so an app that started the connection gets a
 * small page: it opens InFrame by itself, and has a button for browsers that won't.
 */
function appReturnPage(status: string) {
  const link = `${APP_RETURN}?storage=${encodeURIComponent(status)}`;
  const [title, line] = status === "connected"
    ? ["Google Drive is connected", "It's in your list now, and InFrame can keep photos there."]
    : status === "cancelled"
      ? ["Nothing was connected", "You can try again from InFrame whenever you like."]
      : ["That didn't work", "Google Drive wasn't connected. Go back to InFrame and try again."];
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="refresh" content="0;url=${link}"><title>${title}</title>
<style>body{margin:0;min-height:100vh;display:grid;place-content:center;gap:12px;padding:24px;box-sizing:border-box;text-align:center;background:#FFF6F7;color:#26090F;font:16px/1.4 system-ui,sans-serif}h1{margin:0;font-size:28px;line-height:1.1}p{margin:0;color:#6E4650}a{margin-top:8px;padding:15px 22px;border-radius:14px;background:#FF5C86;color:#26090F;font-weight:700;text-decoration:none}</style>
</head><body><h1>${title}</h1><p>${line}</p><a href="${link}">Go back to InFrame</a></body></html>`;
}

/** Safe in-app path to send the browser back to after OAuth. */
const safeReturn = (value: unknown) =>
  typeof value === "string" && value.startsWith("/") && !value.startsWith("//") ? value : "/admin";

const GB = 1024 ** 3;
const limit = z.number().int().min(GB, "At least 1 GB.").max(1024 ** 5, "At most 1,024 TB.");

export async function storageRoutes(app: FastifyInstance) {
  // Google redirects the browser here, so it can't carry our bearer token —
  // the signed `state` says who started the flow.
  app.get("/api/storage/google/callback", async (req, reply) => {
    const q = req.query as Record<string, string | undefined>;
    const state = q.state ? await verifyState<{ uid: string; ret: string; app?: boolean; typ?: string }>(q.state) : null;
    const back = (status: string) => state?.app
      ? reply.type("text/html; charset=utf-8").header("Cache-Control", "no-store").send(appReturnPage(status))
      : reply.redirect(`${config.appUrl}${safeReturn(state?.ret)}${safeReturn(state?.ret).includes("?") ? "&" : "?"}storage=${status}`);
    if (state?.typ !== "drive") return reply.redirect(`${config.appUrl}/admin?storage=expired`);
    if (q.error || !q.code) return back("cancelled");

    try {
      // Still an admin? The link may have been lying around.
      if (!(await one("SELECT 1 FROM users WHERE id = $1 AND is_admin", [state.uid]))) return back("failed");
      const { tokens } = await oauthClient().getToken(q.code);
      if (!tokens.refresh_token) return back("no-refresh-token");
      const accountEmail = await new GoogleDriveProvider(tokens.refresh_token).accountEmail();
      const { id } = await saveAccount("gdrive", accountEmail, encryptJson({ refreshToken: tokens.refresh_token }), state.uid);
      await settleIn(id);
      return back("connected");
    } catch (err) {
      req.log.warn({ err }, "google oauth callback failed");
      return back("failed");
    }
  });

  /** Phone apps from before the shared list still ask for "your accounts" when making an event: there are none. */
  app.get("/api/storage/connections", { preHandler: requireUser }, async () => ({ connections: [], googleEnabled: false, devMemoryStorage: false }));

  app.register(async (admin) => {
    admin.addHook("preHandler", requireAdmin);

    admin.get("/api/admin/storage", async () => overview());

    admin.post("/api/admin/storage/google/start", async (req) => {
      const body = parse(z.object({ returnTo: z.string().max(300).optional(), /** The phone app: come back to it, not to the website. */ app: z.boolean().optional() }), req.body ?? {});
      if (!googleSettings().enabled) throw badRequest("Google Drive isn't set up yet. Add its client ID and secret in Admin on the website first.");
      const state = await signState({ typ: "drive", uid: req.user.id, ret: safeReturn(body.returnTo), ...(body.app ? { app: true } : {}) });
      const url = oauthClient().generateAuthUrl({
        access_type: "offline",
        // Always ask, so Google always returns a refresh token; and which account, as there can be several.
        prompt: "select_account consent",
        scope: GOOGLE_SCOPES,
        state,
      });
      return { url };
    });

    admin.post("/api/admin/storage/mega", { config: { rateLimit: { max: 6, timeWindow: "1 minute" } } }, async (req, reply) => {
      const body = parse(z.object({ email, password: z.string().min(1, "Enter the MEGA password.").max(200) }), req.body);
      try {
        await verifyMegaLogin(body);
      } catch (err) {
        storageFailure(err);
      }
      const { id, added } = await saveAccount("mega", body.email, encryptJson({ email: body.email, password: body.password }), req.user.id);
      await settleIn(id);
      if (added) reply.code(201);
      return { id, ...(await overview()) };
    });

    /** Development only (DEV_MEMORY_STORAGE=true): a throwaway in-memory account. */
    admin.post("/api/admin/storage/dev-memory", async (req, reply) => {
      if (!config.devMemoryStorage) throw notFound("Route");
      const { id, added } = await saveAccount("memory", "Dev memory storage (lost on restart)", encryptJson({}), req.user.id);
      if (added) reply.code(201);
      return { id, ...(await overview()) };
    });

    /** The order they fill up in: every account's id, first to fill first. */
    admin.put("/api/admin/storage/order", async (req) => {
      const { ids } = parse(z.object({ ids: z.array(z.string().uuid()).max(500) }), req.body);
      await reorder(ids);
      return overview();
    });

    /** The most InFrame may keep in an account (null = as much as fits). */
    admin.patch("/api/admin/storage/accounts/:id", async (req) => {
      const id = parseId(req.params);
      const { maxBytes } = parse(z.object({ maxBytes: limit.nullable() }), req.body);
      const row = await one("UPDATE storage_connections SET max_bytes = $2 WHERE id = $1 AND position IS NOT NULL RETURNING 1", [id, maxBytes]);
      if (!row) throw notFound("Storage account");
      await storeWaiting();
      return overview();
    });

    /** Sign in to it now and see how full it is. */
    admin.post("/api/admin/storage/accounts/:id/check", { config: { rateLimit: { max: 12, timeWindow: "1 minute" } } }, async (req) => {
      const id = parseId(req.params);
      const account = (await poolAccounts()).find((a) => a.id === id);
      if (!account) throw notFound("Storage account");
      try {
        await refreshSpace(account);
      } catch (err) {
        storageFailure(err);
      }
      await storeWaiting();
      return overview();
    });

    admin.delete("/api/admin/storage/accounts/:id", async (req) => {
      await removeAccount(parseId(req.params));
      return overview();
    });

    /** How much one event may hold (null = the usual limit, "storage.eventMaxBytes" in the settings). */
    admin.patch("/api/admin/storage/events/:id", async (req) => {
      const id = parseId(req.params);
      const { maxBytes } = parse(z.object({ maxBytes: limit.nullable() }), req.body);
      if (!(await one("UPDATE events SET storage_max_bytes = $2 WHERE id = $1 RETURNING 1", [id, maxBytes]))) throw notFound("Event");
      return overview();
    });
  });
}
