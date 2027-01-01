import { useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useMatch, useNavigate, useNavigationType } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { plural, shortDates, When } from "@/lib/format";
import { useEvents } from "@/lib/queries";
import { connectSocket, disconnectSocket, useSocketEvent } from "@/lib/socket";
import type { EventSummary, Photo, PhotoPage } from "@/lib/types";
import { isSafe, isSending, useAllUploads } from "@/lib/uploads";
import { AndroidAppBanner } from "@/components/AndroidApp";
import { useFeedback } from "@/components/feedback";
import type { IconName } from "@/components/icons";
import { Avatar, Button, Chip, cx, Drawer, Ic, IconButton, KIND_ICON, Logo, MiniPrints, Waiting } from "@/components/ui";

interface NavItem {
  to: string;
  label: string;
  icon: IconName;
}
const EVENTS: NavItem = { to: "/", label: "Events", icon: "prints" };
const YOU: NavItem = { to: "/photos", label: "You", icon: "me" };
const PEOPLE: NavItem = { to: "/people", label: "People", icon: "users" };
const ADMIN: NavItem = { to: "/admin", label: "Admin", icon: "lock" };

/** The bar along the top (and along the bottom on phones), and everything that can turn up over any page. */
export function AppShell() {
  const { me } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const how = useNavigationType();
  const [adding, setAdding] = useState(false);
  const user = me?.user;
  const invites = me?.pendingInvites ?? 0;

  useEffect(() => {
    connectSocket();
    return () => disconnectSocket();
  }, []);

  // A new page starts at its top; Back leaves the browser's own place alone.
  useEffect(() => {
    if (how !== "POP" && !window.location.hash) window.scrollTo(0, 0);
  }, [pathname, how]);

  useShellNews();
  const photoAlert = usePhotoAlert();

  const onEvent = useMatch("/events/:id")?.params.id;
  const addPhotos = () => (onEvent && onEvent !== "new" ? navigate(`/events/${onEvent}/upload`) : setAdding(true));

  const isOn = (to: string) => (to === "/" ? pathname === "/" || pathname.startsWith("/events") || pathname.startsWith("/join") || pathname.startsWith("/invite") : pathname.startsWith(to));
  const nav = [EVENTS, YOU, PEOPLE, ...(user?.isAdmin ? [ADMIN] : [])];

  const tab = (n: NavItem) => (
    <NavLink key={n.to} to={n.to} className={cx("tab", isOn(n.to) && "on")} aria-current={isOn(n.to) ? "page" : undefined}>
      <span className="relative">
        <Ic n={n.icon} s={24} />
        {n.to === "/" && invites > 0 && (
          <span className="badge" aria-label={plural(invites, "invitation")}>
            {invites}
          </span>
        )}
      </span>
      {n.label}
    </NavLink>
  );

  return (
    <div style={{ minHeight: "100dvh" }}>
      <a href="#main" className="btn sm sr-only focus:not-sr-only" style={{ position: "fixed", left: 12, top: 12, zIndex: 90 }}>
        Skip to the page
      </a>
      <AndroidAppBanner />
      <header className="top">
        <Link to="/" aria-label="InFrame, go to Events" className="row" style={{ minHeight: 44, marginRight: 10 }}>
          <Logo />
        </Link>
        <nav className="row wid" style={{ gap: 4 }} aria-label="Main">
          {nav.map((n) => (
            <NavLink key={n.to} to={n.to} className={cx("tnb relative", isOn(n.to) && "on")} aria-current={isOn(n.to) ? "page" : undefined}>
              <Ic n={n.icon} s={18} />
              {n.label}
            </NavLink>
          ))}
        </nav>
        <span className="grow" />
        {invites > 0 && (
          <Link to="/#invites" className="chip relative wid" aria-label={`${plural(invites, "invitation")} waiting`} title={`${plural(invites, "invitation")} waiting`}>
            <Ic n="mail" s={18} />
            <span className="num">{invites}</span>
          </Link>
        )}
        <Link to="/join" className="chip wid" aria-label="Join with a code" title="Join with a code">
          <Ic n="qr" s={18} />
          <span className="hid">Join with a code</span>
        </Link>
        <Link to="/events/new" className="chip wid" aria-label="New event" title="New event">
          <Ic n="plus" s={18} />
          <span className="hid">New event</span>
        </Link>
        <Button size="sm" icon="prints" className="wid" onClick={addPhotos}>
          Add photos
        </Button>
        <Link to="/join" className="ib soft nar" aria-label="Join with a code">
          <Ic n="qr" s={20} />
        </Link>
        <Link to="/events/new" className="ib soft nar" aria-label="New event">
          <Ic n="plus" s={20} />
        </Link>
        <Link
          to="/settings"
          aria-label="Me: your account and settings"
          title={user ? `${user.name}, ${user.email}` : undefined}
          style={{ borderRadius: "50%", padding: 2, border: `2.5px solid ${isOn("/settings") ? "var(--p)" : "transparent"}` }}
        >
          <Avatar name={user?.name ?? "?"} src={me?.self?.selfieUrl} size={40} />
        </Link>
      </header>

      <main id="main" className="pg" tabIndex={-1} style={{ outline: "none" }}>
        <Outlet />
      </main>

      <nav className="mnav" aria-label="Main">
        {tab(EVENTS)}
        {tab(YOU)}
        <button type="button" className="tab" onClick={addPhotos} aria-label="Add photos">
          <span className="flex items-center justify-center" style={{ width: 58, height: 58, marginTop: -30, borderRadius: "50%", background: "var(--p)", color: "var(--pt)", border: "5px solid var(--card)" }}>
            <Ic n="plus" s={26} w={2.6} />
          </span>
          Add
        </button>
        {tab(PEOPLE)}
        {tab({ to: "/settings", label: "Me", icon: "user" })}
      </nav>

      <UploadPill />
      {photoAlert}
      <WhichEvent open={adding} onClose={() => setAdding(false)} />
    </div>
  );
}

