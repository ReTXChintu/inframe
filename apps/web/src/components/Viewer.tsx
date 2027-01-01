import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { copyText } from "@/lib/clipboard";
import { clock, formatBytes, formatDuration, num, takenLine } from "@/lib/format";
import { aspect } from "@/lib/rows";
import type { EventDetail, Photo, PhotoDetail } from "@/lib/types";
import { errorMessage, useFeedback } from "./feedback";
import { usePhotoActions } from "./photoActions";
import { Avatar, cx, FullScreen, Ic, IconButton, photoAlt, photoSrc } from "./ui";

interface Props {
  open: boolean;
  photos: Photo[];
  index: number;
  /** Where on the page it was tapped: it grows from there. */
  from: DOMRect | null;
  /** How many there are in all, when more are still to load. */
  total?: number | null;
  onIndex: (i: number) => void;
  onClose: () => void;
  onNeedMore?: () => void;
}

/** One photo on near black, whatever the look: the room goes dark and the picture is the light. */
export function Viewer(props: Props) {
  const { open, photos, index, onIndex, onClose } = props;
  const photo = photos[index];
  const { favorite } = usePhotoActions();
  const [side, setSide] = useState(() => window.matchMedia("(min-width: 901px)").matches);
  return (
    <FullScreen
      open={open && Boolean(photo)}
      onClose={onClose}
      label="Photo"
      className="vw"
      onKeyDown={(e) => {
        if (!photo || e.ctrlKey || e.metaKey || e.altKey) return;
        const onVideo = (e.target as HTMLElement).tagName === "VIDEO";
        if (e.key === "ArrowLeft" && !onVideo) index > 0 && onIndex(index - 1);
        else if (e.key === "ArrowRight" && !onVideo) index < photos.length - 1 && onIndex(index + 1);
        else if (e.key.toLowerCase() === "f") favorite.mutate({ ids: [photo.id], value: !photo.favorite });
        else if (e.key.toLowerCase() === "i") setSide((v) => !v);
        else return;
        e.preventDefault();
      }}
    >
      {photo && <Room {...props} photo={photo} side={side} setSide={setSide} />}
    </FullScreen>
  );
}

