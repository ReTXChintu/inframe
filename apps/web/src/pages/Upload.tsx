import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { firstName, formatBytes, num, plural, PROVIDER_LABEL, PROVIDER_SHORT, ROLL, rollLine, rollProgress, shortDates, When } from "@/lib/format";
import { useEvent, useEvents } from "@/lib/queries";
import { allowanceLeft, type EventDetail, type EventSummary, type GuestAllowance } from "@/lib/types";
import { addFiles, cancelQueued, clearFinished, fileKey, findDuplicates, isSafe, isSending, isVideoFile, leaveOut, previewable, retry, useUploads, type UploadItem } from "@/lib/uploads";
import { errorMessage, useFeedback } from "@/components/feedback";
import { PaintedPrints, KIND_SCENES, Scene } from "@/components/Painted";
import { useWidth } from "@/components/Photos";
import { noStorageLine } from "@/components/Trippin";
import { BackLink, Button, Chip, Choices, cx, Empty, ErrorNote, Ic, KIND_ICON, LinkButton, Note, Pic, Tag, useTitle, Waiting } from "@/components/ui";

const ACCEPT = "image/*,video/*,.heic,.heif";
const isImage = (f: File) => f.type.startsWith("image/") || /\.(heic|heif|jpe?g|png|webp|gif|avif|tiff?|bmp|dng)$/i.test(f.name);
const isMedia = (f: File) => isImage(f) || isVideoFile(f);
/** More than this many little pictures at once is only a burden: the rest are counted. */
const TILES = 180;

/** What a guest may still add to this event, from the event's per-guest limit. */
export function allowanceText(allowance: GuestAllowance) {
  const left = allowanceLeft(allowance);
  if (!left.limited) return null;
  if (left.exhausted) return "You've reached what this event allows each guest to add.";
  return `You can add ${[left.items !== null && plural(left.items, "more file"), left.bytes !== null && `${formatBytes(left.bytes)} more`].filter(Boolean).join(", ")}.`;
}

const placeOf = (e: EventDetail) => (e.isOwner ? (e.storage.provider ? `your ${PROVIDER_LABEL[e.storage.provider]}` : "your storage") : `${firstName(e.owner.name)}'s storage`);
const safeOf = (e: EventDetail) => (e.isOwner ? `Safe in ${e.storage.provider ? PROVIDER_SHORT[e.storage.provider] : "storage"}` : `Safe with ${firstName(e.owner.name)}`);

export function UploadPage() {
  const { id } = useParams();
  const { data: event, isLoading, error } = useEvent(id);
  const items = useUploads(id ?? "");
  const [files, setFiles] = useState<File[]>([]);
  const [again, setAgain] = useState(false);
  useTitle(event ? `Add photos, ${event.name}` : "Add photos");

  if (isLoading) return <Waiting heights={[60, 330]} label="Loading the event" />;
  if (!event) {
    return (
      <Empty icon="alert" title="This event isn't here" action={<LinkButton to="/">Go to your events</LinkButton>}>
        {error ? errorMessage(error) : "It may have been deleted, or you're not in it any more."}
      </Empty>
    );
  }
  if (!event.can.upload && items.length === 0) {
    const noPlace = !event.storage.connected;
    return (
      <Empty
        icon={noPlace ? "folder" : "lock"}
        title={noPlace ? "No place for photos yet" : "Only the hosts add photos here"}
        action={
          <>
            {noPlace && event.isOwner && <LinkButton to={`/events/${event.id}/settings?connect=1#storage`}>Pick a place</LinkButton>}
            <LinkButton to={`/events/${event.id}`} kind="soft">
              Back to the event
            </LinkButton>
          </>
        }
      >
        {noPlace ? noStorageLine(event.isOwner, firstName(event.owner.name)) : "You can still look, and save the ones you like."}
      </Empty>
    );
  }
  const choosing = event.can.upload && (items.length === 0 || again || files.length > 0);
  return choosing ? (
    <Choose
      event={event}
      files={files}
      setFiles={setFiles}
      going={items}
      onBack={() => {
        setFiles([]);
        setAgain(false);
      }}
      onGo={(list, folderId) => {
        clearFinished(event.id);
        addFiles(event.id, list, folderId);
        setFiles([]);
        setAgain(false);
        window.scrollTo({ top: 0 });
      }}
    />
  ) : (
    <Progress event={event} items={items} onAgain={() => setAgain(true)} />
  );
}

