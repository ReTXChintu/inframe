import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { addDays, chapterWords, dayMonth, inWords, KIND_LABEL, num, photosAndVideos, plural, PROVIDER_LABEL, shortDates, sinceWords, weekday, When } from "@/lib/format";
import { useAddedBy, useEvent } from "@/lib/queries";
import { useSocketEvent, useWatchEvent } from "@/lib/socket";
import type { Chapter, EventDetail, Photo, PhotoDetail, PhotoPage, Story } from "@/lib/types";
import { AddedByDrawer } from "@/components/event/AddedBy";
import { AlbumActions, NewAlbum } from "@/components/event/Albums";
import { errorMessage, useFeedback } from "@/components/feedback";
import type { IconName } from "@/components/icons";
import { KIND_SCENES, Scene } from "@/components/Painted";
import { Near, PhotoRows, RowsWaiting, useGallery, usePhotoFeed, type Gallery } from "@/components/Photos";
import { SelfieFlow } from "@/components/SelfieFlow";
import { ShareDrawer } from "@/components/ShareDrawer";
import { noStorageLine, StoragePendingNote, TrippinTag, TripPlanLink } from "@/components/Trippin";
import { Avatar, Avs, Button, cx, Empty, ErrorNote, Ic, LinkButton, Note, photoSrc, Pic, Print, Tag, useTitle, Waiting } from "@/components/ui";
import { Viewer } from "@/components/Viewer";

// ─── What's being shown ──────────────────────────────────────────────────
type View = { kind: "all" | "me" | "favorites" | "uploads" } | { kind: "person" | "folder"; id: string };

function parseView(raw: string | null): View {
  const [kind, id] = (raw ?? "").split(":");
  if ((kind === "person" || kind === "folder") && id) return { kind, id };
  if (kind === "me" || kind === "favorites" || kind === "uploads") return { kind };
  return { kind: "all" };
}
const keyOf = (v: View) => ("id" in v ? `${v.kind}:${v.id}` : v.kind);
const paramsOf = (v: View) => `view=${v.kind}${v.kind === "person" ? `&personId=${v.id}` : v.kind === "folder" ? `&folderId=${v.id}` : ""}`;

const allowed = (v: View, e: EventDetail) =>
  v.kind === "all" || v.kind === "folder" ? e.can.viewAll : v.kind === "me" || v.kind === "person" ? e.can.faceSearch : true;

/** How many photos a chapter shows before "Show all". */
const PEEK = 10;

export function EventPage() {
  const { id } = useParams();
  return <OneEvent key={id} id={id!} />;
}

function OneEvent({ id }: { id: string }) {
  const qc = useQueryClient();
  const query = useEvent(id);
  const event = query.data;
  useWatchEvent(id);
  useTitle(event?.name);

  // What was new when you arrived stays new for this visit, though the server is told you've looked.
  const [visit, setVisit] = useState<{ since: string | null; mine: number } | null>(null);
  const settled = query.isFetchedAfterMount;
  useEffect(() => {
    if (!event || !settled || visit) return;
    setVisit({ since: event.newSince?.since ?? null, mine: event.newSince?.mine ?? 0 });
    api(`/api/events/${id}/seen`, { method: "POST" })
      .then(() => qc.invalidateQueries({ queryKey: ["events"] }))
      .catch(() => {
        /* it only means the next visit calls the same ones new */
      });
  }, [event, settled, visit, id, qc]);

  // Live: a whole batch finishing is one refresh, not fifty.
  const timer = useRef<number | undefined>(undefined);
  const refreshSoon = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      qc.invalidateQueries({ queryKey: ["photos", id] });
      qc.invalidateQueries({ queryKey: ["event", id] });
    }, 1200);
  }, [qc, id]);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const refreshEvent = (p: { eventId: string }) => p.eventId === id && qc.invalidateQueries({ queryKey: ["event", id] });
  useSocketEvent<{ eventId: string; status?: string; faceStatus?: string }>("photo:status", (p) => {
    if (p.eventId === id && (p.status === "ready" || p.faceStatus === "done" || p.status === "failed" || p.faceStatus === "failed")) refreshSoon();
  });
  useSocketEvent<{ eventId: string }>("photos:deleted", (p) => p.eventId === id && refreshSoon());
  useSocketEvent<{ eventId: string }>("event:sync", (p) => p.eventId === id && refreshSoon());
  useSocketEvent<{ eventId: string }>("event:updated", refreshEvent);
  useSocketEvent<{ eventId: string }>("event:members", refreshEvent);

  if (query.isLoading) return <Waiting heights={[330, 60, 260]} />;
  if (!event) {
    return (
      <Empty icon="prints" title="This event isn't here" action={<LinkButton to="/">Back to your events</LinkButton>}>
        It may have been deleted, or you're not in it any more.
      </Empty>
    );
  }
  const bare = event.can.viewAll && event.counts.all === 0 && !event.counts.processing && event.storage.syncState !== "syncing";
  return bare ? <NothingYet event={event} /> : <EventStory event={event} visit={visit} />;
}

