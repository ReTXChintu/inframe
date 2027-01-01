import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useNavigate, useParams } from "react-router";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { clock, dayOf, firstName, hourSpan, inWords, num, plural, rollsWorth, weekday } from "@/lib/format";
import { useEvent, useRecap } from "@/lib/queries";
import type { EventDetail, Photo, PhotoPage, Recap } from "@/lib/types";
import { usePhotoActions, ZIP_MAX } from "@/components/photoActions";
import { useFeedback } from "@/components/feedback";
import { Avatar, Button, Empty, FullScreen, Ic, IconButton, LinkButton, photoAlt, photoSrc, Pic, Print, Spinner, useTitle, type Spot } from "@/components/ui";

type Ready = Extract<Recap, { ready: true }>["recap"];

/** How long a card stays before the next one. */
const CARD_MS = 6500;

const SKY = { bg: "var(--a)", fg: "var(--at)" };
const HERO = { bg: "var(--hero)", fg: "var(--ht)" };
const NIGHT = { bg: "#09050e", fg: "#ffffff" };

const WALL: Spot[] = [
  { x: 2, y: 2, w: 27, r: -7 }, { x: 36, y: 0, w: 27, r: 4 }, { x: 70, y: 3, w: 28, r: 8 }, { x: 5, y: 34, w: 26, r: 6 },
  { x: 37, y: 31, w: 28, r: -5 }, { x: 70, y: 36, w: 27, r: -8 }, { x: 18, y: 63, w: 27, r: 5 }, { x: 54, y: 64, w: 28, r: -4 },
];
const PILE: Spot[] = [
  { x: 3, y: 6, w: 34, r: -9 }, { x: 62, y: 3, w: 34, r: 8 }, { x: 6, y: 46, w: 34, r: 7 }, { x: 60, y: 47, w: 34, r: -7 },
  { x: 33, y: 50, w: 34, r: 3 }, { x: 32, y: 1, w: 34, r: -2 }, { x: 31, y: 25, w: 37, r: 4 },
];

const WHY = {
  "not-over": "It arrives the day after the event ends.",
  "no-dates": "Give the event its dates in settings, and the recap arrives the day after it ends.",
  "too-few": "It needs a few more photos first.",
  hidden: "The host keeps the full album to themselves, so there's no recap here.",
};

/** The event in a handful of cards, the day after it ends. */
export function RecapPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data: event } = useEvent(id);
  const recap = useRecap(id!);
  useTitle(event ? `${event.name}, the recap` : "The recap");
  // Back to where they came from; straight to the event for someone who came by link.
  const close = useCallback(() => (window.history.state?.idx > 0 ? navigate(-1) : navigate(`/events/${id}`, { replace: true })), [navigate, id]);

  if (recap.data?.ready && event) return <Cards r={recap.data.recap} event={event} onClose={close} />;
  if (recap.data && !recap.data.ready) {
    return (
      <Empty icon="play" title="No recap yet" action={<LinkButton to={`/events/${id}`}>Back to the event</LinkButton>}>
        {WHY[recap.data.reason]}
      </Empty>
    );
  }
  if (recap.error) {
    return (
      <Empty icon="play" title="We couldn't get the recap" action={<Button onClick={() => recap.refetch()}>Try again</Button>}>
        {recap.error.message}
      </Empty>
    );
  }
  return (
    <div className="flex justify-center" style={{ padding: 90, color: "var(--pk)" }}>
      <Spinner size={40} />
    </div>
  );
}

interface Card extends Record<"bg" | "fg", string> {
  key: string;
  body: ReactNode;
}

