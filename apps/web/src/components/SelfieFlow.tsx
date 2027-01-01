import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { firstName, num, plural } from "@/lib/format";
import { aspect, fillBox } from "@/lib/rows";
import type { EventSummary, Found, Person, Photo } from "@/lib/types";
import { Button, cx, FullScreen, Ic, photoSrc, Pic } from "./ui";

/*
 * Show your face once, and every photo you're in turns up: the one moment the whole app is for.
 * Camera or a file, a look at it, then the search itself (the server reads the face and checks every
 * photo), then the prints falling out.
 */

interface Props {
  open: boolean;
  /** You, or someone in your family. */
  person: Person | null;
  /** Opened from an event: that's where "See all" goes. */
  eventId?: string;
  onClose: () => void;
  onSee?: () => void;
}

export function SelfieFlow(props: Props) {
  return (
    <FullScreen open={props.open && Boolean(props.person)} onClose={props.onClose} label={props.person?.kind === "self" ? "Find your photos" : `Find ${props.person?.name ?? "them"}`} className="dark" style={{ background: "var(--stage)", color: "#ffffff", overflowY: "auto" }}>
      {props.person && <Flow {...props} person={props.person} />}
    </FullScreen>
  );
}

type Phase = "camera" | "review" | "looking" | "found" | "none";

