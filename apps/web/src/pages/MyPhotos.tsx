import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { api } from "@/lib/api";
import { addDays, firstName, isoDay, num, plural, shortDates, today } from "@/lib/format";
import { useFound, useMemories } from "@/lib/queries";
import type { Found, Person, Photo, PhotoPage } from "@/lib/types";
import { errorMessage, useFeedback } from "@/components/feedback";
import { FamilyDrawer, usePeople } from "@/components/Family";
import { usePhotoActions, ZIP_MAX } from "@/components/photoActions";
import { Near, PhotoRows, RowsWaiting, useGallery, usePhotoFeed } from "@/components/Photos";
import { SelfieFlow } from "@/components/SelfieFlow";
import { Avatar, Button, Chip, Choices, Corners, Empty, ErrorNote, Ic, photoSrc, Pic, useTitle, Waiting } from "@/components/ui";

type Order = "events" | "all";

/** The start of yesterday here: someone who looks in the morning gets last night's photos too. */
const yesterday = () => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1).toISOString();
};

/** Every photo you're in, from every event. Or anyone in your family. */
export function MyPhotosPage() {
  const people = usePeople();
  const [params, setParams] = useSearchParams();
  const [selfie, setSelfie] = useState<Person | null>(null);
  const [adding, setAdding] = useState(false);
  const everyone = people.data ?? [];
  const who = everyone.find((p) => p.id === params.get("who")) ?? everyone.find((p) => p.kind === "self") ?? everyone[0];
  const pick = (p: Person) => setParams(p.kind === "self" ? {} : { who: p.id }, { replace: true });
  useTitle(!who || who.kind === "self" ? "Your photos" : `Photos of ${who.name}`);

  if (people.isLoading) return <Waiting heights={[420]} label="Loading your photos" />;
  if (!who) {
    return people.error ? (
      <ErrorNote
        action={
          <Button kind="soft" size="sm" onClick={() => people.refetch()}>
            Try again
          </Button>
        }
      >
        {errorMessage(people.error)}
      </ErrorNote>
    ) : (
      <Empty icon="me" title="No one to look for yet" />
    );
  }

  return (
    <>
      <Of key={who.id} who={who} everyone={everyone} onPick={pick} onAdd={() => setAdding(true)} onSelfie={() => setSelfie(who)} />
      <FamilyDrawer
        person={adding ? "new" : null}
        onClose={() => setAdding(false)}
        onCreated={(p) => {
          setAdding(false);
          pick(p);
          setSelfie(p);
        }}
      />
      <SelfieFlow open={Boolean(selfie)} person={selfie} onClose={() => setSelfie(null)} onSee={() => setSelfie(null)} />
    </>
  );
}