// ─── The story ───────────────────────────────────────────────────────────
function EventStory({ event: e, visit }: { event: EventDetail; visit: { since: string | null; mine: number } | null }) {
  const { me } = useAuth();
  const when = useMemo(() => new When(e), [e.startsOn, e.endsOn]); // eslint-disable-line react-hooks/exhaustive-deps
  const [params, setParams] = useSearchParams();
  const [sharing, setSharing] = useState(params.get("share") === "1");
  const [rolls, setRolls] = useState(false);
  const [selfie, setSelfie] = useState(false);

  const asked = parseView(params.get("view"));
  const view: View = allowed(asked, e) && !(asked.kind === "folder" && !e.folders.some((f) => f.id === asked.id)) ? asked : e.can.viewAll ? { kind: "all" } : e.can.faceSearch ? { kind: "me" } : { kind: "uploads" };
  const vk = keyOf(view);

  // While it's on, the newest first. Once it's over, from the beginning.
  const [picked, setOrder] = useState<"newest" | "oldest" | null>(null);
  const order = picked ?? (when.phase === "over" ? "oldest" : "newest");

  const since = visit?.since ?? null;
  const wide = view.kind === "favorites" || view.kind === "folder";
  const group = view.kind === "all" ? "auto" : view.kind === "folder" ? "album" : "day";
  const story = useQuery({
    queryKey: ["photos", e.id, "story", vk, order, since],
    enabled: visit !== null,
    placeholderData: keepPreviousData,
    queryFn: () =>
      api<Story>(`/api/events/${e.id}/story?${paramsOf(view)}&order=${order}&group=${group}&preview=${wide ? 24 : PEEK}${since ? `&since=${encodeURIComponent(since)}` : ""}`),
  });
  const chapters = story.data?.chapters ?? [];

  // Chapters opened with "Show all", and the photos they've loaded so far.
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  const [loaded, setLoaded] = useState<Record<string, Photo[]>>({});
  const slot = (c: Chapter) => `${vk}|${order}|${c.key}`;
  const isOpen = (c: Chapter) => opened[slot(c)] ?? wide;
  const shown = (c: Chapter) => (isOpen(c) ? (loaded[slot(c)] ?? c.items) : c.items);
  const report = useCallback((k: string, photos: Photo[]) => setLoaded((m) => (m[k] === photos ? m : { ...m, [k]: photos })), []);

  const flat = chapters.flatMap(shown);
  const total = chapters.reduce((n, c) => n + c.photos + c.videos, 0);
  const g = useGallery(flat, { isHost: () => e.isHost, total });

  const setView = (v: View) => {
    g.stopPicking();
    setParams(
      (p) => {
        if (v.kind === "all") p.delete("view");
        else p.set("view", keyOf(v));
        p.delete("share");
        p.delete("photo");
        return p;
      },
      { replace: true },
    );
    // Stay with the filters if they'd reached the top; otherwise leave the page where it is.
    const bar = document.getElementById("filters");
    if (bar && bar.getBoundingClientRect().top <= bar.offsetHeight + 8) document.getElementById("story")?.scrollIntoView();
  };

  const rail = useRail(chapters.map((c) => c.key));
  // Arrived for one day ("Open the day", a bar on the home page): go straight to it, once.
  const day = (useLocation().state as { day?: string } | null)?.day;
  const went = useRef(false);
  useEffect(() => {
    if (!day || went.current || !chapters.length) return;
    went.current = true;
    const i = chapters.findIndex((c) => c.key === day || (c.from !== null && c.to !== null && c.from <= day && day <= c.to));
    if (i > 0) window.setTimeout(() => rail.jump(i, false), 60);
  });
  const isNew = (p: Photo) => since !== null && p.addedAt > since && p.uploaderId !== me?.user.id;
  const filters = filtersOf(e);
  const canInvite = e.isHost || Boolean(e.joinCode);
  const openPeople = e.can.viewAll ? () => setRolls(true) : undefined;
  const upload = `/events/${e.id}/upload${view.kind === "folder" ? `?album=${view.id}` : ""}`;

  return (
    <>
      <EventTop event={e} when={when} mineNew={visit?.mine ?? 0} upload={upload} onInvite={canInvite ? () => setSharing(true) : undefined} onPeople={openPeople} onSelfie={() => setSelfie(true)} onMe={() => setView({ kind: "me" })} viewingMe={view.kind === "me"} />
      <div className="col" style={{ gap: 10, marginTop: 16 }}>
        <StoragePendingNote event={e} />
        <Status event={e} />
      </div>

      <div className="evb" id="filters">
        {rail.past && (
          <button type="button" className="row wid fd" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })} style={{ minHeight: 44, flex: "none", maxWidth: 250 }} aria-label={`${e.name}, back to the top`}>
            <Pic src={e.coverUrl} style={{ width: 44, height: 44, borderRadius: 12, flex: "none" }} />
            <b className="h el" style={{ fontSize: 18 }}>
              {e.name}
            </b>
          </button>
        )}
        <div className="fl" role="group" aria-label="Show">
          {filters.map((f) => {
            const on = keyOf(f.view) === vk;
            return (
              <button key={keyOf(f.view)} type="button" className={cx("chip", on && "on")} aria-pressed={on} onClick={() => setView(f.view)}>
                {f.icon && <Ic n={f.icon} s={18} />}
                {f.label}
                {f.count !== null && (
                  <span className="num" style={{ fontWeight: 700 }}>
                    {num(f.count)}
                  </span>
                )}
              </button>
            );
          })}
          {e.isHost && <NewAlbum eventId={e.id} onMade={(f) => setView({ kind: "folder", id: f.id })} />}
        </div>
        {chapters.length > 1 && (
          <div className="fl nar" role="group" aria-label="Go to">
            {chapters.map((c, i) => (
              <button key={c.key} type="button" className="lk" style={{ flex: "none", padding: "0 6px", color: i === rail.at ? "var(--pk)" : "var(--sub)" }} onClick={() => rail.jump(i)}>
                {chapterWords(c, when).title}
              </button>
            ))}
          </div>
        )}
        <button type="button" className="row" style={{ gap: 6, minHeight: 44, fontWeight: 600, color: "var(--sub)", flex: "none" }} onClick={() => setOrder(order === "newest" ? "oldest" : "newest")} title="Turn the order around">
          <Ic n="sort" s={18} />
          {order === "newest" ? "Newest first" : "Oldest first"}
        </button>
        <span className="grow nar" />
        {(flat.length > 0 || g.picking) && (
          <button type="button" className="lk" style={{ flex: "none", padding: "0 4px" }} onClick={g.picking ? g.stopPicking : g.startPicking}>
            {g.picking ? "Stop choosing" : "Choose photos"}
          </button>
        )}
      </div>

      <div className={cx("evg", chapters.length < 2 && !e.can.viewAll && "solo")} id="story" style={{ scrollMarginTop: "calc(var(--top) + 64px)" }}>
        <Rail event={e} when={when} chapters={chapters} rail={rail} onPeople={openPeople} byAlbum={story.data?.group === "album"} future={view.kind === "all"} />
        <div style={{ minWidth: 0 }}>
          <Only view={view} event={e} onDeleted={() => setView({ kind: "all" })} />
          {story.error && !story.data ? (
            <ErrorNote
              action={
                <Button kind="soft" size="sm" onClick={() => story.refetch()}>
                  Try again
                </Button>
              }
            >
              {errorMessage(story.error)}
            </ErrorNote>
          ) : !story.data ? (
            <RowsWaiting rows={3} />
          ) : chapters.length === 0 ? (
            <Nobody view={view} event={e} upload={upload} onSelfie={() => setSelfie(true)} />
          ) : (
            <>
              {chapters.map((c) => (
                <ChapterPart
                  key={c.key}
                  c={c}
                  event={e}
                  view={view}
                  when={when}
                  since={since}
                  photos={shown(c)}
                  open={isOpen(c)}
                  onOpen={(o) => setOpened((m) => ({ ...m, [slot(c)]: o }))}
                  g={g}
                  isNew={isNew}
                  loader={isOpen(c) && c.nextCursor ? <Loader eventId={e.id} view={view} order={order} c={c} slot={slot(c)} report={report} /> : null}
                />
              ))}
              {view.kind === "all" && <p className="sub" style={{ fontSize: 15 }}>{tailLine(e, when)}</p>}
            </>
          )}
        </div>
      </div>

      {g.layer}
      <LinkedPhoto id={params.get("photo")} onClose={() => setParams((p) => (p.delete("photo"), p), { replace: true })} />
      <ShareDrawer event={e} open={sharing} onClose={() => setSharing(false)} />
      <AddedByDrawer
        event={e}
        open={rolls}
        onClose={() => setRolls(false)}
        onInvite={
          canInvite
            ? () => {
                setRolls(false);
                setSharing(true);
              }
            : undefined
        }
      />
      <SelfieFlow open={selfie} person={e.people.find((p) => p.kind === "self") ?? null} eventId={e.id} onClose={() => setSelfie(false)} onSee={() => setView({ kind: "me" })} />
    </>
  );
}