function Cards({ r, event, onClose }: { r: Ready; event: EventDetail; onClose: () => void }) {
  const { me } = useAuth();
  const { confirm } = useFeedback();
  const { download } = usePhotoActions();
  const [at, setAt] = useState(0);
  const [round, setRound] = useState(0);
  const [held, setHeld] = useState(false);
  const [still] = useState(() => matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [busy, setBusy] = useState(false);

  async function saveMine() {
    setBusy(true);
    const ids: string[] = [];
    let cursor: string | null = null;
    try {
      do {
        const page: PhotoPage = await api<PhotoPage>(`/api/events/${event.id}/photos?view=me&limit=200${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
        ids.push(...page.items.map((p) => p.id));
        cursor = page.nextCursor;
      } while (cursor && ids.length < ZIP_MAX);
      const list = ids.slice(0, ZIP_MAX);
      if (list.length > 40 && !(await confirm({ title: `Save ${num(list.length)} photos?`, body: "They come as one zip file, at full size. It may be big.", confirmLabel: "Save them" }))) return;
      await download(list);
    } finally {
      setBusy(false);
    }
  }

  const cards = cardsOf(r, event, me?.self?.selfieUrl ?? null);
  const mine = r.you.photos.length ? r.you.photos : r.wall;
  cards.push({
    key: "keep",
    ...HERO,
    body: (
      <div className="rcg fd">
        <div className="col" style={{ gap: 18, position: "relative", zIndex: 5 }}>
          <h2 className="bigt">{r.you.count > 0 ? "Keep the ones you're in" : "That's the whole story"}</h2>
          <div className="row wrap">
            {r.you.count > 0 ? (
              <Button kind="hero" size="tall" icon="save" loading={busy} onClick={saveMine}>
                Save all {num(Math.min(r.you.count, ZIP_MAX))}
              </Button>
            ) : (
              <LinkButton kind="hero" size="tall" icon="prints" to={`/events/${event.id}`}>
                Open the album
              </LinkButton>
            )}
            {r.you.count > 0 && (
              <LinkButton kind="heroSoft" icon="me" style={{ minHeight: 56 }} to={`/events/${event.id}?view=me`}>
                See them
              </LinkButton>
            )}
            <Button
              kind="heroSoft"
              icon="again"
              style={{ minHeight: 56 }}
              onClick={() => {
                setRound((n) => n + 1);
                setAt(0);
              }}
            >
              Watch again
            </Button>
          </div>
        </div>
        <Pile photos={mine.slice(0, 7)} spots={PILE} />
      </div>
    ),
  });

  const last = cards.length - 1;
  const i = Math.min(at, last);
  const card = cards[i]!;
  const go = (n: number) => n >= 0 && n <= last && setAt(n);

  // The bar's own animation is the clock: holding pauses both at once.
  const bar = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = bar.current;
    if (!el || still) return;
    const done = () => setAt((n) => Math.min(n + 1, last));
    el.addEventListener("animationend", done);
    return () => el.removeEventListener("animationend", done);
  }, [i, round, last, still]);

  const press = useRef<{ x: number; t: number } | null>(null);
  return (
    <FullScreen
      open
      onClose={onClose}
      label={`${event.name}, the recap`}
      style={{ background: card.bg, color: card.fg, transition: "background .35s" }}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") go(i + 1);
        else if (e.key === "ArrowLeft") go(i - 1);
        else return;
        e.preventDefault();
      }}
    >
      <div
        className="absolute inset-0"
        onPointerDown={(e) => {
          setHeld(true);
          press.current = { x: e.clientX, t: Date.now() };
        }}
        onPointerCancel={() => setHeld(false)}
        onPointerLeave={() => setHeld(false)}
        onPointerUp={(e) => {
          setHeld(false);
          const p = press.current;
          press.current = null;
          // On a phone a tap on either side turns the card, as in any story.
          if (!p || e.pointerType === "mouse" || Date.now() - p.t > 350 || (e.target as HTMLElement).closest("button, a")) return;
          const dx = e.clientX - p.x;
          if (Math.abs(dx) > 50) go(i + (dx < 0 ? 1 : -1));
          else go(i + (e.clientX < window.innerWidth / 3 ? -1 : 1));
        }}
      >
        <div key={`${round}-${card.key}`} className="absolute inset-0" aria-live="polite">
          {card.body}
        </div>
      </div>

      <div className="col pointer-events-none absolute" style={{ left: 28, right: 28, top: 18, gap: 6 }}>
        <div className="row" style={{ gap: 6 }} aria-hidden>
          {cards.map((c, n) => (
            <span key={c.key} className="grow overflow-hidden" style={{ height: 5, borderRadius: 9, background: "color-mix(in srgb, currentColor 30%, transparent)" }}>
              <i
                key={n === i ? `${round}-${i}` : n}
                ref={n === i ? bar : undefined}
                className="block h-full"
                style={{
                  width: n <= i ? "100%" : 0,
                  background: "currentColor",
                  borderRadius: 9,
                  animation: n === i && n < last && !still ? `fill ${CARD_MS}ms linear` : undefined,
                  animationPlayState: held ? "paused" : "running",
                }}
              />
            </span>
          ))}
        </div>
        <div className="row sb">
          <b style={{ fontSize: 16 }}>{event.name}</b>
          <IconButton label="Close the recap" icon="x" s={24} onClick={onClose} className="pointer-events-auto" style={{ marginRight: -8 }} />
        </div>
      </div>

      {i > 0 && <Turn label="Card before" icon="back" side="left" onClick={() => go(i - 1)} />}
      {i < last && <Turn label="Next card" icon="next" side="right" onClick={() => go(i + 1)} />}
    </FullScreen>
  );
}

const Turn = ({ label, icon, side, onClick }: { label: string; icon: "back" | "next"; side: "left" | "right"; onClick: () => void }) => (
  <IconButton label={label} onClick={onClick} style={{ position: "absolute", [side]: 26, bottom: 26, width: 58, height: 58, background: "color-mix(in srgb, currentColor 16%, transparent)" }}>
    <Ic n={icon} s={26} />
  </IconButton>
);

const Pile = ({ photos, spots }: { photos: Photo[]; spots: Spot[] }) => (
  <div className="rcs">
    <div className="sq">
      {photos.map((p, i) => (
        <Print key={p.id} src={photoSrc(p)} alt={photoAlt(p)} at={spots[i % spots.length]!} i={i} />
      ))}
    </div>
  </div>
);

const says = (title: ReactNode, line: ReactNode, size?: CSSProperties) => (
  <div className="col" style={{ gap: 12 }}>
    <h2 className="bigt" style={size}>
      {title}
    </h2>
    <p style={{ fontSize: 19 }}>{line}</p>
  </div>
);

/** A card only when there's something true to put on it. */
function cardsOf(r: Ready, event: EventDetail, selfie: string | null): Card[] {
  const out: Card[] = [];
  const { photos, videos, people, days } = r.totals;
  out.push({
    key: "wall",
    ...HERO,
    body: (
      <div className="rcg fd">
        <div className="col" style={{ gap: 10 }}>
          <h2 className="col" style={{ gap: 10 }}>
            <span className="h num big" style={{ fontSize: "clamp(90px, 13vw, 210px)", lineHeight: 0.82, letterSpacing: "-.055em", marginBottom: ".12em" }}>
              {num(photos)}
            </span>
            <span className="bigt" style={{ fontSize: "clamp(30px, 3.6vw, 54px)" }}>
              {photos === 1 ? "photo" : "photos"}
              {days && days > 1 ? ` in ${inWords(days).toLowerCase()} days` : days === 1 ? " in one day" : ""}
            </span>
          </h2>
          <p style={{ fontSize: 18 }}>
            {people > 1 ? `${inWords(people)} people added them` : "One person added them"}
            {videos > 0 ? `, and there ${videos === 1 ? "is one video" : `are ${num(videos)} videos`} too.` : "."}
          </p>
        </div>
        <Pile photos={r.wall} spots={WALL} />
      </div>
    ),
  });
  if (r.you.best && r.you.count > 0) {
    const p = r.you.best;
    out.push({
      key: "best",
      ...SKY,
      body: (
        <div className="rcg fd">
          {says("Look at you", `You're in ${plural(r.you.count, "photo")}. This is the one you'll want.`)}
          <div className="rcs flex items-center justify-center">
            <LinkButton
              to={`/events/${event.id}?photo=${p.id}`}
              kind="soft"
              className="print drop"
              aria-label={`Open this photo. ${photoAlt(p)}`}
              style={{ position: "relative", display: "block", height: "min(96%, 700px)", maxWidth: "100%", aspectRatio: 0.84, padding: "18px 18px 74px", transform: "rotate(3deg)", background: "#ffffff", borderRadius: 8 }}
            >
              <Pic src={photoSrc(p, "large")} dev delay="260ms" />
              <b className="el" style={{ position: "absolute", left: 22, right: 22, bottom: 24, color: "#26090f", fontSize: 17, textAlign: "left" }}>
                {[p.takenAt && clock(p.takenAt), p.uploaderName && `added by ${p.uploaderName}`].filter(Boolean).join(", ")}
              </b>
            </LinkButton>
          </div>
        </div>
      ),
    });
  }
  const top = r.addedBy.filter((a) => a.count > 0);
  if (top.length > 1) {
    const first = top[0]!;
    const most = first.count;
    out.push({
      key: "adders",
      ...HERO,
      body: (
        <div className="rcg fd">
          {says(first.isYou ? "You never put the phone down" : `${firstName(first.name)} never put the phone down`, [`Added ${num(first.count)}.`, rollsWorth(first.count)].filter(Boolean).join(" "))}
          <ul className="rcs row" style={{ alignItems: "flex-end", gap: 14 }}>
            {top.map((a, i) => (
              <li key={a.userId} className="col grow" style={{ alignItems: "center", height: "100%", justifyContent: "flex-end" }}>
                <b className="h num" style={{ fontSize: "clamp(24px, 2.8vw, 40px)" }}>
                  {num(a.count)}
                </b>
                <span
                  className="flex w-full justify-center"
                  style={{ height: `${(a.count / most) * 76 + 14}%`, minHeight: 84, borderRadius: 24, background: i === 0 ? "var(--ht)" : "var(--hk)", paddingTop: 14, transformOrigin: "bottom", animation: "growy .7s cubic-bezier(.2,1.2,.4,1) backwards", animationDelay: `${(top.length - i) * 130}ms` }}
                >
                  <Avatar name={a.name} src={a.isYou ? selfie : null} size={56} />
                </span>
                <b className="el" style={{ maxWidth: "100%" }}>
                  {a.isYou ? "You" : firstName(a.name)}
                </b>
              </li>
            ))}
          </ul>
        </div>
      ),
    });
  }
  const b = r.busiest;
  if (b && b.hours.length > 1) {
    const most = Math.max(...b.hours.map((h) => h.count));
    const day = weekday(dayOf(b.day)!);
    // Every bar stays; only as many labels as fit.
    const each = Math.ceil(b.hours.length / 9);
    out.push({
      key: "hour",
      ...SKY,
      body: (
        <div className="rcg fd">
          {says(`${hourSpan(b.hour)} was the wild hour`, `${plural(b.count, "photo")} on ${day}, in that hour alone.`)}
          <div className="rcs">
            {b.photo && (
              <span className="wid">
                <Print src={photoSrc(b.photo)} alt={photoAlt(b.photo)} at={{ x: 2, y: 0, w: 31, r: -6 }} />
              </span>
            )}
            <div className="row absolute" style={{ left: 0, right: 0, top: "6%", bottom: 34, alignItems: "flex-end", gap: b.hours.length > 14 ? 4 : 9 }} role="img" aria-label={`Photos by the hour on ${day}, most from ${hourSpan(b.hour)}`}>
              {b.hours.map((h, i) => (
                <span
                  key={h.hour}
                  className="grow"
                  style={{ height: `${Math.max(2, (h.count / most) * 100)}%`, borderRadius: 12, background: h.hour === b.hour ? "var(--at)" : "color-mix(in srgb, var(--at) 26%, transparent)", transformOrigin: "bottom", animation: "growy .6s cubic-bezier(.2,1.2,.4,1) backwards", animationDelay: `${i * 50}ms` }}
                />
              ))}
            </div>
            <div className="row num absolute" style={{ left: 0, right: 0, bottom: 0, gap: b.hours.length > 14 ? 4 : 9 }} aria-hidden>
              {b.hours.map((h, i) => (
                <b key={h.hour} className="grow" style={{ textAlign: "center", whiteSpace: "nowrap", overflow: "visible" }}>
                  {i % each === 0 ? h.hour % 12 || 12 : ""}
                </b>
              ))}
            </div>
          </div>
        </div>
      ),
    });
  }
  if (r.last) {
    const p = r.last;
    out.push({
      key: "last",
      ...NIGHT,
      body: (
        <>
          <div className="fd absolute inset-0 overflow-hidden">
            <img src={photoSrc(p, "large") ?? undefined} alt={photoAlt(p)} className="absolute inset-0 h-full w-full object-cover" style={{ animation: "slow 7s ease-out forwards" }} />
            <span className="absolute inset-0" style={{ background: "linear-gradient(180deg, rgba(9,5,14,.66), rgba(9,5,14,0) 34%, rgba(9,5,14,0) 44%, rgba(9,5,14,.84))" }} />
          </div>
          <div className="col in1 absolute" style={{ left: "8%", right: "8%", bottom: "max(9%, 104px)", gap: 10 }}>
            <h2 className="bigt">And then, the last photo</h2>
            <p style={{ fontSize: 19 }}>
              {p.takenAt && `${weekday(dayOf(p.takenAt)!)}, ${clock(p.takenAt)}. `}
              {p.uploaderName && `${firstName(p.uploaderName)} added it.`}
            </p>
          </div>
        </>
      ),
    });
  }
  return out;
}