/** News from the server that isn't about one page. */
function useShellNews() {
  const qc = useQueryClient();
  const { toast } = useFeedback();
  const navigate = useNavigate();
  useSocketEvent("invites:changed", () => {
    qc.invalidateQueries({ queryKey: ["me"] });
    qc.invalidateQueries({ queryKey: ["invites"] });
  });
  useSocketEvent<{ eventId: string }>("event:removed", ({ eventId }) => {
    qc.invalidateQueries({ queryKey: ["events"] });
    qc.removeQueries({ queryKey: ["event", eventId] });
    if (window.location.pathname.startsWith(`/events/${eventId}`)) {
      toast("You're no longer in that event.", "info");
      navigate("/");
    }
  });
}

interface Alert {
  eventId: string;
  count: number;
  photos: Photo[];
}

/**
 * "You're in 4 new photos", with the photos. They arrive in bursts (a whole batch of someone's), so
 * they're collected for a moment first. Nothing while you're already looking at that event.
 */
function usePhotoAlert() {
  const qc = useQueryClient();
  const [alert, setAlert] = useState<Alert | null>(null);
  const waiting = useRef(new Map<string, number>());
  const timer = useRef<number | undefined>(undefined);
  const { pathname } = useLocation();

  useSocketEvent<{ eventId: string; photoId: string }>("photo:matched", ({ eventId }) => {
    waiting.current.set(eventId, (waiting.current.get(eventId) ?? 0) + 1);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(async () => {
      const batch = [...waiting.current];
      waiting.current.clear();
      qc.invalidateQueries({ queryKey: ["photos"] });
      qc.invalidateQueries({ queryKey: ["events"] });
      for (const [id] of batch) qc.invalidateQueries({ queryKey: ["event", id] });
      const [id, count] = batch.filter(([e]) => window.location.pathname !== `/events/${e}`).sort((a, b) => b[1] - a[1])[0] ?? [];
      if (!id || !count) return;
      const page = await api<PhotoPage>(`/api/events/${id}/photos?view=me&limit=3&order=newest`).catch(() => null);
      setAlert({ eventId: id, count, photos: page?.items ?? [] });
    }, 2500);
  });

  useEffect(() => {
    if (!alert) return;
    const t = window.setTimeout(() => setAlert(null), 20_000);
    return () => window.clearTimeout(t);
  }, [alert]);
  useEffect(() => setAlert((a) => (a && pathname === `/events/${a.eventId}` ? null : a)), [pathname]);

  if (!alert) return null;
  const name = (qc.getQueryData(["events"]) as EventSummary[] | undefined)?.find((e) => e.id === alert.eventId)?.name;
  return (
    <div className="alw" role="status">
      <Link to={`/events/${alert.eventId}?view=me`} className="row grow">
        <MiniPrints photos={alert.photos} w={98} h={72} />
        <span className="col grow" style={{ gap: 1 }}>
          <b style={{ fontSize: 16, lineHeight: 1.25 }}>You're in {plural(alert.count, "new photo")}</b>
          <span style={{ fontSize: 13.5 }}>{name ? `From ${name}. Tap to see them.` : "Tap to see them."}</span>
        </span>
      </Link>
      <IconButton label="Dismiss" icon="x" s={18} onClick={() => setAlert(null)} />
    </div>
  );
}