const tailLine = (e: EventDetail, when: When) => {
  if (when.end && when.phase !== "over") return `Your recap arrives when the ${e.kind === "other" ? "event" : e.kind} ends on ${dayMonth(when.end)}.`;
  return "That's all of it.";
};

function filtersOf(e: EventDetail): { view: View; label: string; count: number | null; icon?: IconName }[] {
  const self = e.people.find((p) => p.kind === "self");
  return [
    ...(e.can.viewAll ? [{ view: { kind: "all" } as View, label: "Everyone", count: e.counts.all }] : []),
    ...(e.can.faceSearch && self?.hasSelfie ? [{ view: { kind: "me" } as View, label: "You", count: e.counts.me, icon: "me" as const }] : []),
    ...(e.can.faceSearch ? e.people.filter((p) => p.kind === "family" && p.hasSelfie).map((p) => ({ view: { kind: "person", id: p.id } as View, label: p.name, count: p.eventCount ?? 0 })) : []),
    { view: { kind: "favorites" }, label: "Favourites", count: e.counts.favorites, icon: "heart" },
    ...(e.can.upload || e.counts.uploads ? [{ view: { kind: "uploads" } as View, label: "Added by you", count: e.counts.uploads }] : []),
    ...(e.can.viewAll ? e.folders.map((f) => ({ view: { kind: "folder", id: f.id } as View, label: f.name, count: f.count, icon: "folder" as const })) : []),
  ];
}