function Room({ photos, photo, index, from, total, onIndex, onClose, onNeedMore, side, setSide }: Props & { photo: Photo; side: boolean; setSide: (v: boolean) => void }) {
  const { pathname } = useLocation();
  const { toast } = useFeedback();
  const { favorite, save, confirmDelete } = usePhotoActions();
  const [dir, setDir] = useState(0);
  const [burst, setBurst] = useState(0);
  const stage = useRef<HTMLDivElement>(null);
  const start = useRef<{ x: number; y: number } | null>(null);

  const detail = useQuery({ queryKey: ["photo", photo.id], queryFn: () => api<{ photo: PhotoDetail }>(`/api/photos/${photo.id}`).then((r) => r.photo) }).data;
  const go = (d: number) => {
    if (!photos[index + d]) return;
    setDir(d);
    onIndex(index + d);
  };

  useEffect(() => {
    setBurst(0);
    if (index >= photos.length - 5) onNeedMore?.();
    // The neighbours are ready before you get to them.
    for (const n of [index - 1, index + 1]) {
      const url = photos[n] && photos[n].mediaType === "image" ? photoSrc(photos[n], "large") : null;
      if (url) new Image().src = url;
    }
  }, [photo.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // The tile grows into the picture.
  useLayoutEffect(() => {
    const el = stage.current;
    if (!el || !from || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const r = el.getBoundingClientRect();
    const a = aspect(photo);
    const w = Math.min(r.width, r.height * a);
    const scale = Math.max(0.05, from.width / w);
    const dx = from.left + from.width / 2 - (r.left + r.width / 2);
    const dy = from.top + from.height / 2 - (r.top + r.height / 2);
    el.animate([{ transform: `translate(${dx}px, ${dy}px) scale(${scale})` }, { transform: "none" }], { duration: 340, easing: "cubic-bezier(.2,.9,.25,1)" });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const fav = photo.favorite;
  const heart = () => {
    setBurst(fav ? 0 : Date.now());
    favorite.mutate({ ids: [photo.id], value: !fav });
  };
  const copy = () =>
    copyText(`${window.location.origin}/events/${photo.eventId}?photo=${photo.id}`)
      .then(() => toast("Link copied. It opens for people in this event."))
      .catch(() => toast("Your browser didn't let us copy it.", "error"));

  const heartIcon = (s: number) => (
    <span className="relative flex items-center justify-center" style={{ width: s, height: s }}>
      {fav && burst > 0 && (
        <span key={burst} aria-hidden>
          {["#ff5c86", "#a9e4ff", "#ff5c86", "#ffffff", "#a9e4ff", "#ff5c86"].map((c, i) => (
            <span key={i} className="bp" style={{ animationName: `b${i + 1}`, background: c }} />
          ))}
          <span className="absolute inset-0 rounded-full" style={{ border: "3px solid #ff7fa0", opacity: 0, animation: "ring .55s ease-out" }} />
        </span>
      )}
      <Ic n="heart" s={s} className={fav ? "pop" : undefined} style={fav ? { fill: "#ff7fa0", stroke: "#ff7fa0" } : undefined} />
    </span>
  );

  const title = detail?.folderName ?? photo.eventName ?? (photo.takenAt ? takenLine(photo.takenAt).split(",")[0]! : photo.mediaType === "video" ? "Video" : "Photo");
  const line = [photo.takenAt && (title === takenLine(photo.takenAt).split(",")[0] ? clock(photo.takenAt) : takenLine(photo.takenAt)), photo.uploaderName && `added by ${photo.uploaderName}`].filter(Boolean).join(", ");
  const large = photoSrc(photo, "large");
  const small = photoSrc(photo, "tile");
  const STEP = 62;
  const first = Math.max(0, index - 18);

  return (
    <>
      <div className="fd absolute inset-0" style={{ background: "var(--stage)" }}>
        {small && <img src={small} alt="" className="h-full w-full object-cover" style={{ filter: "blur(50px) saturate(1.2)", opacity: 0.2, transform: "scale(1.2)" }} />}
      </div>

      <div
        className={cx("vst", side && "vside")}
        onPointerDown={(e) => (start.current = e.pointerType === "mouse" ? null : { x: e.clientX, y: e.clientY })}
        onPointerCancel={() => (start.current = null)}
        onPointerUp={(e) => {
          const s = start.current;
          start.current = null;
          if (!s) return;
          const dx = e.clientX - s.x;
          const dy = e.clientY - s.y;
          if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) go(dx < 0 ? 1 : -1);
          else if (dy > 110) onClose();
        }}
      >
        <div ref={stage} className="h-full w-full">
          <div key={photo.id} className="relative flex h-full w-full items-center justify-center" style={{ animation: dir ? `${dir > 0 ? "vin1" : "vin2"} .26s cubic-bezier(.2,.9,.3,1)` : undefined }}>
            {photo.mediaType === "video" ? (
              photo.originalUrl ? (
                <video src={photo.originalUrl} poster={large ?? undefined} controls playsInline preload="metadata" className="max-h-full max-w-full" style={{ background: "#000", borderRadius: 6 }} />
              ) : (
                <p style={{ fontSize: 16 }}>This video is still on its way to the event's storage. It plays here once it's there.</p>
              )
            ) : large ? (
              <>
                {small && small !== large && <img src={small} alt="" aria-hidden className="absolute inset-0 h-full w-full object-contain" />}
                <img src={large} alt={photoAlt(photo)} draggable={false} className="relative h-full w-full object-contain" />
              </>
            ) : (
              <p style={{ fontSize: 16 }}>This one is still being made ready.</p>
            )}
          </div>
        </div>
      </div>

      <div className={cx("row fd vtop", side && "vside")}>
        <button type="button" className="vb2" onClick={onClose} aria-label="Close">
          <Ic n="x" s={24} />
        </button>
        <span className="col grow" style={{ gap: 0, paddingLeft: 6 }}>
          <b className="el" style={{ fontSize: 16 }}>
            {title}
          </b>
          <span className="el num" style={{ fontSize: 13, color: "#e3cdd3" }}>
            {line}
          </span>
        </span>
        <b className="num wid" style={{ padding: "0 12px", fontSize: 13.5, color: "#e3cdd3" }} aria-live="polite">
          {num(index + 1)} of {num(Math.max(total ?? 0, photos.length))}
        </b>
        <button type="button" className="vb2 wid" onClick={heart} aria-pressed={fav}>
          {heartIcon(24)}
          Favourite
        </button>
        <button type="button" className="vb2 wid" onClick={() => save(photo)}>
          <Ic n="save" />
          Save
        </button>
        <button type="button" className="vb2 wid" onClick={copy}>
          <Ic n="link" />
          Copy link
        </button>
        <button type="button" className="vb2" onClick={() => setSide(!side)} aria-pressed={side} aria-label="Details">
          <Ic n="info" />
          <span className="wid">Details</span>
        </button>
      </div>

      <div className={cx("varr wid", side && "vside")}>
        <button type="button" className="arw" style={{ left: 22, top: "calc(50% - 46px)" }} aria-label="Photo before" disabled={index === 0} onClick={() => go(-1)}>
          <Ic n="back" s={28} />
        </button>
        <button type="button" className="arw" style={{ right: 22, top: "calc(50% - 46px)" }} aria-label="Next photo" disabled={index >= photos.length - 1} onClick={() => go(1)}>
          <Ic n="next" s={28} />
        </button>
      </div>

      <div className={cx("fd vstrip", side && "vside")} aria-hidden>
        <div className="absolute" style={{ left: "50%", top: 2, transform: `translateX(${-31 - index * STEP}px)`, transition: "transform .3s cubic-bezier(.2,.9,.3,1)" }}>
          {photos.slice(first, index + 19).map((p, k) => {
            const i = first + k;
            const on = i === index;
            return (
              <button
                key={p.id}
                type="button"
                tabIndex={-1}
                onClick={() => {
                  setDir(Math.sign(i - index));
                  onIndex(i);
                }}
                className="absolute flex items-center justify-center overflow-hidden"
                style={{ left: i * STEP, width: 56, height: 68, borderRadius: 11, border: `3px solid ${on ? "#ff7fa0" : "transparent"}`, opacity: on ? 1 : 0.55, background: "#1a1114", transition: "opacity .2s" }}
              >
                {p.thumbUrl ? <img src={p.thumbUrl} alt="" className="h-full w-full object-cover" /> : <Ic n={p.mediaType === "video" ? "video" : "pic"} s={20} />}
              </button>
            );
          })}
        </div>
      </div>

      <div className="nar" style={{ position: "absolute", left: 0, right: 0, bottom: 92, justifyContent: "space-around" }}>
        <button type="button" className="vb2" onClick={heart} aria-pressed={fav}>
          {heartIcon(22)}
          Favourite
        </button>
        <button type="button" className="vb2" onClick={() => save(photo)}>
          <Ic n="save" />
          Save
        </button>
        <button type="button" className="vb2" onClick={copy}>
          <Ic n="link" />
          Copy link
        </button>
      </div>

      {side && (
        <Details
          photo={photo}
          detail={detail}
          elsewhere={pathname !== `/events/${photo.eventId}`}
          onHide={() => setSide(false)}
          onClose={onClose}
          onDelete={() => confirmDelete([photo.id], () => (photos.length > 1 ? onIndex(index < photos.length - 1 ? index + 1 : index - 1) : onClose()))}
        />
      )}
    </>
  );
}

function Details({ photo, detail, elsewhere, onHide, onClose, onDelete }: { photo: Photo; detail: PhotoDetail | undefined; elsewhere: boolean; onHide: () => void; onClose: () => void; onDelete: () => void }) {
  const { me } = useAuth();
  const qc = useQueryClient();
  const { toast } = useFeedback();
  const event = qc.getQueryData<EventDetail>(["event", photo.eventId]);
  const setCover = useMutation({
    mutationFn: () => api(`/api/events/${photo.eventId}`, { method: "PATCH", body: { coverPhotoId: photo.id } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["event", photo.eventId] });
      qc.invalidateQueries({ queryKey: ["events"] });
      toast("This is the cover now.");
    },
    onError: (err) => toast(errorMessage(err), "error"),
  });
  const mine = Boolean(photo.uploaderId) && photo.uploaderId === me?.user.id;
  const isCover = event?.coverPhotoId === photo.id;
  const nobody =
    photo.mediaType === "video"
      ? "Videos aren't searched for faces."
      : photo.faceStatus === "done"
        ? "None of your people were found in it."
        : photo.faceStatus === "failed"
          ? "We couldn't check this one for faces."
          : photo.faceStatus === "skipped"
            ? "This one wasn't checked for faces."
            : "Still looking for faces.";
  const rows: [string, string][] = [
    ["Taken", takenLine(photo.takenAt, true)],
    ...(detail?.folderName ? ([["Album", detail.folderName]] as [string, string][]) : []),
    ["File", photo.originalName],
    ["Size", [photo.width && photo.height && `${num(photo.width)} × ${num(photo.height)}`, formatBytes(photo.sizeBytes)].filter(Boolean).join(", ")],
    ...(photo.durationMs ? ([["Length", formatDuration(photo.durationMs)]] as [string, string][]) : []),
    ...(photo.mediaType === "image" && photo.faceStatus === "done" ? ([["Faces in it", num(photo.faceCount)]] as [string, string][]) : []),
  ];
  const act = { justifyContent: "flex-start", padding: "0 10px", marginLeft: -10 } as const;
  return (
    <aside className="vs fd" aria-label="Details">
      <div className="row sb">
        <b className="h" style={{ fontSize: 22 }}>
          Details
        </b>
        <IconButton label="Hide details" icon="x" s={20} onClick={onHide} style={{ margin: "-8px -12px -8px 0" }} />
      </div>
      <div className="row" style={{ gap: 14 }}>
        {photo.uploaderName ? (
          <Avatar name={photo.uploaderName} src={mine ? me?.self?.selfieUrl : null} size={54} />
        ) : (
          <span className="av" style={{ width: 54, height: 54 }}>
            <Ic n="cloud" />
          </span>
        )}
        <span className="col grow" style={{ gap: 0 }}>
          <b style={{ fontSize: 16.5 }}>{mine ? "Added by you" : photo.uploaderName ? `Added by ${photo.uploaderName}` : photo.source === "storage" ? "From the storage folder" : "Added by someone who left"}</b>
          <span className="sub">{photo.eventName ?? event?.name}</span>
        </span>
      </div>
      {event?.can.faceSearch !== false && (
        <div className="col" style={{ gap: 10 }}>
          <b>Your people in it</b>
          {photo.people.length ? (
            <div className="row wrap">
              {photo.people.map((p) => (
                <span key={p.id} className="row" style={{ background: "#a9e4ff", color: "#062a3c", borderRadius: 99, padding: "5px 16px 5px 5px", fontWeight: 700, gap: 8 }}>
                  <Avatar name={p.name} src={p.kind === "self" ? me?.self?.selfieUrl : null} size={38} style={{ background: "#062a3c", color: "#a9e4ff" }} />
                  {p.kind === "self" ? "You" : p.name}
                </span>
              ))}
            </div>
          ) : (
            <span className="sub">{nobody}</span>
          )}
        </div>
      )}
      <dl>
        {rows.map(([l, v]) => (
          <div key={l} className="line" style={{ minHeight: 50 }}>
            <dt className="sub grow" style={{ flex: "none" }}>
              {l}
            </dt>
            <dd className="num grow" style={{ fontSize: 14, fontWeight: 700, textAlign: "right", overflowWrap: "anywhere" }}>
              {v}
            </dd>
          </div>
        ))}
      </dl>
      <div className="col" style={{ gap: 2, marginTop: "auto" }}>
        {elsewhere && (
          <Link className="vb2" style={act} to={`/events/${photo.eventId}`} onClick={onClose}>
            <Ic n="prints" s={20} />
            Go to the event
          </Link>
        )}
        {detail?.canSetCover && photo.thumbUrl && (
          <button type="button" className="vb2" style={act} aria-pressed={isCover} disabled={isCover || setCover.isPending} onClick={() => setCover.mutate()}>
            <Ic n="pic" s={20} />
            {isCover ? "This is the cover" : "Use as the event cover"}
          </button>
        )}
        {detail?.canDelete && (
          <button type="button" className="vb2" style={{ ...act, color: "#ff9a90" }} onClick={onDelete}>
            <Ic n="trash" s={20} />
            Delete for everyone
          </button>
        )}
      </div>
    </aside>
  );
}
