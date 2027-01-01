import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { addDays, daysBetween, firstName, inWords, isoDay, KIND_LABEL, longDay, num, photosAndVideos, plural, ROLE_LABEL, shortDates, weekday, When } from "@/lib/format";
import { useEvents, useInvites, useMemories } from "@/lib/queries";
import type { EventSummary, Memory, MyInvite, Story } from "@/lib/types";
import { errorMessage, useFeedback } from "@/components/feedback";
import { KIND_SCENES, PaintedPrints, Scene } from "@/components/Painted";
import { SelfieFlow } from "@/components/SelfieFlow";
import { TrippinTag } from "@/components/Trippin";
import { Avatar, Avs, Button, ErrorNote, Ic, KIND_ICON, LinkButton, MiniPrints, photoAlt, photoSrc, Print, Tag, useTitle, Waiting, type Spot } from "@/components/ui";

const newestFirst = (a: EventSummary, b: EventSummary) => (b.endsOn ?? b.startsOn ?? b.createdAt).localeCompare(a.endsOn ?? a.startsOn ?? a.createdAt);

export function EventsPage() {
  const { data, isLoading, error, refetch } = useEvents();
  const invites = useInvites().data ?? [];
  const memory = useMemories().data?.[0];
  const { hash } = useLocation();
  useTitle(null);

  useEffect(() => {
    if (hash === "#invites" && invites.length) document.getElementById("invites")?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [hash, invites.length]);

  if (isLoading) return <Waiting heights={[420, 270, 104]} label="Loading your events" />;
  if (error && !data) {
    return (
      <ErrorNote
        action={
          <Button kind="soft" size="sm" onClick={() => refetch()}>
            Try again
          </Button>
        }
      >
        {errorMessage(error)}
      </ErrorNote>
    );
  }

  const events = data ?? [];
  const at = (p: string) => events.filter((e) => new When(e).phase === p);
  const live = at("live").sort(newestFirst);
  const ahead = at("ahead").sort((a, b) => a.startsOn!.localeCompare(b.startsOn!));
  const past = [...at("over"), ...at("undated")].sort(newestFirst);
  // The one on top: what's on now, else where there's something new, else the last one with photos.
  const hero = live[0] ?? past.find((e) => e.newCount > 0) ?? past.find((e) => e.photos.length > 0);
  const back = past.filter((e) => e !== hero);
  const star = back.find((e) => e.photos.length >= 3);
  const rest = [...live.slice(1), ...back.filter((e) => e !== star)];
  const trio = invites.length + ahead.length + (memory ? 1 : 0) > 0;

  return (
    <div className="col in1" style={{ gap: 34 }}>
      <h1 className="sr-only">Events</h1>
      {events.length === 0 && <FirstLook />}
      {hero && <Hero e={hero} />}
      {trio && (
        <div className="trio" id="invites">
          {invites.map((i) => (
            <InviteCard key={i.id} invite={i} />
          ))}
          {ahead.map((e) => (
            <AheadCard key={e.id} e={e} />
          ))}
          {memory && <MemoryCard m={memory} />}
        </div>
      )}
      {star && <LookBack e={star} />}
      {events.length > 0 && (
        <div className="more3">
          {rest.map((e) => (
            <EventRow key={e.id} e={e} />
          ))}
          <Link to="/events/new" className="row" style={{ gap: 14, border: "2px dashed var(--line)", borderRadius: "var(--rad)", padding: "14px 18px", minHeight: 104 }}>
            <span className="ib" style={{ background: "var(--p)", color: "var(--pt)", width: 52, height: 52 }}>
              <Ic n="plus" s={24} />
            </span>
            <span className="col grow" style={{ gap: 1 }}>
              <b className="h" style={{ fontSize: 20 }}>
                Start a new event
              </b>
              <span className="sub">A trip, a wedding, a Sunday lunch. Everyone's photos land in one place.</span>
            </span>
          </Link>
        </div>
      )}
    </div>
  );
}

// ─── The one on top ──────────────────────────────────────────────────────
const HERO_SPOTS: Spot[] = [
  { x: 2, y: 13, w: 26, r: -8 },
  { x: 47, y: 24, w: 25, r: 5 },
  { x: 69, y: 6, w: 28, r: 8 },
  { x: 21, y: 5, w: 30, r: -2 },
];

function Hero({ e }: { e: EventSummary }) {
  const { me } = useAuth();
  const [selfie, setSelfie] = useState(false);
  const when = new When(e);
  const live = when.phase === "live";
  const to = `/events/${e.id}`;
  const noFace = Boolean(me?.self) && !me!.self!.hasSelfie;
  const line =
    e.newCount > 0
      ? `${num(e.newCount)} new since you last looked${e.newMine > 0 ? `, and you're in ${num(e.newMine)}` : ""}.`
      : e.photoCount > 0
        ? `${photosAndVideos(e.photoCount - e.videoCount, e.videoCount)}${live ? " so far" : ""}, from ${plural(e.memberCount, "person", "people")}.`
        : "No photos yet. Whoever adds the first one starts the story.";
  const cta =
    e.storagePending && e.role === "owner" ? (
      <LinkButton kind="hero" to={`${to}/settings?connect=1#storage`} style={big}>
        Pick where photos are kept
      </LinkButton>
    ) : e.myCount > 0 ? (
      <LinkButton kind="hero" to={`${to}?view=me`} style={big}>
        See the {num(e.myCount)} of you
      </LinkButton>
    ) : noFace && e.photoCount > 0 ? (
      <Button kind="hero" style={big} onClick={() => setSelfie(true)}>
        Find my photos
      </Button>
    ) : (
      <LinkButton kind="hero" to={to} style={big}>
        {e.photoCount > 0 ? "Open the photos" : "Open it"}
      </LinkButton>
    );
  return (
    <section className="hero" aria-label={e.name}>
      <div className="heroin">
        <div className="col herow">
          <span className="row num" style={{ fontWeight: 700 }}>
            {live ? (
              <>
                <span className="dot live" />
                Happening now{when.days > 1 ? `, day ${when.nth()} of ${when.days}` : ""}
              </>
            ) : (
              (shortDates(e.startsOn, e.endsOn) ?? KIND_LABEL[e.kind])
            )}
          </span>
          <Link to={to}>
            <h2 className="bigt" style={{ fontSize: "clamp(40px, 4.7vw, 70px)" }}>
              {e.name}
            </h2>
          </Link>
          <p className="num" style={{ fontSize: 17, color: "var(--hs)", textWrap: "balance" }}>
            {line}
          </p>
          <div className="row wrap" style={{ marginTop: 8 }}>
            {cta}
            {live && !e.storagePending && (
              <LinkButton kind="heroSoft" icon="plus" to={`${to}/upload`} style={{ minHeight: 52 }}>
                Add photos
              </LinkButton>
            )}
            {!live && e.recapReady && (
              <LinkButton kind="heroSoft" icon="play" to={`${to}/recap`} style={{ minHeight: 52 }}>
                Watch the recap
              </LinkButton>
            )}
          </div>
          <div className="row wrap" style={{ minHeight: 44, marginTop: 4, gap: 10 }}>
            <Avs faces={e.faces} selfie={me?.self?.selfieUrl} more={Math.max(0, e.memberCount - e.faces.length)} />
            {e.external && <TrippinTag link={e.external} />}
          </div>
        </div>
        <div className="herot">
          {e.photos.length ? (
            e.photos.map((p, i) => <Print key={p.id} src={photoSrc(p)} alt={photoAlt(p)} at={HERO_SPOTS[i]!} i={i} to={`${to}?photo=${p.id}`} label={`Open: ${photoAlt(p)}`} />)
          ) : (
            <PaintedPrints scenes={KIND_SCENES[e.kind]} spots={HERO_SPOTS.slice(1)} />
          )}
        </div>
      </div>
      {live && when.days > 1 && when.days <= 10 && <Days e={e} when={when} />}
      <SelfieFlow open={selfie} person={me?.self ?? null} eventId={e.id} onClose={() => setSelfie(false)} />
    </section>
  );
}
const big = { minHeight: 52, fontSize: 15.5 } as const;

/** A bar for each day of it, and how much each one brought. */
function Days({ e, when }: { e: EventSummary; when: When }) {
  // Not everyone may see the whole album; without the counts the days still say where you are.
  const story = useQuery({ queryKey: ["photos", e.id, "days"], enabled: e.photoCount > 0, retry: false, queryFn: () => api<Story>(`/api/events/${e.id}/story?view=all&group=day&preview=1`) });
  const counts = new Map(story.data?.chapters.map((c) => [c.key, c.photos + c.videos]));
  return (
    <div className="daysn">
      {Array.from({ length: when.days }, (_, i) => {
        const d = addDays(when.start!, i);
        const ahead = d > when.day;
        const today = +d === +when.day;
        const n = counts.get(isoDay(d)) ?? 0;
        const words = ahead ? "Still to come" : n ? plural(n, "file") : story.data ? "None yet" : "";
        return (
          <Link key={+d} to={`/events/${e.id}`} state={n ? { day: isoDay(d) } : undefined} className="day6" aria-label={`${longDay(d, when.day)}${words ? `, ${words.toLowerCase()}` : ""}`}>
            <i style={{ background: n ? "var(--bar6, var(--ht))" : "var(--hk)" }} />
            <b className="num el dn6">
              {today ? "Today" : weekday(d).slice(0, 3)}
              {!today && <span className="wid"> {d.getUTCDate()}</span>}
            </b>
            <span className="dl el num" style={{ fontSize: 13, color: "var(--hs)" }}>
              {words}
            </span>
          </Link>
        );
      })}
    </div>
  );
}

// ─── Waiting for you, coming up, long ago ────────────────────────────────
function InviteCard({ invite: i }: { invite: MyInvite }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { toast } = useFeedback();
  const refresh = () => {
    for (const key of ["invites", "me", "events"]) qc.invalidateQueries({ queryKey: [key] });
  };
  const accept = useMutation({
    mutationFn: () => api<{ eventId: string }>(`/api/invites/${i.id}/accept`, { method: "POST" }),
    onSuccess: ({ eventId }) => {
      refresh();
      navigate(`/events/${eventId}`);
    },
    onError: (err) => toast(errorMessage(err), "error"),
  });
  const decline = useMutation({
    mutationFn: () => api(`/api/invites/${i.id}/decline`, { method: "POST" }),
    onSuccess: () => {
      refresh();
      toast(`No problem. ${i.invitedBy ? firstName(i.invitedBy) : "They"} can always invite you again.`);
    },
    onError: (err) => toast(errorMessage(err), "error"),
  });
  const facts = [shortDates(i.startsOn, i.endsOn), i.photoCount > 0 ? `${plural(i.photoCount, "photo")} so far` : null, i.role === "cohost" ? "you'd help run it" : null].filter(Boolean).join(", ");
  return (
    <section style={{ color: "#ffffff" }} aria-label={`Invitation to ${i.eventName}`}>
      <span className="absolute inset-0">
        <Scene n={KIND_SCENES[i.eventKind][1]!} />
      </span>
      <span className="absolute inset-0" style={{ background: "linear-gradient(180deg, rgba(9,5,14,.05), rgba(9,5,14,.72) 30%, rgba(9,5,14,.94) 65%)" }} />
      <div className="col absolute" style={{ left: 22, right: 22, bottom: 20, gap: 4 }}>
        <span className="row" style={{ gap: 8, fontWeight: 600 }}>
          {i.invitedBy && <Avatar name={i.invitedBy} size={30} />}
          {i.invitedBy ?? "Someone"} invited you to
        </span>
        <h2 className="h" style={{ fontSize: 32 }}>
          {i.eventName}
        </h2>
        {facts && <span className="num">{facts[0]!.toUpperCase() + facts.slice(1)}</span>}
        <div className="row" style={{ marginTop: 10, gap: 8 }}>
          <Button size="sm" loading={accept.isPending} onClick={() => accept.mutate()}>
            Join
          </Button>
          <Button size="sm" kind="soft" style={{ background: "rgba(255,255,255,.2)", color: "#ffffff" }} disabled={decline.isPending} onClick={() => decline.mutate()}>
            No thanks
          </Button>
        </div>
      </div>
    </section>
  );
}

function AheadCard({ e }: { e: EventSummary }) {
  const { me } = useAuth();
  const when = new When(e);
  const n = when.daysToGo;
  return (
    <section className="col" style={{ background: "var(--a)", color: "var(--at)", padding: "20px 22px", justifyContent: "space-between", "--rim": "var(--a)", "--avb": "var(--at)", "--avt": "var(--a)" } as React.CSSProperties}>
      <Link to={`/events/${e.id}`} className="col" style={{ gap: 2 }}>
        <span className="row sb" style={{ alignItems: "flex-start" }}>
          <span className="h num" style={{ fontSize: n > 99 ? 92 : 118, lineHeight: 0.78, letterSpacing: "-.055em", paddingTop: 10 }}>
            {num(n)}
          </span>
          <Avs faces={e.faces.slice(0, 3)} selfie={me?.self?.selfieUrl} size={44} />
        </span>
        <span style={{ fontWeight: 700, marginTop: 12 }}>{n === 1 ? "day to go" : "days to go"}</span>
        <span className="h" style={{ fontSize: 26 }}>
          {e.name}
        </span>
        <span className="num">{longDay(when.start!, when.day)}</span>
      </Link>
      {e.storagePending && e.role === "owner" ? (
        <Link to={`/events/${e.id}/settings?connect=1#storage`} className="row sb" style={{ minHeight: 48, background: "var(--at)", color: "var(--a)", borderRadius: 14, padding: "0 14px", fontWeight: 700, marginTop: 12 }}>
          <span className="row" style={{ gap: 9 }}>
            <Ic n="folder" s={20} />
            Pick where photos are kept
          </span>
          <Ic n="next" s={18} />
        </Link>
      ) : (
        <span className="row wrap" style={{ fontWeight: 600, minHeight: 48, gap: 8 }}>
          {plural(e.memberCount, "person", "people")} {e.memberCount === 1 ? "so far" : "in it"}
          <TrippinTag link={e.external} />
        </span>
      )}
    </section>
  );
}

function MemoryCard({ m }: { m: Memory }) {
  return (
    <section style={{ background: "var(--soft)" }} aria-label="On this day">
      <Link to={`/events/${m.eventId}`} state={{ day: m.day }} className="absolute inset-0">
        {m.photo && <Print src={photoSrc(m.photo)} alt={photoAlt(m.photo)} at={{ x: 55, y: 9, w: 38, r: 6 }} />}
        <span className="col absolute" style={{ left: 22, top: 22, width: "46%", gap: 4 }}>
          <b style={{ color: "var(--pk)" }}>{m.yearsAgo === 1 ? "One year ago today" : `${inWords(m.yearsAgo)} years ago today`}</b>
          <span className="h" style={{ fontSize: 30 }}>
            {m.eventName}
          </span>
          <span className="sub num">
            {plural(m.count, "photo")} that day{m.mine > 0 ? `, and you're in ${num(m.mine)}` : ""}
          </span>
        </span>
        <span className="btn sm absolute" style={{ left: 22, bottom: 20 }}>
          Open the day
        </span>
      </Link>
    </section>
  );
}

// ─── The rest ────────────────────────────────────────────────────────────
function LookBack({ e }: { e: EventSummary }) {
  const to = `/events/${e.id}`;
  return (
    <section className="col" style={{ gap: 14 }} aria-label={e.name}>
      <div className="row sb wrap" style={{ alignItems: "flex-end", gap: "12px 24px" }}>
        <Link to={to} className="col" style={{ gap: 4 }}>
          <h2 className="h1" style={{ fontSize: "clamp(30px, 2.9vw, 42px)" }}>
            {e.name}
          </h2>
          <span className="sub num" style={{ fontSize: 15 }}>
            {[shortDates(e.startsOn, e.endsOn), `${plural(e.photoCount, "photo")} from ${plural(e.memberCount, "person", "people")}`].filter(Boolean).join(", ")}
          </span>
        </Link>
        <div className="row wrap">
          {e.myCount > 0 && (
            <LinkButton kind="sky" size="sm" to={`${to}?view=me`} style={{ background: "var(--a)", color: "var(--at)" }}>
              You're in {num(e.myCount)}
            </LinkButton>
          )}
          {e.recapReady && (
            <LinkButton size="sm" icon="play" to={`${to}/recap`}>
              Watch the recap
            </LinkButton>
          )}
        </div>
      </div>
      <div className="albs">
        {e.photos.map((p) => (
          <Link key={p.id} to={`${to}?photo=${p.id}`} className="alb" aria-label={`Open: ${photoAlt(p)}`}>
            <img src={photoSrc(p) ?? undefined} alt="" loading="lazy" />
          </Link>
        ))}
        <Link to={to} className="alb flex flex-col justify-end" style={{ padding: 16 }}>
          <span className="h" style={{ fontSize: 21 }}>
            All of it
          </span>
          <span className="num">{num(e.photoCount)}</span>
        </Link>
      </div>
    </section>
  );
}

function EventRow({ e }: { e: EventSummary }) {
  const when = new When(e);
  const ago = when.end ? daysBetween(when.end, when.day) : null;
  const line = [
    when.phase === "live" ? "Also happening now" : ago === 1 ? "Ended yesterday" : (shortDates(e.startsOn, e.endsOn) ?? "No dates yet"),
    e.photoCount > 0 ? plural(e.photoCount, "photo") : "no photos yet",
    e.myCount > 0 && `you're in ${num(e.myCount)}`,
  ]
    .filter(Boolean)
    .join(", ");
  return (
    <Link to={`/events/${e.id}`} className="card row" style={{ gap: 18, minHeight: 104, padding: "12px 18px" }}>
      {e.photos.length ? (
        <MiniPrints photos={e.photos} />
      ) : (
        <span className="flex flex-none items-center justify-center" style={{ width: 60, height: 60, borderRadius: 18, background: "var(--a)", color: "var(--at)" }}>
          <Ic n={KIND_ICON[e.kind]} />
        </span>
      )}
      <span className="col grow" style={{ gap: 3 }}>
        <b className="h" style={{ fontSize: 20, overflowWrap: "anywhere" }}>
          {e.name}
        </b>
        <span className="sub num">{line}</span>
        {(e.newCount > 0 || e.role !== "member" || e.external) && (
          <span className="row wrap" style={{ gap: 6 }}>
            {e.newCount > 0 && <Tag>{num(e.newCount)} new</Tag>}
            {e.storagePending && e.role === "owner" && <Tag>Pick where photos are kept</Tag>}
            {e.role !== "member" && <Tag quiet>{ROLE_LABEL[e.role]}</Tag>}
            <TrippinTag link={e.external} />
          </span>
        )}
      </span>
      <Ic n="next" s={18} />
    </Link>
  );
}

function FirstLook() {
  return (
    <section className="hero">
      <div className="heroin" style={{ minHeight: "min(64vh, 560px)" }}>
        <div className="col herow">
          <h2 className="bigt">Nothing here yet</h2>
          <p style={{ fontSize: 17, color: "var(--hs)", maxWidth: "42ch" }}>Start one for your next trip, wedding or Sunday lunch. Everyone adds their photos, and you find the ones you're in.</p>
          <div className="row wrap" style={{ marginTop: 8 }}>
            <LinkButton kind="hero" icon="plus" to="/events/new" style={big}>
              Start an event
            </LinkButton>
            <LinkButton kind="heroSoft" icon="qr" to="/join" style={{ minHeight: 52 }}>
              I have a code
            </LinkButton>
          </div>
        </div>
        <div className="herot" style={{ minHeight: 260 }}>
          <PaintedPrints scenes={[0, 1, 4, 2]} spots={HERO_SPOTS} />
        </div>
      </div>
    </section>
  );
}