/** The name and who's here, the cover, and whether you're in it. */
function EventTop({
  event: e,
  when,
  mineNew,
  upload,
  onInvite,
  onPeople,
  onSelfie,
  onMe,
  viewingMe,
}: {
  event: EventDetail;
  when: When;
  mineNew: number;
  upload: string;
  onInvite?: () => void;
  onPeople?: () => void;
  onSelfie: () => void;
  onMe: () => void;
  viewingMe: boolean;
}) {
  const { me } = useAuth();
  const navigate = useNavigate();
  const self = e.people.find((p) => p.kind === "self");
  const findMe = e.can.faceSearch && Boolean(self) && !self!.hasSelfie;
  const inIt = e.can.faceSearch && Boolean(self?.hasSelfie) && e.counts.me > 0;
  const looking = e.can.faceSearch && e.can.viewAll && Boolean(self?.hasSelfie) && e.counts.me === 0;
  const mine = useQuery({
    queryKey: ["photos", e.id, "me-three"],
    enabled: inIt,
    queryFn: () => api<PhotoPage>(`/api/events/${e.id}/photos?view=me&limit=3&order=newest`).then((r) => r.items),
  }).data;
  const members = e.counts.members;
  const people = (
    <>
      <Avs faces={e.faces} selfie={me?.self?.selfieUrl} size={38} />
      <span style={{ fontWeight: 600 }}>
        {plural(members, "person", "people")}
        {onPeople ? ", and who added what" : ""}
      </span>
    </>
  );
  const side = findMe || inIt || looking || e.recapReady;
  return (
    <div className={cx("evh in1", !side && "duo")} id="event-top">
      <div className="col" style={{ justifyContent: "space-between", gap: 16, padding: "4px 0" }}>
        <div className="col" style={{ gap: 9 }}>
          <div className="row" style={{ minHeight: 44, gap: 6, marginLeft: -10 }}>
            <Link to="/" className="ib" aria-label="Back to all events" title="All events">
              <Ic n="back" />
            </Link>
            {when.phase === "live" ? (
              <span className="row" style={{ fontWeight: 700 }}>
                <span className="dot live" style={{ color: "var(--pk)" }} />
                Happening now{when.days > 1 ? `, day ${when.nth()} of ${when.days}` : ""}
              </span>
            ) : when.phase === "ahead" ? (
              <b>{when.daysToGo === 1 ? "Tomorrow" : `${num(when.daysToGo)} days to go`}</b>
            ) : (
              <b className="sub">All events</b>
            )}
          </div>
          <h1 className="bigt" style={{ fontSize: "clamp(38px, 4.6vw, 68px)" }}>
            {e.name}
          </h1>
          <div className="row wrap" style={{ fontSize: 16, color: "var(--sub)", gap: "6px 12px" }}>
            <span className="num">{[shortDates(e.startsOn, e.endsOn), e.kind !== "other" && KIND_LABEL[e.kind]].filter(Boolean).join(", ") || "No dates yet"}</span>
            <TrippinTag link={e.external} />
          </div>
        </div>
        <div className="col" style={{ gap: 12 }}>
          {onPeople ? (
            <button type="button" className="row" style={{ minHeight: 44, alignSelf: "flex-start" }} onClick={onPeople}>
              {people}
            </button>
          ) : (
            <Link to={`/events/${e.id}/settings`} className="row" style={{ minHeight: 44, alignSelf: "flex-start" }}>
              {people}
            </Link>
          )}
          <div className="row wrap" style={{ gap: 8 }}>
            {e.can.upload && (
              <LinkButton to={upload} icon="plus">
                Add photos
              </LinkButton>
            )}
            {onInvite && (
              <Button kind="soft" icon="invite" onClick={onInvite}>
                Invite
              </Button>
            )}
            <TripPlanLink link={e.external} />
            <Link to={`/events/${e.id}/settings`} className="ib soft" style={{ width: 48, height: 48 }} aria-label={e.isHost ? "Event settings" : "Event details"} title={e.isHost ? "Event settings" : "Event details"}>
              <Ic n="gear" />
            </Link>
          </div>
        </div>
      </div>

      <span className="pic" style={{ borderRadius: 30, minHeight: 270 }}>
        {e.coverLargeUrl || e.coverUrl ? (
          <img src={(e.coverLargeUrl ?? e.coverUrl)!} alt={`The cover of ${e.name}`} className="absolute inset-0" style={{ objectPosition: "50% 35%" }} />
        ) : (
          <span className="absolute inset-0">
            <Scene n={KIND_SCENES[e.kind][0]!} />
          </span>
        )}
      </span>

      {side && (
        <div className="col" style={{ gap: 12 }}>
          {findMe && (
            <button type="button" onClick={onSelfie} className="col grow" style={{ background: "var(--a)", color: "var(--at)", borderRadius: 30, padding: 24, justifyContent: "space-between", minHeight: 210 }}>
              <span className="breathe" style={{ alignSelf: "flex-start" }}>
                <Ic n="me" s={92} w={1.3} />
              </span>
              <span className="col" style={{ gap: 4 }}>
                <span className="h" style={{ fontSize: 28 }}>
                  Find the photos you're in
                </span>
                <span>{e.counts.all && e.counts.all > 1 ? `One selfie, and we check all ${num(e.counts.all)} photos.` : "One selfie, and we check every photo here."}</span>
              </span>
            </button>
          )}
          {inIt && (
            <button
              type="button"
              onClick={onMe}
              aria-pressed={viewingMe}
              className="relative overflow-hidden grow"
              style={{ background: "var(--a)", color: "var(--at)", borderRadius: 30, minHeight: 210, display: "flex", flexDirection: "column", justifyContent: "flex-end", padding: "0 22px 18px" }}
            >
              <span className="absolute mep">
                {(mine ?? []).slice(0, 3).map((p, i) => (
                  <Print key={p.id} src={photoSrc(p)} i={i} at={[{ x: 2, y: 16, w: 37, r: -8 }, { x: 31, y: 5, w: 37, r: 2 }, { x: 60, y: 18, w: 37, r: 9 }][i]!} />
                ))}
              </span>
              <span className="h num relative" style={{ fontSize: 32 }}>
                You're in {num(e.counts.me)}
              </span>
              <span className="relative num">{mineNew > 0 ? `${num(mineNew)} of them ${mineNew === 1 ? "is" : "are"} new` : viewingMe ? "You're looking at just those" : "See just those"}</span>
            </button>
          )}
          {e.recapReady && (
            <button type="button" className="row sb" onClick={() => navigate(`/events/${e.id}/recap`)} style={{ background: "var(--hero)", color: "var(--ht)", borderRadius: 24, padding: "12px 12px 12px 20px", minHeight: 68 }}>
              <span className="col" style={{ gap: 0 }}>
                <span className="h" style={{ fontSize: 20 }}>
                  The recap is ready
                </span>
                <span style={{ fontSize: 13, color: "var(--hs)" }}>{when.days > 1 ? `${inWords(when.days)} days in a few cards` : "The whole day in a few cards"}</span>
              </span>
              <span className="ib" style={{ background: "var(--ht)", color: "var(--hero)" }}>
                <Ic n="play" s={20} style={{ fill: "currentColor" }} />
              </span>
            </button>
          )}
          {looking && (
            <div className="note" style={{ padding: 18, borderRadius: 24 }}>
              <span className="live dot block" style={{ color: "var(--pk)", marginBottom: 12 }} />
              <b>We haven't found you here yet.</b> We check every photo again when new ones arrive.
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Anything that needs a host's eye, or is still going on. */
function Status({ event: e }: { event: EventDetail }) {
  const s = e.storage;
  const qc = useQueryClient();
  const { toast } = useFeedback();
  const retry = useMutation({
    mutationFn: () => api<{ queued: number }>(`/api/events/${e.id}/reprocess`, { body: { scope: "failed" } }),
    onSuccess: ({ queued }) => {
      toast(`Trying ${plural(queued, "file")} again.`);
      qc.invalidateQueries({ queryKey: ["event", e.id] });
    },
    onError: (err) => toast(errorMessage(err), "error"),
  });
  const notes: ReactNode[] = [];
  const kept = s.provider ? PROVIDER_LABEL[s.provider] : "The storage account";
  if (!s.pending && !s.connected && (e.isHost || e.can.upload)) {
    notes.push(
      <Note key="off" icon="cloud" title="New photos are paused." action={e.isOwner && <Link className="lk" to={`/events/${e.id}/settings#storage`}>Connect it again</Link>}>
        {e.isOwner ? `${kept} is disconnected.` : `${e.owner.name}'s storage is disconnected.`}
      </Note>,
    );
  } else if (e.isHost && s.status === "error") {
    notes.push(
      <Note key="err" icon="cloud" title="New photos are paused." action={e.isOwner && <Link className="lk" to="/settings#storage">Connect it again</Link>}>
        {s.error ?? `${kept} needs connecting again.`}
      </Note>,
    );
  } else if (e.isHost && s.syncState === "error") {
    notes.push(
      <Note key="sync" icon="alert" title="We couldn't look in the storage folder.">
        {s.syncError}
      </Note>,
    );
  }
  if (e.isHost && s.syncState === "syncing") {
    notes.push(
      <div key="look" role="status" className="note row">
        <span className="spin" style={{ width: 20, height: 20, color: "var(--pk)" }} />
        Looking in {s.folderName ?? "the folder"} for new photos.
      </div>,
    );
  }
  if ((e.counts.processing ?? 0) > 0) {
    notes.push(
      <div key="faces" role="status" className="note row num">
        <span className="live dot" style={{ color: "var(--pk)", margin: "0 6px" }} />
        Looking for faces in {plural(e.counts.processing!, "new photo")}.
      </div>,
    );
  }
  if ((e.counts.failed ?? 0) > 0) {
    notes.push(
      <Note
        key="failed"
        icon="alert"
        action={
          <Button kind="soft" size="sm" icon="again" loading={retry.isPending} onClick={() => retry.mutate()} style={{ background: "var(--card)" }}>
            Try again
          </Button>
        }
      >
        {plural(e.counts.failed!, "file")} didn't go through.
      </Note>,
    );
  }
  return notes.length ? <>{notes}</> : null;
}

// ─── Chapters ────────────────────────────────────────────────────────────
function ChapterPart({
  c,
  event: e,
  view,
  when,
  since,
  photos,
  open,
  onOpen,
  g,
  isNew,
  loader,
}: {
  c: Chapter;
  event: EventDetail;
  view: View;
  when: When;
  since: string | null;
  photos: Photo[];
  open: boolean;
  onOpen: (o: boolean) => void;
  g: Gallery;
  isNew: (p: Photo) => boolean;
  loader: ReactNode;
}) {
  const { me } = useAuth();
  const w = chapterWords(c, when);
  const n = c.photos + c.videos;
  const count =
    view.kind === "me"
      ? `${num(n)} of you`
      : view.kind === "person"
        ? `${num(n)} of ${e.people.find((p) => p.id === view.id)?.name ?? "them"}`
        : view.kind === "uploads"
          ? `${num(n)} from you`
          : view.kind === "favorites"
            ? `${num(n)} you love`
            : photosAndVideos(c.photos, c.videos);
  const everyone = view.kind === "all";
  const top = c.addedBy[0];
  const canOpen = view.kind !== "favorites" && view.kind !== "folder" && n > PEEK;
  return (
    <section data-ch={c.key} aria-label={w.title} style={{ paddingBottom: 34, scrollMarginTop: "calc(var(--top) + 70px)" }}>
      <div className="row sb wrap" style={{ padding: "6px 0 14px", alignItems: "flex-end", gap: "10px 20px" }}>
        <div className="col" style={{ gap: 5 }}>
          <div className="row wrap" style={{ gap: "6px 14px" }}>
            <h2 className="h1">{w.title}</h2>
            {everyone && c.fresh > 0 && (
              <Tag style={{ fontSize: 13, padding: "6px 13px" }}>
                {num(c.fresh)} new{since ? ` ${sinceWords(new Date(since))}` : ""}
              </Tag>
            )}
          </div>
          <span className="sub num" style={{ fontSize: 15 }}>
            {[w.date, count].filter(Boolean).join(" · ")}
          </span>
        </div>
        <div className="row" style={{ gap: 12 }}>
          {everyone && top && (
            <>
              <Avs faces={c.addedBy} selfie={me?.self?.selfieUrl} size={32} />
              <span className="sub num" style={{ fontWeight: 600 }}>
                {top.isYou ? "You" : top.name} added {num(top.count)}
              </span>
            </>
          )}
          {canOpen && (
            <Button kind="soft" size="sm" aria-expanded={open} onClick={() => onOpen(!open)}>
              {open ? "Show fewer" : `Show all ${num(n)}`}
            </Button>
          )}
        </div>
      </div>
      <PhotoRows photos={photos} g={g} isNew={isNew} label={`${w.title}, photos`} />
      {loader}
    </section>
  );
}

/** Loads the rest of an opened chapter as you scroll through it. */
function Loader({ eventId, view, order, c, slot, report }: { eventId: string; view: View; order: string; c: Chapter; slot: string; report: (k: string, photos: Photo[]) => void }) {
  const part = c.kind === "album" ? `view=folder&folderId=${c.folderId}` : `${paramsOf(view)}&${c.kind === "unfiled" ? "unfiled=1" : `day=${c.kind === "later" ? "later" : c.key}`}`;
  const feed = usePhotoFeed([eventId, "chapter", slot], `/api/events/${eventId}/photos?${part}&order=${order}&limit=100`);
  useEffect(() => {
    if (feed.data) report(slot, feed.photos);
  }, [feed.data, feed.photos, slot, report]);
  return (
    <>
      {feed.error && <ErrorNote>{errorMessage(feed.error)}</ErrorNote>}
      {(feed.isLoading || feed.isFetchingNextPage) && <RowsWaiting rows={1} height={180} />}
      {feed.hasNextPage && <Near busy={feed.isFetchingNextPage} onNear={() => feed.fetchNextPage()} />}
    </>
  );
}

// ─── Where you are ───────────────────────────────────────────────────────
interface RailState {
  at: number;
  /** The cover has gone off the top. */
  past: boolean;
  jump: (i: number, smooth?: boolean) => void;
}

function useRail(keys: string[]): RailState {
  const [at, setAt] = useState(0);
  const [past, setPast] = useState(false);
  const jumped = useRef(0);
  const sections = () => [...document.querySelectorAll<HTMLElement>("[data-ch]")];
  const id = keys.join("|");
  useEffect(() => {
    let frame = 0;
    const look = () => {
      frame = 0;
      const top = document.getElementById("event-top");
      setPast(Boolean(top) && top!.getBoundingClientRect().bottom < 60);
      if (Date.now() - jumped.current < 750) return;
      const all = sections();
      let i = 0;
      all.forEach((s, j) => s.getBoundingClientRect().top < 340 && (i = j));
      if (window.scrollY > 0 && window.scrollY + window.innerHeight > document.documentElement.scrollHeight - 8) i = Math.max(0, all.length - 1);
      setAt(i);
    };
    const on = () => (frame ||= requestAnimationFrame(look));
    look();
    window.addEventListener("scroll", on, { passive: true });
    return () => {
      window.removeEventListener("scroll", on);
      cancelAnimationFrame(frame);
    };
  }, [id]);
  const jump = (i: number, smooth = true) => {
    jumped.current = Date.now();
    setAt(i);
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    sections()[i]?.scrollIntoView({ behavior: smooth && !still ? "smooth" : "auto" });
  };
  return { at: Math.min(at, Math.max(0, keys.length - 1)), past, jump };
}

const STEP = 68;

function Rail({ event: e, when, chapters, rail, onPeople, byAlbum, future }: { event: EventDetail; when: When; chapters: Chapter[]; rail: RailState; onPeople?: () => void; byAlbum: boolean; future: boolean }) {
  const { me } = useAuth();
  const added = useAddedBy(e.id, e.can.viewAll).data;
  const drag = useRef<{ y: number; moved: boolean } | null>(null);
  const top = added?.addedBy.filter((a) => a.count > 0).slice(0, 6) ?? [];
  const most = Math.max(1, ...top.map((a) => a.count));
  // Days of a live event nobody has photographed yet.
  const ahead = future && !byAlbum && when.phase === "live" && when.end ? Array.from({ length: Math.min(3, Math.max(0, when.days - when.nth()!)) }, (_, i) => addDays(when.day, i + 1)) : [];
  return (
    <aside className="rail" aria-label={byAlbum ? "Albums" : "Days"}>
      {chapters.length > 1 && (
        <div className="col" style={{ gap: 6 }}>
          <b className="sub" style={{ paddingLeft: 8 }}>
            {byAlbum ? "Albums" : "Days"}
          </b>
          <div
            className="rl"
            onPointerDown={(ev) => (drag.current = { y: ev.clientY, moved: false })}
            onPointerMove={(ev) => {
              const d = drag.current;
              if (!d || !ev.buttons) return;
              if (!d.moved && Math.abs(ev.clientY - d.y) < 9) return;
              d.moved = true;
              const i = Math.floor((ev.clientY - ev.currentTarget.getBoundingClientRect().top) / STEP);
              const k = Math.max(0, Math.min(chapters.length - 1, i));
              if (k !== rail.at) rail.jump(k, false);
            }}
          >
            <span className="rlh" style={{ transform: `translateY(${rail.at * STEP}px)` }} />
            {chapters.map((c, i) => {
              const w = chapterWords(c, when);
              const on = i === rail.at;
              return (
                <button
                  key={c.key}
                  type="button"
                  className="rli"
                  aria-current={on ? "true" : undefined}
                  style={{ color: on ? "var(--pt)" : "var(--ink)" }}
                  onClick={() => {
                    if (!drag.current?.moved) rail.jump(i);
                    drag.current = null;
                  }}
                >
                  <Pic src={c.items[0] ? photoSrc(c.items[0], "thumb") : null} />
                  <span className="col" style={{ gap: 0 }}>
                    <b className="el">{w.title}</b>
                    <span className="num el" style={{ fontSize: 13, fontWeight: 600, color: on ? "var(--pt)" : "var(--sub)" }}>
                      {num(c.photos + c.videos)}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
          {ahead.map((d) => (
            <span key={+d} className="rli" style={{ height: 58 }}>
              <span className="h num flex flex-none items-center justify-center" style={{ width: 46, height: 46, borderRadius: 12, border: "2px dashed var(--line)", color: "var(--sub)", fontSize: 17 }}>
                {d.getUTCDate()}
              </span>
              <span className="sub">{weekday(d)}, still to come</span>
            </span>
          ))}
        </div>
      )}
      {top.length > 0 && (
        <div className="col" style={{ gap: 4, padding: "0 8px" }}>
          <b className="sub">Who added what</b>
          {top.map((a) => (
            <button key={a.userId} type="button" className="row" style={{ minHeight: 44, width: "100%" }} onClick={onPeople}>
              <Avatar name={a.name} src={a.isYou ? me?.self?.selfieUrl : null} size={32} />
              <span className="col grow" style={{ gap: 5 }}>
                <span className="row sb" style={{ fontSize: 13.5 }}>
                  <b className="el">{a.isYou ? "You" : a.name}</b>
                  <span className="num" style={{ fontWeight: 700 }}>
                    {num(a.count)}
                  </span>
                </span>
                <span className="bar">
                  <i style={{ width: `${(a.count / most) * 100}%` }} />
                </span>
              </span>
            </button>
          ))}
        </div>
      )}
    </aside>
  );
}

// ─── Filters with something to say ───────────────────────────────────────
function Only({ view, event: e, onDeleted }: { view: View; event: EventDetail; onDeleted: () => void }) {
  const folder = view.kind === "folder" ? e.folders.find((f) => f.id === view.id) : undefined;
  if (folder && e.isHost) {
    return (
      <div className="row wrap" style={{ paddingBottom: 4 }}>
        <AlbumActions folder={folder} eventId={e.id} onDeleted={onDeleted} />
      </div>
    );
  }
  const words =
    view.kind === "me"
      ? "Just the ones you are in."
      : view.kind === "person"
        ? `Just the ones ${e.people.find((p) => p.id === view.id)?.name ?? "they"} is in.`
        : view.kind === "uploads"
          ? "Just the ones you added."
          : view.kind === "favorites"
            ? "Your favourites. Nobody else sees this list."
            : null;
  return words ? (
    <p className="sub" style={{ fontSize: 15, padding: "4px 0 6px" }}>
      {words}
    </p>
  ) : null;
}

function Nobody({ view, event: e, upload, onSelfie }: { view: View; event: EventDetail; upload: string; onSelfie: () => void }) {
  const self = e.people.find((p) => p.kind === "self");
  const add = e.can.upload && (
    <LinkButton to={upload} icon="plus">
      Add photos
    </LinkButton>
  );
  const [icon, title, words, action]: [IconName, string, string, ReactNode] =
    view.kind === "me"
      ? self?.hasSelfie
        ? ["me", "No photos of you here", "When someone adds one you're in, it shows up here. If we keep missing you, try a clearer selfie.", <Button key="s" kind="soft" icon="cam" onClick={onSelfie}>Take a new selfie</Button>]
        : ["me", "Find the photos you're in", "One selfie, and we check every photo here.", <Button key="s" icon="cam" onClick={onSelfie}>Take a selfie</Button>]
      : view.kind === "person"
        ? ["me", `No photos of ${e.people.find((p) => p.id === view.id)?.name ?? "them"} here`, "We check every new photo as it arrives.", null]
        : view.kind === "favorites"
          ? ["heart", "No favourites yet", "Press the heart on a photo to keep it here. Only you can see them.", null]
          : view.kind === "uploads"
            ? ["prints", "You haven't added any", "Yours are the ones nobody else has.", add]
            : view.kind === "folder"
              ? ["folder", "Nothing in this album yet", "Pick this album when you add photos.", add]
              : ["prints", "No photos yet", e.storage.pending ? noStorageLine(e.isOwner, e.owner.name) : e.storage.syncState === "syncing" ? "We're bringing in the photos from the storage folder." : "They show up here as they arrive.", add];
  return (
    <div className="col in1" style={{ alignItems: "flex-start", padding: "44px 0", gap: 10 }}>
      <Ic n={icon} s={60} w={1.5} style={{ color: "var(--pk)" }} />
      <h2 className="h1">{title}</h2>
      <p className="sub" style={{ fontSize: 15, maxWidth: "60ch" }}>
        {words}
      </p>
      {action && <div style={{ marginTop: 8 }}>{action}</div>}
    </div>
  );
}

/** A link someone sent to one photo. */
function LinkedPhoto({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { toast } = useFeedback();
  const photo = useQuery({ queryKey: ["photo", id], enabled: Boolean(id), retry: false, queryFn: () => api<{ photo: PhotoDetail }>(`/api/photos/${id}`).then((r) => r.photo) });
  const gone = Boolean(id) && photo.isError;
  useEffect(() => {
    if (!gone) return;
    toast("That photo isn't here any more.", "info");
    onClose();
  }, [gone]); // eslint-disable-line react-hooks/exhaustive-deps
  return <Viewer open={Boolean(id && photo.data)} photos={photo.data ? [photo.data] : []} index={0} from={null} onIndex={() => {}} onClose={onClose} />;
}

// ─── Before the first photo ──────────────────────────────────────────────
function NothingYet({ event: e }: { event: EventDetail }) {
  const [params] = useSearchParams();
  const [sharing, setSharing] = useState(params.get("share") === "1");
  const navigate = useNavigate();
  const s = e.storage;
  const canInvite = e.isHost || Boolean(e.joinCode);
  const kept = !s.pending && s.connected;
  const steps: { done: boolean; title: string; sub: string; go?: () => void }[] = [
    {
      done: kept,
      title: kept ? `Photos go to ${s.provider ? PROVIDER_LABEL[s.provider] : "storage"}` : e.isOwner ? "Pick where photos are kept" : `${e.owner.name} picks where photos are kept`,
      sub: kept ? (e.isOwner ? `In the folder ${s.folderName ?? "you picked"}, at full size.` : `${e.owner.name}'s folder keeps the full-size files.`) : e.isOwner ? "Your Google Drive or MEGA keeps the full-size files." : "After that, anyone can add.",
      go: e.isOwner ? () => navigate(`/events/${e.id}/settings?connect=1#storage`) : undefined,
    },
    {
      done: e.counts.members > 1,
      title: e.counts.members > 1 ? `${plural(e.counts.members, "person", "people")} here` : "Invite people",
      sub: e.counts.members > 1 ? "Send the link to anyone who's missing." : "A link, a code or an email. They see photos as they land.",
      go: canInvite ? () => setSharing(true) : undefined,
    },
    {
      done: false,
      title: "Add the first photo",
      sub: e.can.upload ? "From this computer, or straight from a phone." : "It shows up here as soon as someone adds one.",
      go: e.can.upload ? () => navigate(`/events/${e.id}/upload`) : undefined,
    },
  ];
  return (
    <div className="col in1" style={{ gap: 26 }}>
      <section className="hero heroin" style={{ minHeight: "min(46vh, 500px)" }}>
        <div className="col" style={{ justifyContent: "center", gap: 10, padding: "24px 0" }}>
          <Link to="/" className="row" style={{ gap: 6, minHeight: 44, fontWeight: 700, marginLeft: -6, alignSelf: "flex-start" }}>
            <Ic n="back" s={20} />
            All events
          </Link>
          <h1 className="bigt" style={{ fontSize: "clamp(40px, 5vw, 74px)" }}>
            {e.name}
          </h1>
          <p className="num" style={{ fontSize: 17, color: "var(--hs)" }}>
            {shortDates(e.startsOn, e.endsOn) ?? "No dates yet"}
          </p>
          <div className="row wrap" style={{ marginTop: 10 }}>
            {canInvite && (
              <Button kind="hero" icon="invite" onClick={() => setSharing(true)}>
                Invite people
              </Button>
            )}
            <TripPlanLink link={e.external} className="btnk" />
            <LinkButton kind="heroSoft" icon="gear" to={`/events/${e.id}/settings`}>
              {e.isHost ? "Event settings" : "Event details"}
            </LinkButton>
          </div>
        </div>
        <div className="herot">
          <Print src={null} i={0} at={{ x: 8, y: 12, w: 31, r: -9 }} />
          <Print src={null} i={1} at={{ x: 63, y: 9, w: 31, r: 8 }} />
          <Print src={null} i={2} at={{ x: 33, y: 5, w: 34, r: -2 }} blank="The first photo goes here" />
        </div>
      </section>
      <Status event={e} />
      <h2 className="h1">{steps.filter((x) => x.done).length === 2 ? "One thing left" : "Three things and it is ready"}</h2>
      <div className="steps3">
        {steps.map((q, i) => {
          const inner = (
            <>
              <span className="h num flex items-center justify-center" style={{ width: 52, height: 52, borderRadius: "50%", fontSize: 22, background: q.done ? "var(--a)" : "var(--p)", color: q.done ? "var(--at)" : "var(--pt)" }}>
                {q.done ? <Ic n="check" s={24} w={3} /> : i + 1}
              </span>
              <span className="col" style={{ gap: 3 }}>
                <b className="h" style={{ fontSize: 22 }}>
                  {q.title}
                </b>
                <span className="sub" style={{ fontSize: 14.5 }}>
                  {q.sub}
                </span>
              </span>
            </>
          );
          const style = { gap: 14, padding: 24, minHeight: 210, justifyContent: "space-between" } as const;
          return q.go ? (
            <button key={q.title} type="button" className="card col" style={style} onClick={q.go}>
              {inner}
            </button>
          ) : (
            <div key={q.title} className="card col" style={style}>
              {inner}
            </div>
          );
        })}
      </div>
      <ShareDrawer event={e} open={sharing} onClose={() => setSharing(false)} />
    </div>
  );
}