/** Follows you around while files are still leaving this computer; gone once they're all with the server. */
function UploadPill() {
  const all = useAllUploads();
  const { pathname } = useLocation();
  const { toast } = useFeedback();
  const sending = all.filter(isSending);
  const eventId = (sending.find((x) => x.stage === "uploading") ?? sending[0])?.eventId;
  const last = useRef<string | undefined>(undefined);

  // It finished while you were elsewhere: say so once.
  useEffect(() => {
    if (!eventId && last.current && pathname !== `/events/${last.current}/upload`) {
      const mine = all.filter((x) => x.eventId === last.current);
      const ok = mine.filter(isSafe).length;
      const bad = mine.length - ok;
      if (ok || bad) toast(bad ? `${plural(ok, "file")} added. ${bad} didn't go.` : `${plural(ok, "file")} added.`, bad ? "error" : "ok");
    }
    last.current = eventId;
  }, [eventId, all, pathname, toast]);

  if (!eventId || pathname === `/events/${eventId}/upload`) return null;
  const batch = all.filter((x) => x.eventId === eventId && x.stage !== "failed");
  const done = batch.filter(isSafe).length;
  const part = batch.reduce((s, x) => s + (isSafe(x) ? 1 : x.progress), 0) / batch.length;
  const now = batch.find((x) => x.stage === "uploading");
  return (
    <Link
      to={`/events/${eventId}/upload`}
      className="in1 upp row"
      style={{ background: "var(--ink)", color: "var(--bg)", borderRadius: 20, padding: "9px 16px 9px 9px", gap: 12, boxShadow: "0 12px 34px rgba(20,5,10,.32)" }}
    >
      <span className="pic flex items-center justify-center" style={{ width: 50, height: 50, borderRadius: 13, flex: "none", color: "var(--ink)" }}>
        {now?.previewUrl ? <img src={now.previewUrl} alt="" /> : <Ic n={now?.isVideo ? "video" : "prints"} />}
      </span>
      <span className="col grow" style={{ gap: 7 }}>
        <b className="num">
          Adding, {done} of {batch.length}
        </b>
        <span className="bar" style={{ background: "color-mix(in srgb, var(--bg) 28%, transparent)" }}>
          <i style={{ width: `${part * 100}%`, background: "var(--a)", transition: "width .2s", animation: "none" }} />
        </span>
      </span>
      <b style={{ fontSize: 13.5 }}>Open</b>
    </Link>
  );
}

/** "Add photos" from anywhere: which event are they for? The one that's on now comes first. */
function WhichEvent({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data: events, isLoading } = useEvents();
  const navigate = useNavigate();
  const go = (to: string) => {
    onClose();
    navigate(to);
  };
  const rank = { live: 0, over: 1, undated: 1, ahead: 2 };
  const list = [...(events ?? [])].sort((a, b) => rank[new When(a).phase] - rank[new When(b).phase]);
  return (
    <Drawer open={open} onClose={onClose} title="Which event are they from?">
      {isLoading && <Waiting heights={[72, 72, 72]} />}
      <div>
        {list.map((e) => {
          const live = new When(e).phase === "live";
          return (
            <button key={e.id} type="button" className="line" style={{ minHeight: 84 }} onClick={() => go(`/events/${e.id}/upload`)}>
              {e.photos.length ? (
                <MiniPrints photos={e.photos} w={84} h={64} />
              ) : (
                <span className="ib" style={{ width: 52, height: 52, margin: "0 16px", background: "var(--a)", color: "var(--at)" }}>
                  <Ic n={KIND_ICON[e.kind]} />
                </span>
              )}
              <span className="col grow" style={{ gap: 1 }}>
                <b className="h el" style={{ fontSize: 19 }}>
                  {e.name}
                </b>
                <span className="sub">{live ? "Happening now" : (shortDates(e.startsOn, e.endsOn) ?? plural(e.photoCount, "file"))}</span>
              </span>
              <Ic n="next" s={18} />
            </button>
          );
        })}
      </div>
      <Chip dashed icon="plus" onClick={() => go("/events/new")} style={{ alignSelf: "flex-start" }}>
        Start a new event
      </Chip>
    </Drawer>
  );
}
