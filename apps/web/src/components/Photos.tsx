import { memo, useCallback, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatDuration, num, plural } from "@/lib/format";
import { layRows } from "@/lib/rows";
import type { Photo, PhotoPage } from "@/lib/types";
import { usePhotoActions, ZIP_MAX } from "./photoActions";
import { cx, Ic, photoAlt, photoSrc } from "./ui";
import { Viewer } from "./Viewer";

/** Every page of a photo list so far. `key` starts with "photos", so anything that changes photos refreshes it. */
export function usePhotoFeed(key: unknown[], url: string | null) {
  const query = useInfiniteQuery({
    queryKey: ["photos", ...key],
    enabled: url !== null,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => api<PhotoPage>(`${url}${pageParam ? `${url!.includes("?") ? "&" : "?"}cursor=${encodeURIComponent(pageParam)}` : ""}`),
    getNextPageParam: (last) => last.nextCursor,
  });
  const photos = useMemo(() => query.data?.pages.flatMap((p) => p.items) ?? [], [query.data]);
  return { ...query, photos };
}

/** How wide an element is, kept up to date. */
export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(Math.floor(el.clientWidth));
    const ro = new ResizeObserver(() => setWidth(Math.floor(el.clientWidth)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Calls `onNear` when the end of a list comes close. */
export function Near({ onNear, busy }: { onNear: () => void; busy?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const fn = useRef(onNear);
  fn.current = onNear;
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || busy) return;
    const io = new IntersectionObserver((e) => e[0]?.isIntersecting && fn.current(), { rootMargin: "900px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [busy]);
  return <div ref={ref} aria-hidden style={{ height: 1 }} />;
}

// ─── Choosing and opening ────────────────────────────────────────────────

export interface Gallery {
  picking: boolean;
  chosen: Set<string>;
  startPicking: () => void;
  stopPicking: () => void;
  tap: (p: Photo, el: HTMLElement | null, shift: boolean) => void;
  toggle: (p: Photo, shift: boolean) => void;
  hold: (p: Photo) => void;
  heart: (p: Photo) => void;
  open: (id: string) => void;
  /** The choosing bar and the viewer: put it once, at the end of the page. */
  layer: ReactNode;
}

/**
 * One page's photos, in the order they're shown: a tap opens one, holding a finger on it (or the
 * ring in its corner) starts choosing, and Shift picks everything in between.
 */
export function useGallery(photos: Photo[], opts: { isHost?: (p: Photo) => boolean; onNeedMore?: () => void; total?: number | null } = {}): Gallery {
  const { me } = useAuth();
  const { favorite } = usePhotoActions();
  const [picking, setPicking] = useState(false);
  const [chosen, setChosen] = useState<Set<string>>(() => new Set());
  const [view, setView] = useState<{ id: string; index: number; from: DOMRect | null } | null>(null);
  const last = useRef<string | null>(null);
  const live = useRef({ photos, picking, favorite });
  live.current = { photos, picking, favorite };

  const stopPicking = useCallback(() => {
    setPicking(false);
    setChosen(new Set());
    last.current = null;
  }, []);

  const toggle = useCallback((p: Photo, shift: boolean) => {
    const list = live.current.photos;
    const a = list.findIndex((x) => x.id === last.current);
    const b = list.findIndex((x) => x.id === p.id);
    setChosen((prev) => {
      const next = new Set(prev);
      if (shift && a >= 0 && b >= 0) for (const x of list.slice(Math.min(a, b), Math.max(a, b) + 1)) next.add(x.id);
      else if (next.has(p.id)) next.delete(p.id);
      else next.add(p.id);
      return next;
    });
    last.current = p.id;
    setPicking(true);
  }, []);

  const acts = useMemo(
    () => ({
      startPicking: () => setPicking(true),
      stopPicking,
      toggle,
      hold: (p: Photo) => {
        last.current = p.id;
        setChosen(new Set([p.id]));
        setPicking(true);
        navigator.vibrate?.(12);
      },
      tap: (p: Photo, el: HTMLElement | null, shift: boolean) => {
        if (live.current.picking) toggle(p, shift);
        else setView({ id: p.id, index: live.current.photos.findIndex((x) => x.id === p.id), from: el?.getBoundingClientRect() ?? null });
      },
      heart: (p: Photo) => live.current.favorite.mutate({ ids: [p.id], value: !p.favorite }),
      open: (id: string) => setView({ id, index: live.current.photos.findIndex((x) => x.id === id), from: null }),
    }),
    [stopPicking, toggle],
  );

  // The one being looked at can go (someone deleted it): its neighbour takes its place.
  const found = view ? photos.findIndex((p) => p.id === view.id) : -1;
  const index = view ? (found >= 0 ? found : Math.min(Math.max(view.index, 0), photos.length - 1)) : -1;
  const picked = photos.filter((p) => chosen.has(p.id));

  return {
    ...acts,
    picking,
    chosen,
    layer: (
      <>
        {picking && (
          <ChoosingBar
            picked={picked}
            canDelete={picked.length > 0 && picked.every((p) => p.uploaderId === me?.user.id || opts.isHost?.(p))}
            all={picked.length === photos.length}
            onAll={() => setChosen(new Set(photos.map((p) => p.id)))}
            onStop={stopPicking}
          />
        )}
        <Viewer
          open={Boolean(view) && index >= 0}
          photos={photos}
          index={Math.max(0, index)}
          from={view?.from ?? null}
          total={opts.total}
          onIndex={(i) => setView((v) => (v && photos[i] ? { ...v, id: photos[i]!.id, index: i } : v))}
          onClose={() => setView(null)}
          onNeedMore={opts.onNeedMore}
        />
      </>
    ),
  };
}

function ChoosingBar({ picked, canDelete, all, onAll, onStop }: { picked: Photo[]; canDelete: boolean; all: boolean; onAll: () => void; onStop: () => void }) {
  const { favorite, download, remove, confirmDelete } = usePhotoActions();
  const ids = picked.map((p) => p.id);
  const none = ids.length === 0;
  const loved = !none && picked.every((p) => p.favorite);
  const tooMany = ids.length > ZIP_MAX;
  const words = none ? "Tap the ones you want" : `${num(ids.length)} chosen`;
  return (
    <div
      className="selb in1"
      role="toolbar"
      aria-label="Chosen photos"
      onKeyDown={(e) => {
        if (e.key === "Escape") onStop();
      }}
    >
      <b className="num wid" role="status" style={{ padding: "0 10px 0 16px", fontSize: 16 }}>
        {words}
      </b>
      {!all && (
        <button type="button" className="wid" onClick={onAll}>
          Choose all
        </button>
      )}
      <span className="wid" style={{ width: 1, height: 28, background: "color-mix(in srgb, currentColor 30%, transparent)" }} />
      <button type="button" disabled={none || favorite.isPending} onClick={() => favorite.mutate({ ids, value: !loved })}>
        <Ic n="heart" s={20} style={loved ? { fill: "currentColor" } : undefined} />
        {loved ? "Remove heart" : "Favourite"}
      </button>
      <button type="button" disabled={none || tooMany} title={tooMany ? `Up to ${ZIP_MAX} at a time` : undefined} onClick={() => download(ids)}>
        <Ic n="save" s={20} />
        {tooMany ? `Up to ${ZIP_MAX}` : "Save as zip"}
      </button>
      {canDelete && (
        <button type="button" disabled={remove.isPending} onClick={() => confirmDelete(ids, onStop)}>
          <Ic n="trash" s={20} />
          Delete
        </button>
      )}
      <button type="button" onClick={onStop} aria-label={`Stop choosing${none ? "" : `, ${plural(ids.length, "photo")} chosen`}`}>
        <Ic n="x" s={20} />
        <span className="nar num">{none ? "Stop" : ids.length}</span>
      </button>
    </div>
  );
}

// ─── The rows ────────────────────────────────────────────────────────────

interface TileProps {
  photo: Photo;
  style?: CSSProperties;
  g: Pick<Gallery, "tap" | "toggle" | "hold" | "heart">;
  picking: boolean;
  on: boolean;
  /** Just arrived: it develops, like an instant print. */
  fresh?: number | false;
  badge?: ReactNode;
}

const Tile = memo(function Tile({ photo: p, style, g, picking, on, fresh, badge }: TileProps) {
  const timer = useRef<number | undefined>(undefined);
  const held = useRef(false);
  const touch = useRef(false);
  const [broken, setBroken] = useState<string | null>(null);
  const src = photoSrc(p);
  const label = photoAlt(p);
  const stop = () => window.clearTimeout(timer.current);
  return (
    <div className={cx("wt", on && "on", picking && "pk")} style={style}>
      <button
        type="button"
        className="op"
        aria-label={picking ? `${on ? "Take out" : "Choose"}: ${label}` : `Open: ${label}`}
        aria-pressed={picking ? on : undefined}
        onPointerDown={(e) => {
          held.current = false;
          touch.current = e.pointerType !== "mouse";
          if (picking || !touch.current) return;
          timer.current = window.setTimeout(() => {
            held.current = true;
            g.hold(p);
          }, 450);
        }}
        onPointerUp={stop}
        onPointerCancel={stop}
        onPointerLeave={stop}
        // A long touch means "choose", not the browser's picture menu.
        onContextMenu={(e) => touch.current && e.preventDefault()}
        onClick={(e) => {
          if (held.current) held.current = false;
          else g.tap(p, e.currentTarget, e.shiftKey);
        }}
      >
        {src && broken !== src ? (
          <img
            src={src}
            alt=""
            loading="lazy"
            decoding="async"
            draggable={false}
            className={fresh !== undefined && fresh !== false ? "dev" : undefined}
            style={fresh ? { animationDelay: `${fresh}ms` } : undefined}
            onError={() => setBroken(src)}
          />
        ) : (
          <span className="flex h-full w-full items-center justify-center" style={{ color: "var(--sub)" }}>
            <Ic n={p.mediaType === "video" ? "video" : "pic"} s={30} />
          </span>
        )}
      </button>
      <button type="button" className="tkb" aria-label={on ? "Take this one out" : "Choose this one"} aria-pressed={on} tabIndex={picking ? -1 : 0} onClick={(e) => g.toggle(p, e.shiftKey)}>
        <span className={cx("tick", on && "on")}>
          <Ic n="check" s={15} w={3.2} />
        </span>
      </button>
      <button type="button" className={cx("hb", p.favorite && "on")} aria-label={p.favorite ? "Remove from favourites" : "Add to favourites"} aria-pressed={p.favorite} onClick={() => g.heart(p)}>
        <Ic n="heart" s={22} />
      </button>
      {p.mediaType === "video" && (
        <span className="vt num">
          <Ic n="play" s={12} style={{ fill: "currentColor" }} />
          {formatDuration(p.durationMs) || "Video"}
        </span>
      )}
      {badge && <span className="whose">{badge}</span>}
    </div>
  );
});

/** Photos in full rows across whatever width there is. */
export function PhotoRows({
  photos,
  g,
  target = [292, 196],
  isNew,
  maxRows,
  label = "Photos",
}: {
  photos: Photo[];
  g: Gallery;
  /** How tall a row would like to be: wide screens, phones. */
  target?: [number, number];
  isNew?: (p: Photo) => boolean;
  maxRows?: number;
  label?: string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const phone = typeof window !== "undefined" && window.innerWidth <= 900;
  const gap = phone ? 4 : 6;
  const rows = useMemo(() => layRows(photos, width, phone ? target[1] : target[0], gap).slice(0, maxRows), [photos, width, phone, target[0], target[1], gap, maxRows]); // eslint-disable-line react-hooks/exhaustive-deps
  let fresh = 0;
  const tile = (p: Photo, style?: CSSProperties) => (
    <Tile key={p.id} photo={p} style={style} g={g} picking={g.picking} on={g.chosen.has(p.id)} fresh={isNew?.(p) ? 80 + Math.min(fresh++, 12) * 140 : false} />
  );
  return (
    <div ref={ref} role="group" aria-label={label}>
      {rows.map((r) => (
        <div key={r.cells[0]!.photos[0]!.id} className="jr" style={{ height: r.height, maxWidth: r.width ?? undefined, containIntrinsicHeight: r.height }}>
          {r.cells.map((c) =>
            c.photos.length === 1 ? (
              tile(c.photos[0]!, { flex: `${c.a} 1 0` })
            ) : (
              <div key={c.photos[0]!.id} className="jk" style={{ flex: `${c.a} 1 0` }}>
                {c.photos.map((p) => tile(p, { flex: `${p.width && p.height ? p.height / p.width : 1} 1 0` }))}
              </div>
            ),
          )}
        </div>
      ))}
    </div>
  );
}

/** Quiet blocks in the shape of photo rows, while they load. */
export function RowsWaiting({ rows = 2, height = 220 }: { rows?: number; height?: number }) {
  return (
    <div role="status" aria-label="Loading photos">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="jr" style={{ height }}>
          {(i % 2 ? [1.5, 0.75, 1.3, 1] : [0.8, 1.5, 1, 1.4]).map((a, k) => (
            <div key={k} className="ghost" style={{ flex: `${a} 1 0`, borderRadius: 12 }} />
          ))}
        </div>
      ))}
    </div>
  );
}