// ─── Choosing ────────────────────────────────────────────────────────────
function Choose({ event, files, setFiles, going, onBack, onGo }: { event: EventDetail; files: File[]; setFiles: (f: File[] | ((f: File[]) => File[])) => void; going: UploadItem[]; onBack: () => void; onGo: (files: File[], folderId: string | null) => void }) {
  const { toast } = useFeedback();
  const [params] = useSearchParams();
  const input = useRef<HTMLInputElement>(null);
  const depth = useRef(0);
  const [over, setOver] = useState(false);
  const [folder, setFolder] = useState(() => params.get("album") ?? "");
  const [dupes, setDupes] = useState<Set<string>>(() => new Set());
  const [checking, setChecking] = useState(false);
  const [anyway, setAnyway] = useState(false);
  const albums = event.can.viewAll ? event.folders : [];
  const folderId = albums.some((f) => f.id === folder) ? folder : "";

  // Same name, size and date as something already in the event is most likely the same file.
  useEffect(() => {
    if (!files.length) return setDupes(new Set());
    let gone = false;
    setChecking(true);
    findDuplicates(event.id, files)
      .then((keys) => !gone && setDupes(keys))
      .catch((err) => !gone && toast(errorMessage(err), "error"))
      .finally(() => !gone && setChecking(false));
    return () => {
      gone = true;
    };
  }, [event.id, files, toast]);

  const take = (list: FileList | null) => {
    const all = [...(list ?? [])];
    const media = all.filter(isMedia);
    if (media.length < all.length) toast(`${plural(all.length - media.length, "file")} left out: not a photo or a video.`, "info");
    if (!media.length) return;
    setFiles((now) => {
      const have = new Set(now.map(fileKey));
      return [...now, ...media.filter((f) => !have.has(fileKey(f)) && have.add(fileKey(f)))];
    });
  };
  const drag = {
    onDragEnter: (e: DragEvent) => {
      e.preventDefault();
      depth.current++;
      setOver(true);
    },
    onDragOver: (e: DragEvent) => e.preventDefault(),
    onDragLeave: () => {
      if (--depth.current <= 0) setOver(false);
    },
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      depth.current = 0;
      setOver(false);
      take(e.dataTransfer.files);
    },
  };

  const same = files.filter((f) => dupes.has(fileKey(f)));
  const sent = anyway ? files : files.filter((f) => !dupes.has(fileKey(f)));
  const bytes = sent.reduce((n, f) => n + f.size, 0);
  const left = event.guestAllowance ? allowanceLeft(event.guestAllowance) : null;
  const tooMany =
    !left?.limited || !sent.length
      ? null
      : left.exhausted
        ? "You've reached what this event allows each guest to add."
        : left.items !== null && sent.length > left.items
          ? `You can add ${plural(left.items, "more file")} here. Take ${num(sent.length - left.items)} out.`
          : left.bytes !== null && bytes > left.bytes
            ? `You have ${formatBytes(left.bytes)} left here, and these come to ${formatBytes(bytes)}. Take some out.`
            : null;
  const count = event.counts.all ?? 0;

  return (
    // The whole page takes a drop: nobody should have to aim.
    <div className="adg in1" style={{ minHeight: "60vh" }} {...drag}>
      <div className="col" style={{ gap: 22 }}>
        <div className="col" style={{ gap: 2 }}>
          <BackLink to={`/events/${event.id}`} label={event.name} />
          <h1 className="bigt page">Add photos</h1>
        </div>
        {going.length > 0 && (
          <Note
            icon="up"
            action={
              <Button kind="soft" size="sm" onClick={onBack} style={{ background: "var(--card)" }}>
                See how it's going
              </Button>
            }
          >
            {going.some(isSending) ? `${plural(going.filter(isSending).length, "file")} still on the way. These go after them.` : "Your last ones are in."}
          </Note>
        )}
        {left?.exhausted ? (
          <Note icon="info" title={allowanceText(event.guestAllowance!)}>
            The host sets how much each guest can add. Ask them if you have more to share.
          </Note>
        ) : (
          <label className={cx("drop0", over && "over")}>
            <span className="relative block" style={{ width: 190, height: 128 }} aria-hidden>
              <PaintedPrints
                still
                scenes={KIND_SCENES[event.kind]}
                spots={[
                  { x: 3, y: 12, w: 43, r: -12 },
                  { x: 54, y: 11, w: 43, r: 11 },
                  { x: 26, y: 1, w: 48, r: -1 },
                ]}
              />
            </span>
            <b className="h" style={{ fontSize: 27 }}>
              {over ? "Let go to add them" : "Drop photos and videos here"}
            </b>
            <span className="sub" style={{ fontSize: 14.5 }}>
              JPG, PNG, HEIC, MP4, MOV and more. As many as you like.
            </span>
            <span className="btn" style={{ marginTop: 8 }}>
              Choose from this device
            </span>
            <input
              ref={input}
              type="file"
              accept={ACCEPT}
              multiple
              className="sr-only"
              aria-label="Choose photos and videos"
              onChange={(e) => {
                take(e.currentTarget.files);
                e.currentTarget.value = "";
              }}
            />
          </label>
        )}
        {event.guestAllowance && !left?.exhausted && allowanceText(event.guestAllowance) && (
          <p className="sub num" style={{ fontSize: 14 }}>
            {allowanceText(event.guestAllowance)}
          </p>
        )}
        {albums.length > 0 && (
          <div className="col" style={{ gap: 8 }}>
            <b className="h" style={{ fontSize: 20 }}>
              Which album?
            </b>
            <Choices label="Which album?" value={folderId} onChange={setFolder} options={[{ value: "", label: "None" }, ...albums.map((f) => ({ value: f.id, label: f.name }))]} />
          </div>
        )}
        <WhichEvent now={event} />
      </div>

      <div className="col" style={{ gap: 16 }}>
        {files.length === 0 ? (
          <>
            <section className="col" style={{ gap: 18, background: "var(--hero)", color: "var(--ht)", borderRadius: 32, padding: "clamp(22px, 2.6vw, 32px)" }}>
              <h2 className="h" style={{ fontSize: 32 }}>
                What happens next
              </h2>
              <ol className="steps4">
                {[
                  ["Sending", "On its way from this device"],
                  [safeOf(event), "The full-size file is in the folder"],
                  ["Looking for faces", "So people find themselves"],
                  ["Done", event.settings.guestsSeeAll ? "Everyone in the event can see it" : "The hosts see it, and everyone who's in it"],
                ].map(([t, s], i) => (
                  <li key={t} className="row" style={{ gap: 16, alignItems: "flex-start" }}>
                    <span className="h num" style={{ fontSize: 54, lineHeight: 0.8, minWidth: 36 }} aria-hidden>
                      {i + 1}
                    </span>
                    <span className="col" style={{ gap: 2 }}>
                      <b style={{ fontSize: 17 }}>{t}</b>
                      <span style={{ color: "var(--hs)" }}>{s}</span>
                    </span>
                  </li>
                ))}
              </ol>
            </section>
            <div className="wid relative overflow-hidden" style={{ minHeight: 300, borderRadius: 32 }}>
              {event.coverLargeUrl || event.coverUrl ? (
                <Pic src={event.coverLargeUrl ?? event.coverUrl} className="absolute inset-0" />
              ) : (
                <span className="absolute inset-0">
                  <Scene n={KIND_SCENES[event.kind][0]!} />
                </span>
              )}
              <span className="absolute inset-0" style={{ background: "linear-gradient(transparent 40%, rgba(14,5,8,.8))" }} />
              <b className="h absolute" style={{ left: 24, right: 24, bottom: 20, color: "#ffffff", fontSize: 24 }}>
                {event.counts.all === null ? `Yours join the ones already in ${event.name}` : count > 0 ? `Yours join the ${num(count)} already in ${event.name}` : `Yours will be the first in ${event.name}`}
              </b>
            </div>
          </>
        ) : (
          <>
            <div className="row sb wrap" style={{ minHeight: 60 }}>
              <span className="col" style={{ gap: 1 }}>
                <h2 className="h num" style={{ fontSize: 30 }} role="status">
                  {plural(files.length, "file")} chosen
                </h2>
                <span className="sub" style={{ fontSize: 14 }}>
                  They go to {placeOf(event)} at full size, {formatBytes(bytes)} in all.
                </span>
              </span>
              <button type="button" className="lk" onClick={() => setFiles([])}>
                Take all out
              </button>
            </div>
            {same.length > 0 && (
              <div className="row wrap in1" style={{ background: "var(--a)", color: "var(--at)", borderRadius: 22, padding: "12px 12px 12px 20px", gap: 12 }} role="status">
                <span className="grow" style={{ minWidth: 220 }}>
                  <b className="num" style={{ fontSize: 16 }}>
                    {num(same.length)} {same.length === 1 ? "is" : "are"} already in {event.name}
                  </b>
                  <br />
                  {anyway ? "They will be added again." : "Same name, size and date. We skip them."}
                </span>
                <Button kind="sky" size="sm" onClick={() => setAnyway(!anyway)}>
                  {anyway ? "Skip them" : "Add them anyway"}
                </Button>
              </div>
            )}
            {tooMany && <ErrorNote>{tooMany}</ErrorNote>}
            <Chosen files={files} dupes={dupes} anyway={anyway} onOut={(f) => setFiles((l) => l.filter((x) => x !== f))} />
            <div className="row wrap ugo">
              <span className="sub grow">Press a photo to take it out.</span>
              <Chip icon="plus" onClick={() => input.current?.click()}>
                More files
              </Chip>
              <Button size="tall" loading={checking} disabled={!sent.length || Boolean(tooMany)} onClick={() => onGo(sent, folderId || null)}>
                {checking ? "Checking" : sent.length ? `Add ${plural(sent.length, "file")}` : "Nothing new to add"}
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/** The chosen ones, as small pictures; a press takes one out. */
function Chosen({ files, dupes, anyway, onOut }: { files: File[]; dupes: Set<string>; anyway: boolean; onOut: (f: File) => void }) {
  const urls = useRef(new Map<File, string>());
  const shown = files.slice(0, TILES);
  const src = (f: File) => {
    if (!previewable(f)) return null;
    let u = urls.current.get(f);
    if (!u) urls.current.set(f, (u = URL.createObjectURL(f)));
    return u;
  };
  useEffect(() => {
    const keep = new Set(files);
    for (const [f, u] of urls.current)
      if (!keep.has(f)) {
        URL.revokeObjectURL(u);
        urls.current.delete(f);
      }
  }, [files]);
  useEffect(() => {
    const all = urls.current;
    return () => {
      for (const u of all.values()) URL.revokeObjectURL(u);
      all.clear();
    };
  }, []);
  return (
    <div className="ugr">
      {shown.map((f) => {
        const dup = dupes.has(fileKey(f));
        const u = src(f);
        const video = isVideoFile(f);
        return (
          <button key={fileKey(f)} type="button" title={`${f.name}, ${formatBytes(f.size)}`} aria-label={`Take out ${f.name}${dup ? ", already here" : ""}`} onClick={() => onOut(f)} style={{ position: "relative", aspectRatio: 1, borderRadius: 12, overflow: "hidden", background: "var(--soft)" }}>
            <span className="absolute inset-0" style={{ opacity: dup && !anyway ? 0.4 : 1 }}>
              {u ? (
                <Pic src={u} className="h-full" />
              ) : (
                <span className="col h-full" style={{ alignItems: "center", justifyContent: "center", gap: 4, padding: 8, color: "var(--sub)" }}>
                  <Ic n={video ? "video" : "pic"} s={26} />
                  <span className="el" style={{ fontSize: 11.5, maxWidth: "100%" }}>
                    {f.name}
                  </span>
                </span>
              )}
            </span>
            {dup && (
              <span className="absolute" style={{ left: 5, right: 5, bottom: 5, background: "var(--ink)", color: "var(--bg)", borderRadius: 8, padding: "3px 4px", fontSize: 11.5, fontWeight: 700, textAlign: "center" }}>
                Already here
              </span>
            )}
          </button>
        );
      })}
      {files.length > shown.length && (
        <span className="h num flex items-center justify-center" style={{ aspectRatio: 1, borderRadius: 12, background: "var(--soft)", fontSize: 20 }}>
          +{num(files.length - shown.length)}
        </span>
      )}
    </div>
  );
}

/** The other events you could be adding to: what's chosen comes along. */
function WhichEvent({ now }: { now: EventDetail }) {
  const { data } = useEvents();
  const [all, setAll] = useState(false);
  const order = (e: EventSummary) => (e.id === now.id ? 0 : new When(e).phase === "live" ? 1 : 2);
  const list = (data ?? [])
    .filter((e) => e.id === now.id || !e.storagePending || e.role === "owner")
    .sort((a, b) => order(a) - order(b) || (b.startsOn ?? b.createdAt).localeCompare(a.startsOn ?? a.createdAt));
  if (list.length < 2) return null;
  const shown = all ? list : list.slice(0, 6);
  return (
    <nav className="col" style={{ gap: 10 }} aria-label="Which event?">
      <b className="h" style={{ fontSize: 20 }}>
        Which event?
      </b>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 230px), 1fr))", gap: 10 }}>
        {shown.map((e) => {
          const on = e.id === now.id;
          return (
            <Link
              key={e.id}
              to={e.storagePending ? `/events/${e.id}/settings?connect=1#storage` : `/events/${e.id}/upload`}
              replace={!e.storagePending}
              aria-current={on ? "true" : undefined}
              className="row"
              style={{ minHeight: 68, borderRadius: 18, padding: 8, background: "var(--card)", border: `2px solid ${on ? "var(--p)" : "var(--line)"}`, minWidth: 0 }}
            >
              <span className="flex flex-none items-center justify-center overflow-hidden" style={{ width: 48, height: 48, borderRadius: 12, color: "var(--at)", background: "var(--a)" }}>
                {e.coverUrl ? <Pic src={e.coverUrl} style={{ width: 48, height: 48 }} /> : <Ic n={KIND_ICON[e.kind]} s={24} />}
              </span>
              <span className="col grow" style={{ gap: 0 }}>
                <b className="el">{e.name}</b>
                <span className="sub el">{e.storagePending ? "Needs a place for photos" : new When(e).phase === "live" ? "Happening now" : (shortDates(e.startsOn, e.endsOn) ?? "No dates yet")}</span>
              </span>
            </Link>
          );
        })}
      </div>
      {list.length > shown.length && (
        <button type="button" className="lk self-start num" onClick={() => setAll(true)}>
          All {num(list.length)} events
        </button>
      )}
    </nav>
  );
}