function Of({ who, everyone, onPick, onAdd, onSelfie }: { who: Person; everyone: Person[]; onPick: (p: Person) => void; onAdd: () => void; onSelfie: () => void }) {
  const { toast, confirm } = useFeedback();
  const { download } = usePhotoActions();
  const [since] = useState(yesterday);
  const [order, setOrder] = useState<Order>("events");
  const [saving, setSaving] = useState(false);
  const self = who.kind === "self";
  const name = self ? "you" : firstName(who.name);
  const found = useFound(who.hasSelfie ? who.id : undefined, { each: 8, since });
  const feed = usePhotoFeed(["mine", who.id], who.hasSelfie && order === "all" ? `/api/me/photos?personId=${who.id}` : null);
  const data = found.data;
  const memory = useMemories().data?.find((m) => self && m.mine > 0);

  // What's on the page, in order and once each: what the viewer walks through.
  const shown = useMemo(() => {
    if (order === "all") return feed.photos;
    const seen = new Set<string>();
    return [...(data?.fresh.photos ?? []), ...(data?.events.flatMap((e) => e.photos) ?? [])].filter((p) => !seen.has(p.id) && seen.add(p.id));
  }, [order, feed.photos, data]);
  const g = useGallery(shown, { onNeedMore: () => order === "all" && feed.hasNextPage && !feed.isFetchingNextPage && feed.fetchNextPage(), total: order === "all" ? data?.total : null });

  async function saveAll(total: number) {
    const some = total > ZIP_MAX;
    if (total > 40 && !(await confirm({ title: some ? `Save the newest ${ZIP_MAX}?` : `Save ${num(total)} photos?`, body: some ? `One zip holds up to ${ZIP_MAX}. For the rest, save event by event.` : "All of them at full size, in one zip. Better on Wi-Fi.", confirmLabel: "Save them" }))) return;
    setSaving(true);
    try {
      const ids: string[] = [];
      let cursor: string | null = null;
      do {
        const page: PhotoPage = await api<PhotoPage>(`/api/me/photos?personId=${who.id}&limit=200${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
        ids.push(...page.items.map((p) => p.id));
        cursor = page.nextCursor;
      } while (cursor && ids.length < ZIP_MAX);
      if (ids.length) await download(ids.slice(0, ZIP_MAX));
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setSaving(false);
    }
  }

  const view = self ? "me" : `person:${who.id}`;
  const total = data?.total ?? who.matchCount;
  const most = Math.max(1, ...(data?.events.map((e) => e.count) ?? []));

  return (
    <div className="youg in1">
      <aside className="stk col" style={{ gap: 16 }}>
        <div className="youc col" style={{ background: "var(--hero)", color: "var(--ht)", borderRadius: 30, padding: 22 }}>
          <span className="vf" style={{ width: "100%", aspectRatio: 1, maxWidth: 252 }}>
            <Corners />
            {who.selfieUrl ? <Avatar name={who.name} src={who.selfieUrl} size={100} style={{ width: "82%", height: "82%", fontSize: 74 }} /> : <Ic n="user" style={{ width: "46%", height: "46%" }} w={1.2} />}
          </span>
          <div className="col" style={{ gap: 8 }}>
            {who.hasSelfie && total > 0 ? (
              <>
                <span className="h num youn">{num(total)}</span>
                <h1 className="h" style={{ fontSize: 25 }}>
                  {total === 1 ? "photo" : "photos"} of {name}
                </h1>
              </>
            ) : (
              <h1 className="h" style={{ fontSize: 30, marginTop: 10 }}>
                {self ? "You" : who.name}
              </h1>
            )}
            {data && data.events.length > 0 && (
              <div className="col wid" style={{ gap: 2, marginTop: 8 }}>
                {data.events.slice(0, 5).map((e) => (
                  <Link key={e.id} to={`/events/${e.id}?view=${view}`} className="col" style={{ gap: 5, minHeight: 48, justifyContent: "center" }}>
                    <span className="row sb">
                      <span className="el" style={{ fontWeight: 600 }}>
                        {e.name}
                      </span>
                      <b className="num">{num(e.count)}</b>
                    </span>
                    <span style={{ height: 7, borderRadius: 9, background: "var(--hk)", overflow: "hidden" }}>
                      <i className="block h-full" style={{ width: `${Math.max(4, (e.count / most) * 100)}%`, background: "currentColor", borderRadius: 9, animation: "fill .7s ease-out" }} />
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
        <div className="row whos" role="group" aria-label="Whose photos" style={{ gap: 12, alignItems: "flex-start" }}>
          {everyone.map((p) => {
            const on = p.id === who.id;
            const label = p.kind === "self" ? "You" : firstName(p.name);
            return (
              <button key={p.id} type="button" className="col" aria-pressed={on} onClick={() => onPick(p)} style={{ alignItems: "center", gap: 5, width: 66, flex: "none" }}>
                <span style={{ borderRadius: "50%", padding: 3, border: `3px solid ${on ? "var(--p)" : "transparent"}` }}>
                  <Avatar name={p.name} src={p.selfieUrl} size={52} />
                </span>
                <b className="el" style={{ fontSize: 13, maxWidth: 66, color: on ? "var(--pk)" : "var(--sub)" }}>
                  {label}
                </b>
              </button>
            );
          })}
          <button type="button" className="col" onClick={onAdd} aria-label="Add someone in your family" style={{ alignItems: "center", gap: 5, width: 66, flex: "none" }}>
            <span className="flex items-center justify-center" style={{ borderRadius: "50%", width: 64, height: 64, border: "2px dashed var(--line)", color: "var(--pk)" }}>
              <Ic n="plus" />
            </span>
            <b style={{ fontSize: 13, color: "var(--sub)" }}>Family</b>
          </button>
        </div>
      </aside>

      <div className="col" style={{ gap: 26 }}>
        {!who.hasSelfie ? (
          <Ask
            title={self ? "Show us your face, get your photos" : `Add a photo of ${name}`}
            text={self ? "Take one selfie. InFrame then finds you in every event you join, and keeps looking." : `One clear photo is enough. Then ${name}'s photos show up here from every event.`}
            button={self ? "Take a selfie" : "Add a photo"}
            onClick={onSelfie}
          />
        ) : found.isLoading ? (
          <RowsWaiting rows={3} />
        ) : !data ? (
          <ErrorNote
            action={
              <Button kind="soft" size="sm" onClick={() => found.refetch()}>
                Try again
              </Button>
            }
          >
            {errorMessage(found.error)}
          </ErrorNote>
        ) : data.total === 0 ? (
          <Ask title={`No photos of ${name} yet`} text="We look every time someone adds photos to one of your events." button="Use another photo" onClick={onSelfie} />
        ) : (
          <>
            <div className="row wrap" style={{ gap: 8 }}>
              <Choices<Order>
                label="Order"
                value={order}
                onChange={(v) => {
                  g.stopPicking();
                  setOrder(v);
                }}
                options={[
                  { value: "events", label: "By event" },
                  { value: "all", label: "All together" },
                ]}
              />
              <span className="grow wid" />
              <Chip icon={g.picking ? "x" : "check"} onClick={g.picking ? g.stopPicking : g.startPicking}>
                {g.picking ? "Stop choosing" : "Choose photos"}
              </Chip>
              <Button size="sm" icon="save" loading={saving} onClick={() => saveAll(data.total)}>
                Save all as a zip
              </Button>
            </div>
            {order === "events" ? (
              <>
                {data.fresh.count > 0 && <Fresh found={data} g={g} />}
                {memory && (
                  <Link to={`/events/${memory.eventId}`} state={{ day: memory.day }} className="row" style={{ gap: 16, background: "var(--soft)", borderRadius: 24, padding: "12px 20px 12px 12px" }}>
                    {memory.photo && <Pic src={photoSrc(memory.photo)} style={{ width: 84, height: 84, borderRadius: 16, flex: "none" }} />}
                    <span className="col grow" style={{ gap: 2 }}>
                      <b style={{ color: "var(--pk)" }}>{memory.yearsAgo === 1 ? "One year ago today" : `${memory.yearsAgo} years ago today`}</b>
                      <span className="h" style={{ fontSize: 22 }}>
                        {memory.eventName}
                      </span>
                      <span className="sub num">You're in {plural(memory.mine, "photo")} from that day</span>
                    </span>
                    <span className="lk wid">
                      Open the day
                      <Ic n="next" s={18} />
                    </span>
                  </Link>
                )}
                {data.events.map((e) => (
                  <section key={e.id} className="col" style={{ gap: 12 }}>
                    <Link to={`/events/${e.id}?view=${view}`} className="row sb" style={{ minHeight: 48 }}>
                      <span className="col" style={{ gap: 2 }}>
                        <h2 className="h2" style={{ fontSize: 30 }}>
                          {e.name}
                        </h2>
                        {shortDates(e.startsOn, e.endsOn) && <span className="sub num">{shortDates(e.startsOn, e.endsOn)}</span>}
                      </span>
                      <span className="lk num flex-none">
                        All {num(e.count)}
                        <Ic n="next" s={18} />
                      </span>
                    </Link>
                    <PhotoRows photos={e.photos} g={g} label={`${name === "you" ? "You" : who.name} in ${e.name}`} />
                  </section>
                ))}
              </>
            ) : feed.isLoading ? (
              <RowsWaiting rows={3} />
            ) : feed.error && !feed.photos.length ? (
              <ErrorNote>{errorMessage(feed.error)}</ErrorNote>
            ) : (
              <div>
                <PhotoRows photos={feed.photos} g={g} label={`Photos of ${name}`} />
                {feed.hasNextPage && <Near onNear={() => feed.fetchNextPage()} busy={feed.isFetchingNextPage} />}
                {feed.isFetchingNextPage && <RowsWaiting rows={1} />}
              </div>
            )}
          </>
        )}
      </div>
      {g.layer}
    </div>
  );
}

/** What came in today or yesterday. */
function Fresh({ found, g }: { found: Found; g: ReturnType<typeof useGallery> }) {
  const day = (p: Photo) => isoDay(today(new Date(p.addedAt)));
  const now = isoDay(today());
  const { photos, count } = found.fresh;
  const allToday = photos.length > 0 && photos.every((p) => day(p) === now);
  const events = new Set(photos.map((p) => p.eventName));
  const only = events.size === 1 ? [...events][0] : null;
  const fresh = (p: Photo) => day(p) >= isoDay(addDays(today(), -1));
  return (
    <section className="col" style={{ gap: 12 }}>
      <h2 className="h1 row" style={{ gap: 14 }}>
        <span className="dot live" style={{ color: "var(--pk)", width: 12, height: 12 }} />
        <span className="num">
          {num(count)} new {allToday ? "today" : "since yesterday"}
          {only ? ` in ${only}` : ""}
        </span>
      </h2>
      <PhotoRows photos={photos} g={g} isNew={fresh} label="New photos" />
    </section>
  );
}

function Ask({ title, text, button, onClick }: { title: string; text: string; button: string; onClick: () => void }) {
  return (
    <section className="col" style={{ background: "var(--a)", color: "var(--at)", borderRadius: 30, padding: "clamp(24px, 4vw, 44px)", gap: 12, alignItems: "flex-start" }}>
      <span className="breathe">
        <Ic n="me" w={1.1} style={{ width: "clamp(96px, 12vw, 150px)", height: "clamp(96px, 12vw, 150px)" }} />
      </span>
      <h2 className="bigt" style={{ fontSize: "clamp(34px, 4vw, 58px)" }}>
        {title}
      </h2>
      <p style={{ fontSize: 17 }}>{text}</p>
      <Button kind="sky" icon="cam" onClick={onClick} style={{ marginTop: 10 }}>
        {button}
      </Button>
    </section>
  );
}