function Flow({ person, eventId, onClose, onSee }: Props & { person: Person }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const [phase, setPhase] = useState<Phase>("camera");
  const [facing, setFacing] = useState<"user" | "environment">("user");
  const [blocked, setBlocked] = useState<string | null>(null);
  const [live, setLive] = useState(false);
  const [shot, setShot] = useState<{ blob: Blob; url: string } | null>(null);
  const [flash, setFlash] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [found, setFound] = useState<{ total: number; list: Found | null } | null>(null);
  const self = person.kind === "self";
  const who = self ? "you" : firstName(person.name);

  const stop = useCallback(() => {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    setLive(false);
  }, []);

  useEffect(() => {
    if (phase !== "camera") return;
    let gone = false;
    setBlocked(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setBlocked("This browser can't open the camera here. Choose a photo you have instead.");
      return;
    }
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 1280 } }, audio: false })
      .then((s) => {
        if (gone) return s.getTracks().forEach((t) => t.stop());
        stream.current = s;
        if (video.current) video.current.srcObject = s;
      })
      .catch((err) => setBlocked(err?.name === "NotFoundError" ? "No camera on this computer. Choose a photo you have instead." : "The camera is blocked. Allow it in your browser, or choose a photo you have."));
    return () => {
      gone = true;
      stop();
    };
  }, [phase, facing, stop]);

  useEffect(
    () => () => {
      if (shot) URL.revokeObjectURL(shot.url);
    },
    [shot],
  );

  function take(blob: Blob) {
    stop();
    setShot({ blob, url: URL.createObjectURL(blob) });
    setPhase("review");
    setError(null);
  }

  function shoot() {
    const v = video.current;
    if (!v?.videoWidth) return;
    setFlash(Date.now());
    const size = Math.min(v.videoWidth, v.videoHeight);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    // You see yourself as in a mirror; what's kept is what the camera saw.
    canvas.getContext("2d")!.drawImage(v, (v.videoWidth - size) / 2, (v.videoHeight - size) / 2, size, size, 0, 0, size, size);
    canvas.toBlob((b) => b && take(b), "image/jpeg", 0.92);
  }

  async function look() {
    if (!shot) return;
    setPhase("looking");
    setError(null);
    const form = new FormData();
    form.append("file", shot.blob, "selfie.jpg");
    try {
      const res = await api<{ person: Person; matchCount: number }>(`/api/people/${person.id}/selfie`, { form });
      for (const key of ["people", "me", "event", "events", "photos"]) qc.invalidateQueries({ queryKey: [key] });
      if (!res.matchCount) return setPhase("none");
      const list = await api<Found>(`/api/me/found?personId=${person.id}&each=12`).catch(() => null);
      setFound({ total: res.matchCount, list });
      setPhase("found");
    } catch (err) {
      setError(err instanceof Error ? err.message : "That didn't work. Try again.");
      setPhase("review");
    }
  }

  const input = (
    <input
      ref={file}
      type="file"
      accept="image/*,.heic,.heif"
      hidden
      onChange={(e) => {
        const f = e.target.files?.[0];
        e.target.value = "";
        if (f) take(f);
      }}
    />
  );

  if (phase === "found" && found) {
    const here = found.list?.events.find((e) => e.id === eventId);
    return (
      <FoundWall
        photos={pickPhotos(found.list, eventId)}
        title={self ? "Found you" : `Found ${firstName(person.name)}`}
        where={found.list?.events.length === 1 ? `in ${found.list.events[0]!.name}` : found.list ? `in ${plural(found.list.events.length, "event")}` : ""}
        total={found.total}
        onClose={onClose}
        see={here ? `See all ${num(here.count)} in ${here.name}` : `See all ${num(found.total)}`}
        onSee={() => {
          onClose();
          if (self && here && onSee) onSee();
          else navigate(self ? "/photos" : `/photos?who=${person.id}`);
        }}
      />
    );
  }

  if (phase === "none") {
    return (
      <div className="col in1" style={{ position: "absolute", inset: 0, padding: "0 8%", justifyContent: "center", gap: 16, alignItems: "flex-start", background: "var(--hero)", color: "var(--ht)" }}>
        <span className="ib pop" style={{ width: 110, height: 110, background: "var(--ht)", color: "var(--hero)" }}>
          <Ic n="check" s={56} w={2.6} />
        </span>
        <h1 className="bigt">Face saved</h1>
        <p style={{ fontSize: 18, maxWidth: "46ch" }}>
          {self ? "You're not in any photo yet. We'll look in every new one as it arrives." : `${firstName(person.name)} isn't in any photo yet. We'll look in every new one as it arrives.`}
        </p>
        <Button kind="hero" size="tall" onClick={onClose}>
          Done
        </Button>
      </div>
    );
  }

  const looking = phase === "looking";
  const light = { background: "rgba(255,255,255,.14)", color: "#ffffff", minHeight: 58 } as const;
  return (
    <>
      {input}
      <button type="button" className="vb2" onClick={onClose} style={{ position: "absolute", right: 22, top: 16, zIndex: 3 }}>
        <Ic n="x" />
        {looking ? "Close" : "Not now"}
      </button>
      <div className="rcg sfg">
        <div className="relative" style={{ width: "min(100%, 56vh)", maxWidth: 520, aspectRatio: 1, justifySelf: "center" }}>
          <span className={cx("absolute flex items-center justify-center overflow-hidden", looking && "breathe")} style={{ inset: "5.7%", borderRadius: "50%", background: "#2a1a1f" }}>
            {phase === "camera" ? (
              <>
                {!live && <Ic n="user" s={160} w={1} />}
                <video ref={video} autoPlay playsInline muted onPlaying={() => setLive(true)} aria-label="What your camera sees" className={cx("absolute inset-0 h-full w-full object-cover", !live && "opacity-0")} style={{ transform: facing === "user" ? "scaleX(-1)" : undefined }} />
              </>
            ) : (
              shot && <img src={shot.url} alt={self ? "The photo of you" : `The photo of ${person.name}`} className="h-full w-full object-cover" />
            )}
          </span>
          <svg viewBox="0 0 300 300" aria-hidden className="absolute inset-0 h-full w-full" style={{ fill: "none", transform: "rotate(-90deg)", animation: looking ? "turn 1.6s linear infinite" : undefined }}>
            <circle cx="150" cy="150" r="143" stroke="rgba(255,255,255,.2)" strokeWidth="6" />
            {(looking || phase === "review") && <circle cx="150" cy="150" r="143" stroke="#ff7fa0" strokeWidth="6" strokeLinecap="round" strokeDasharray={looking ? "230 900" : "900"} />}
          </svg>
          {flash > 0 && <span key={flash} aria-hidden className="pointer-events-none absolute" style={{ inset: "5.7%", borderRadius: "50%", background: "#ffffff", opacity: 0, animation: "flash .6s ease-out" }} />}
        </div>

        <div className="col in1" style={{ gap: 16 }} key={phase}>
          {looking ? (
            <div role="status" className="col" style={{ gap: 12 }}>
              <h1 className="bigt num">{self ? "Looking for you" : `Looking for ${who}`}</h1>
              <p style={{ fontSize: 19, color: "#ffb3c6", fontWeight: 700 }}>In every event you're part of. This can take a few seconds.</p>
            </div>
          ) : phase === "review" ? (
            <>
              <h1 className="bigt">{self ? "Is this a good one of you?" : `Is this a good one of ${who}?`}</h1>
              <p style={{ fontSize: 18, color: "#e3cdd3" }}>The whole face, in good light, and nobody else in it.</p>
              {error && (
                <p role="alert" className="note" style={{ background: "#5c1a22", color: "#ffffff", fontWeight: 600 }}>
                  {error}
                </p>
              )}
              <div className="row wrap" style={{ marginTop: 10 }}>
                <Button icon="check" size="tall" style={{ background: "#ff5c86", color: "#26090f" }} onClick={look}>
                  {self ? "Find my photos" : `Find ${who}`}
                </Button>
                <Button kind="soft" icon="again" style={light} onClick={() => setPhase("camera")}>
                  Take another
                </Button>
                <Button kind="soft" icon="pic" style={light} onClick={() => file.current?.click()}>
                  Choose a file
                </Button>
              </div>
            </>
          ) : (
            <>
              <h1 className="bigt">{self ? `Hi ${firstName(person.name)}. Show us your face` : `Show us ${who}'s face`}</h1>
              <p style={{ fontSize: 18, color: "#e3cdd3" }}>We only use it to find {self ? "your" : "their"} photos. Other guests never see it.</p>
              <ul className="row wrap" style={{ gap: 8 }}>
                {["Face the light", "No sunglasses", self ? "Just you" : `Just ${who}`].map((t) => (
                  <li key={t} style={{ borderRadius: 99, background: "rgba(255,255,255,.14)", padding: "9px 16px", fontWeight: 600 }}>
                    {t}
                  </li>
                ))}
              </ul>
              {blocked && (
                <p role="status" style={{ fontSize: 16, color: "#ffb3c6", fontWeight: 600 }}>
                  {blocked}
                </p>
              )}
              <div className="row wrap" style={{ marginTop: 14 }}>
                {!blocked && (
                  <Button icon="cam" size="tall" disabled={!live} style={live ? { background: "#ff5c86", color: "#26090f" } : light} onClick={shoot}>
                    Take the photo
                  </Button>
                )}
                <Button kind={blocked ? "p" : "soft"} icon="pic" style={blocked ? { background: "#ff5c86", color: "#26090f", minHeight: 58 } : light} onClick={() => file.current?.click()}>
                  Choose a photo file
                </Button>
                {!blocked && (
                  <Button kind="soft" icon="again" style={light} onClick={() => setFacing((f) => (f === "user" ? "environment" : "user"))}>
                    Other camera
                  </Button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
      {looking && <Passing photos={(qc.getQueryData<EventSummary[]>(["events"]) ?? []).flatMap((e) => e.photos)} />}
    </>
  );
}

/** The newest photos going by, faded, while the server looks through all of them. */
function Passing({ photos }: { photos: Photo[] }) {
  if (photos.length < 4) return null;
  const strip = Array.from({ length: 28 }, (_, i) => photos[i % photos.length]!);
  return (
    <div aria-hidden className="absolute overflow-hidden" style={{ left: 0, right: 0, bottom: 34, height: 124 }}>
      <div className="stream flex" style={{ gap: 10, width: "max-content" }}>
        {strip.map((p, i) => (
          <span key={i} className="flex-none overflow-hidden" style={{ width: 98, height: 120, borderRadius: 7, border: "4px solid #ffffff", background: "#f1eced" }}>
            <img src={photoSrc(p, "thumb") ?? undefined} alt="" className="h-full w-full object-cover" style={{ filter: "saturate(.15) brightness(1.25) contrast(.75)" }} />
          </span>
        ))}
      </div>
    </div>
  );
}

const pickPhotos = (f: Found | null, eventId?: string): Photo[] => {
  if (!f) return [];
  const events = [...f.events].sort((a, b) => Number(b.id === eventId) - Number(a.id === eventId));
  // One from each event first, so a wall of several events looks like several events.
  const out: Photo[] = [];
  for (let i = 0; out.length < 12 && events.some((e) => e.photos[i]); i++) for (const e of events) if (e.photos[i] && out.length < 12) out.push(e.photos[i]!);
  return out;
};

const PILE = [
  [0.04, 0.05, -9], [0.62, 0.02, 7], [0.33, 0.1, -3], [0.02, 0.55, 8], [0.66, 0.52, -7], [0.34, 0.6, 5],
  [0.17, 0.3, 10], [0.5, 0.3, -6], [0.1, 0.62, -5], [0.52, 0.62, 9], [0.28, 0.02, 12], [0.44, 0.36, 2],
] as const;

/** They fall in one after the other, then slide into a wall. */
function FoundWall({ photos, title, where, total, see, onSee, onClose }: { photos: Photo[]; title: string; where: string; total: number; see: string; onSee: () => void; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [round, setRound] = useState(0);
  const [wall, setWall] = useState(() => matchMedia("(prefers-reduced-motion: reduce)").matches);

  useLayoutEffect(() => {
    const el = box.current!;
    const m = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    m();
    const ro = new ResizeObserver(m);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setWall(false);
    const t = window.setTimeout(() => setWall(true), 900 + photos.length * 170);
    return () => window.clearTimeout(t);
  }, [round, photos.length]);

  const phone = window.innerWidth <= 900;
  const cells = fillBox(photos.map(aspect), size.w, size.h);
  const pw = phone ? 168 : Math.min(290, size.w * 0.32);
  const ph = pw / 0.84;
  return (
    <div style={{ position: "absolute", inset: 0, background: "var(--hero)", color: "var(--ht)", overflow: "hidden" }}>
      <button type="button" className="vb2" onClick={onClose} aria-label="Close" style={{ position: "absolute", right: 14, top: 12, zIndex: 30, background: phone ? undefined : "var(--hero)" }}>
        <Ic n="x" />
      </button>
      <div className="fyt">
        <h1 className="bigt big">{title}</h1>
        <p style={{ fontSize: 18, minHeight: 26 }}>{where}</p>
        <span className="h num fyn" aria-label={plural(total, "photo")}>
          {num(total)}
        </span>
      </div>
      <div ref={box} className="fyw">
        {size.w > 0 &&
          photos.map((p, i) => {
            const c = cells[i]!;
            const [x, y, r] = PILE[i % PILE.length]!;
            const at = wall ? { left: c.x, top: c.y, width: c.w, height: c.h } : { left: (x * (size.w - pw)) / 0.68, top: (y * (size.h - ph)) / 0.64, width: pw, height: ph };
            return (
              <span
                key={`${round}-${p.id}`}
                className="drop absolute block"
                style={{
                  ...at,
                  background: "#ffffff",
                  padding: wall ? 0 : "10px 10px 30px",
                  borderRadius: wall ? 12 : 8,
                  transform: wall ? "none" : `rotate(${r}deg)`,
                  boxShadow: wall ? "none" : "0 12px 30px rgba(38,9,15,.32)",
                  transition: "all .8s cubic-bezier(.3,1.05,.4,1)",
                  transitionDelay: wall ? `${i * 35}ms` : "0ms",
                  animationDelay: `${i * 170}ms`,
                }}
              >
                <Pic src={photoSrc(p)} dev delay={`${i * 170 + 200}ms`} style={{ width: "100%", height: "100%", borderRadius: wall ? 12 : 4 }} />
              </span>
            );
          })}
      </div>
      <div className="fyb">
        <Button kind="hero" size="tall" onClick={onSee}>
          {see}
        </Button>
        {photos.length > 0 && (
          <Button kind="heroSoft" icon="again" style={{ minHeight: 56 }} onClick={() => setRound((n) => n + 1)}>
            Watch again
          </Button>
        )}
      </div>
    </div>
  );
}