// ─── On the way ──────────────────────────────────────────────────────────
type Step = "next" | "sending" | "got" | "safe" | "faces" | "done" | "bad";
const stepOf = (x: UploadItem): Step =>
  ({ queued: "next", uploading: "sending", received: "got", storing: "got", processing: "safe", "finding-faces": x.isVideo ? "safe" : "faces", done: "done", failed: "bad" }) [x.stage] as Step;
/** How developed the print is at each step. */
const LOOK: Record<Step, string> = {
  next: "saturate(0) brightness(1.5) contrast(.45) opacity(.45)",
  sending: "saturate(.1) brightness(1.45) contrast(.55)",
  got: "saturate(.45) brightness(1.2) contrast(.8)",
  safe: "saturate(.6) brightness(1.12) contrast(.88)",
  faces: "saturate(.75) brightness(1.08) contrast(.92)",
  done: "none",
  bad: "saturate(.1) brightness(.6)",
};

function Progress({ event, items, onAgain }: { event: EventDetail; items: UploadItem[]; onAgain: () => void }) {
  const navigate = useNavigate();
  const { toast } = useFeedback();
  const total = items.length;
  const sending = items.filter(isSending);
  const safe = items.filter(isSafe);
  const bad = items.filter((x) => x.stage === "failed");
  // Kept, but nobody was looked for in them.
  const unread = items.filter((x) => x.stage === "done" && x.error);
  const looking = items.filter((x) => isSafe(x) && x.stage !== "done" && !x.isVideo).length;
  const mine = items.filter((x) => x.matchCount > 0).length;
  const busy = sending.length > 0;
  const waiting = items.filter((x) => x.stage === "queued").length;
  const seeTo = `/events/${event.id}${event.can.viewAll ? "" : "?view=uploads"}`;
  const inIt = mine > 0 && `You or your family are in ${num(mine)}${busy ? " so far" : " of them"}.`;

  return (
    <div className="col in1" style={{ gap: 24 }}>
      <div className="row sb wrap" style={{ alignItems: "flex-end", gap: "14px 30px" }}>
        <div className="col" style={{ gap: 6 }}>
          <b style={{ color: "var(--pk)" }}>{busy ? `Adding to ${event.name}` : event.name}</b>
          {busy ? (
            <>
              <h1 className="bigt num">
                <span role="status">
                  {num(safe.length)} of {num(total)}
                </span>
              </h1>
              <p style={{ fontSize: 17, color: "var(--sub)" }}>{inIt || (event.settings.guestsSeeAll ? "Everyone sees them as they land." : "They land one by one.")}</p>
            </>
          ) : (
            <>
              <h1 className="bigt num big" role="status">
                {bad.length > 0 ? `${num(safe.length)} added. ${num(bad.length)} didn't go.` : `${num(safe.length)} added. ${rollLine(safe.length)}`}
              </h1>
              <p style={{ fontSize: 17, color: "var(--sub)" }}>
                {[inIt, looking > 0 ? `Still looking for faces in ${num(looking)}.` : event.settings.guestsSeeAll && safe.length > 0 && `Everyone in ${event.name} can see them now.`].filter(Boolean).join(" ")}
              </p>
            </>
          )}
        </div>
        <div className="row wrap">
          <Button kind="soft" icon="plus" onClick={onAgain}>
            Add more
          </Button>
          {busy ? (
            <>
              {waiting > 0 && (
                <Button
                  kind="soft"
                  onClick={() => {
                    cancelQueued(event.id);
                    toast(safe.length ? "Stopped. What was already sent stays." : "Stopped.");
                  }}
                >
                  Stop the rest
                </Button>
              )}
              <LinkButton to={`/events/${event.id}`}>Carry on looking around</LinkButton>
            </>
          ) : (
            <Button
              size="tall"
              onClick={() => {
                if (!bad.length) clearFinished(event.id);
                navigate(seeTo);
              }}
            >
              See them
            </Button>
          )}
        </div>
      </div>

      <Film items={items} safeWord={safeOf(event)} />

      {bad.length + unread.length > 0 && (
        <section className="col" style={{ gap: 12 }}>
          <div className="row sb wrap">
            <h2 className="h2">{bad.length === 0 ? "Added, but we couldn't look for faces" : bad.length === 1 ? "This one needs another go" : "These need another go"}</h2>
            <div className="row wrap">
              {bad.length > 0 && !busy && (
                <button
                  type="button"
                  className="lk"
                  onClick={() => {
                    leaveOut(bad.map((x) => x.key));
                    toast(`Left out. ${bad.length === 1 ? "It stays" : "They stay"} on this device.`);
                  }}
                >
                  {bad.length === 1 ? "Leave it out" : "Leave them out"}
                </button>
              )}
              {bad.length + unread.length > 1 && (
                <Button size="sm" icon="again" onClick={() => [...bad, ...unread].forEach((x) => retry(x.key))}>
                  {bad.length + unread.length === 2 ? "Try both again" : `Try all ${num(bad.length + unread.length)} again`}
                </Button>
              )}
            </div>
          </div>
          <div className="failg">
            {[...bad, ...unread].slice(0, 60).map((x) => (
              <div key={x.key} className="card row" style={{ gap: 14, padding: "12px 18px 12px 12px", minHeight: 92 }}>
                <span className="flex flex-none items-center justify-center overflow-hidden" style={{ width: 68, height: 68, borderRadius: 14, background: "var(--soft)", color: "var(--sub)" }}>
                  {x.previewUrl ? <Pic src={x.previewUrl} style={{ width: 68, height: 68 }} /> : <Ic n={x.isVideo ? "video" : "pic"} s={26} />}
                </span>
                <span className="col grow" style={{ gap: 0 }}>
                  <b className="el" style={{ fontSize: 15 }}>
                    {x.file.name}
                  </b>
                  <span className="sub" style={{ overflowWrap: "anywhere" }}>
                    {x.stage === "failed" ? x.error : `It's in the album. ${x.error}`}
                  </span>
                </span>
                <Button kind="soft" size="sm" aria-label={`Try ${x.file.name} again`} onClick={() => retry(x.key)}>
                  Try again
                </Button>
              </div>
            ))}
          </div>
        </section>
      )}

      <Roll items={safe} />
      {busy && (
        <Note icon="info">Keep this tab open until everything is sent. You can look around InFrame while it works.</Note>
      )}
    </div>
  );
}

/** The batch as a strip of film: each frame develops as it lands. */
function Film({ items, safeWord }: { items: UploadItem[]; safeWord: string }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const phone = width <= 900;
  const fw = phone ? 168 : 280;
  const fh = phone ? 180 : 310;
  const n = items.length;
  const first = items.findIndex(isSending);
  const fits = n * fw <= width;
  const mid = first < 0 ? n - width / fw / 2 - 0.44 : Math.min(n - 1, first);
  const x = fits ? (width - n * fw + 12) / 2 : first < 0 ? width - 16 - n * fw : Math.min(16, Math.max(width - 16 - n * fw, width / 2 - fw / 2 - mid * fw));
  const span = Math.ceil(width / fw) + 2;
  const at = fits ? 0 : Math.max(0, Math.floor(-x / fw) - 1);
  const words: Record<Step, string> = { next: "Next up", sending: "Sending", got: "Got it, saving", safe: safeWord, faces: "Looking for faces", done: "Done", bad: "Didn't go" };
  return (
    <div ref={ref} className="film" aria-hidden>
      <span className="sp" style={{ top: 9 }} />
      <span className="sp" style={{ bottom: 9 }} />
      <div style={{ position: "absolute", top: 34, left: 0, transform: `translateX(${Math.round(x)}px)`, transition: "transform .5s cubic-bezier(.3,.9,.4,1)" }}>
        {items.slice(at, at + span).map((f, i) => {
          const step = stepOf(f);
          return (
            <div key={f.key} style={{ position: "absolute", left: (at + i) * fw, top: 0, width: fw - 12 }}>
              <span className="pic" style={{ width: "100%", height: fh, borderRadius: 10, background: "#2a1a1f", color: "#c9aeb6" }}>
                {f.previewUrl ? (
                  <img src={f.previewUrl} alt="" decoding="async" style={{ filter: LOOK[step], transition: "filter .6s" }} />
                ) : (
                  <span className="col h-full" style={{ alignItems: "center", justifyContent: "center", padding: 14 }}>
                    <Ic n={f.isVideo ? "video" : "pic"} s={38} />
                    <span className="el" style={{ maxWidth: "100%", fontSize: 13 }}>
                      {f.file.name}
                    </span>
                  </span>
                )}
                {step === "faces" && (
                  <svg viewBox="0 0 128 128" className="breathe" style={{ position: "absolute", left: "25%", top: "26%", width: "50%", height: "48%", fill: "none", stroke: "#ffffff", strokeWidth: 5, strokeLinecap: "round" }}>
                    <path d="M3 30V17A14 14 0 0 1 17 3h13M98 3h13a14 14 0 0 1 14 14v13M125 98v13a14 14 0 0 1-14 14H98M30 125H17a14 14 0 0 1-14-14V98" />
                  </svg>
                )}
                {step === "done" && f.matchCount > 0 && (
                  <span className="pop absolute" style={{ left: 9, bottom: 9 }}>
                    <Tag>Found someone</Tag>
                  </span>
                )}
                {step === "sending" && (
                  <span style={{ position: "absolute", left: 10, right: 10, bottom: 10, height: 6, borderRadius: 9, background: "rgba(255,255,255,.3)", overflow: "hidden" }}>
                    <i className="block h-full" style={{ width: `${Math.round(f.progress * 100)}%`, background: "#ffffff", borderRadius: 9, transition: "width .3s" }} />
                  </span>
                )}
              </span>
              <span className="num" style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 5, paddingTop: 7, fontSize: 13.5, fontWeight: 700, whiteSpace: "nowrap", color: step === "bad" ? "#ffb3c6" : step === "done" ? "#8fe3b8" : step === "next" ? "#c9aeb6" : "#ffffff" }}>
                {step === "done" && <Ic n="check" s={15} w={3} />}
                {step === "sending" && f.progress > 0.02 ? `Sending ${Math.round(f.progress * 100)}%` : words[step]}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** A roll of film is 36 photos: how far along this one is. */
function Roll({ items }: { items: UploadItem[] }) {
  const n = items.length;
  const from = n > 0 && n % ROLL === 0 ? n - ROLL : n - (n % ROLL);
  const now = useMemo(() => items.slice(from), [items, from]);
  return (
    <section className="col" style={{ gap: 12 }}>
      <div className="row sb wrap">
        <h2 className="h" style={{ fontSize: 22 }}>
          The roll
        </h2>
        <b className="num">{rollProgress(n)}</b>
      </div>
      <div className="pcks" aria-hidden>
        {Array.from({ length: ROLL }, (_, i) => {
          const x = now[i];
          return (
            <span key={x?.key ?? i} className="flex items-center justify-center" style={{ aspectRatio: 1, borderRadius: 9, overflow: "hidden", background: x && !x.previewUrl ? "var(--a)" : "var(--soft)", color: "var(--at)" }}>
              {x?.previewUrl ? <img className="dev" src={x.previewUrl} alt="" loading="lazy" decoding="async" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : x && <Ic n={x.isVideo ? "video" : "pic"} s={18} />}
            </span>
          );
        })}
      </div>
    </section>
  );
}
