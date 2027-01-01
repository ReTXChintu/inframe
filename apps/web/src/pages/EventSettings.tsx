import { useEffect, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { firstName, formatBytes, KIND_LABEL, num, plural, prettyCode, PROVIDER_LABEL, ROLE_LABEL, shortDates, timeAgo } from "@/lib/format";
import { useEvent } from "@/lib/queries";
import { allowanceLeft, type EventDetail, type EventKind, type Folder, type Member, type PendingInvite, type PhotoPage } from "@/lib/types";
import { NewAlbum } from "@/components/event/Albums";
import { Calendar, calendarHint } from "@/components/Calendar";
import { errorMessage, useFeedback } from "@/components/feedback";
import { KIND_SCENES, Scene } from "@/components/Painted";
import { ShareDrawer } from "@/components/ShareDrawer";
import { emptyStorageChoice, ProviderMark, StoragePicker, storageReady, useStorageReturn, type StorageChoice } from "@/components/StoragePicker";
import { noStorageLine, TrippinTag } from "@/components/Trippin";
import { Avatar, Button, Choices, Drawer, Empty, Ic, IconButton, KIND_ICON, LinkButton, photoAlt, photoSrc, Pic, SwitchLine, TextField, useTitle, Waiting } from "@/components/ui";

const GB = 1024 ** 3;

/** "Up to 300 photos and videos, up to 2 GB", or that there's no limit. */
export const guestLimitLabel = (maxItems: number | null, maxBytes: number | null) =>
  maxItems === null && maxBytes === null
    ? "As many as they like"
    : `Up to ${[maxItems !== null && plural(maxItems, "photo or video", "photos and videos"), maxBytes !== null && formatBytes(maxBytes)].filter(Boolean).join(", up to ")}`;

export function EventSettingsPage() {
  const { id } = useParams();
  const { data: event, isLoading, error } = useEvent(id);
  const { hash } = useLocation();
  useTitle(event ? `Settings, ${event.name}` : null);

  const ready = Boolean(event);
  useEffect(() => {
    if (hash && ready) document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [hash, ready]);

  if (isLoading) return <Waiting heights={[130, 380]} label="Loading the event's settings" />;
  if (!event) {
    return (
      <Empty icon="alert" title="This event isn't here" action={<LinkButton to="/">Go to your events</LinkButton>}>
        {error ? errorMessage(error) : "It may have been deleted, or you're not in it any more."}
      </Empty>
    );
  }

  return (
    <div className="col in1" style={{ gap: 26 }}>
      <Head event={event} />
      <div className={event.isHost ? "g3" : "g2"}>
        {event.isHost ? <GuestsCan event={event} /> : <YouCanAdd event={event} />}
        <Members event={event} />
        <div className="col" style={{ gap: 26 }}>
          <Storage event={event} />
          {event.isHost && <Albums event={event} />}
          {event.isHost && <Processing event={event} />}
          <TheEnd event={event} />
        </div>
      </div>
      {event.isHost && <Cover event={event} />}
    </div>
  );
}

function Section({ id, title, sub, action, children }: { id?: string; title: string; sub?: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} className="col" style={{ gap: 12, scrollMarginTop: 90 }}>
      <div className="row sb" style={{ minHeight: action ? 47 : undefined }}>
        <span className="col" style={{ gap: 2 }}>
          <h2 className="h2">{title}</h2>
          {sub && <span className="sub">{sub}</span>}
        </span>
        {action}
      </div>
      {children}
    </section>
  );
}
const padded = { padding: "6px 18px" } as const;

function usePatchEvent(event: EventDetail) {
  const qc = useQueryClient();
  const { toast } = useFeedback();
  const key = ["event", event.id];
  return useMutation({
    mutationFn: (body: Record<string, unknown>) => api<{ event: EventDetail }>(`/api/events/${event.id}`, { method: "PATCH", body }),
    // Switches move under your finger; the server catches up.
    onMutate: (body) => {
      const before = qc.getQueryData<EventDetail>(key);
      if (before) qc.setQueryData<EventDetail>(key, { ...before, settings: { ...before.settings, ...Object.fromEntries(Object.entries(body).filter(([k]) => k in before.settings)) } });
      return before;
    },
    onSuccess: ({ event: updated }) => {
      qc.setQueryData(key, updated);
      qc.invalidateQueries({ queryKey: key });
      qc.invalidateQueries({ queryKey: ["events"] });
    },
    onError: (err, _, before) => {
      if (before) qc.setQueryData(key, before);
      toast(errorMessage(err), "error");
    },
  });
}

// ─── What it is ──────────────────────────────────────────────────────────
function Head({ event }: { event: EventDetail }) {
  const [editing, setEditing] = useState(false);
  return (
    <header className="row wrap" style={{ gap: "10px 18px" }}>
      <Link to={`/events/${event.id}`} className="ib" aria-label="Back to the event" title="Back to the event" style={{ margin: "0 -10px" }}>
        <Ic n="back" s={24} />
      </Link>
      <span className="print wid" style={{ position: "relative", width: 104, height: 122, transform: "rotate(-4deg)", flex: "none" }}>
        {event.coverUrl ? (
          <Pic src={event.coverUrl} />
        ) : (
          <span className="pic">
            <Scene n={KIND_SCENES[event.kind][0]!} />
          </span>
        )}
      </span>
      <div className="col" style={{ gap: 5, flex: 1, minWidth: 220 }}>
        <b style={{ color: "var(--pk)" }}>{event.isHost ? "Event settings" : "About this event"}</b>
        <div className="row" style={{ gap: 12 }}>
          <h1 className="bigt page" style={{ fontSize: "clamp(32px, 3.8vw, 54px)" }}>
            {event.name}
          </h1>
          {event.isHost && <IconButton label="Change the name, kind or dates" icon="edit" s={20} soft onClick={() => setEditing(true)} />}
        </div>
        <span className="sub row wrap" style={{ fontSize: 15, gap: "4px 10px" }}>
          {[event.kind !== "other" && KIND_LABEL[event.kind], shortDates(event.startsOn, event.endsOn) ?? "No dates yet"].filter(Boolean).join(", ")}.{" "}
          {event.isOwner ? "You own this event" : event.isHost ? `Hosted by ${event.owner.name}. You're a co-host` : `Hosted by ${event.owner.name}. You're a guest`}
          <TrippinTag link={event.external} />
        </span>
      </div>
      {event.isHost && (
        <Drawer open={editing} onClose={() => setEditing(false)} title="Name, kind and dates">
          <EditEvent event={event} onDone={() => setEditing(false)} />
        </Drawer>
      )}
    </header>
  );
}

function EditEvent({ event, onDone }: { event: EventDetail; onDone: () => void }) {
  const { toast } = useFeedback();
  const patch = usePatchEvent(event);
  const [name, setName] = useState(event.name);
  const [kind, setKind] = useState<EventKind>(event.kind);
  const [from, setFrom] = useState(event.startsOn ?? "");
  const [to, setTo] = useState(event.endsOn ?? "");
  return (
    <form
      className="col"
      style={{ gap: 18 }}
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) return;
        patch.mutate(
          { name: name.trim(), kind, startsOn: from || null, endsOn: to || from || null },
          {
            onSuccess: () => {
              toast("Saved.");
              onDone();
            },
          },
        );
      }}
    >
      <TextField label="Event name" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} autoComplete="off" />
      <div className="col">
        <b>What is it?</b>
        <Choices label="What is it?" value={kind} onChange={setKind} options={(Object.keys(KIND_LABEL) as EventKind[]).map((k) => ({ value: k, label: KIND_LABEL[k], icon: KIND_ICON[k] }))} />
      </div>
      <div className="col">
        <span className="col" style={{ gap: 2 }}>
          <b>When is it?</b>
          <span className="sub">{calendarHint(from, to)}</span>
        </span>
        <Calendar
          from={from}
          to={to}
          onChange={(a, b) => {
            setFrom(a);
            setTo(b);
          }}
        />
      </div>
      <Button type="submit" size="tall" disabled={!name.trim()} loading={patch.isPending}>
        Save
      </Button>
    </form>
  );
}

// ─── Guests ──────────────────────────────────────────────────────────────
function GuestsCan({ event }: { event: EventDetail }) {
  const qc = useQueryClient();
  const { toast, confirm } = useFeedback();
  const patch = usePatchEvent(event);
  const [limits, setLimits] = useState(false);
  const s = event.settings;
  const rotate = useMutation({
    mutationFn: () => api<{ joinCode: string }>(`/api/events/${event.id}/join-code`, { method: "POST" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["event", event.id] });
      toast("New code made. The old code, link and QR don't work any more.");
    },
    onError: (err) => toast(errorMessage(err), "error"),
  });

  return (
    <Section title="What guests can do" sub="You and co-hosts can always do all of it.">
      <div className="card" style={padded}>
        <SwitchLine label="Join with the code" sub={s.joinEnabled ? "Anyone who has the code can come in" : "Only people you invite by email"} on={s.joinEnabled} onChange={(v) => patch.mutate({ joinEnabled: v })} />
        <SwitchLine label="Add photos" sub={s.guestUploads ? "Everyone can put photos in" : "Only you and co-hosts can"} on={s.guestUploads} onChange={(v) => patch.mutate({ guestUploads: v })} />
        <SwitchLine
          label="See everyone's photos"
          sub={s.guestsSeeAll ? "The whole album is open to guests" : "Only photos they're in, added or love"}
          on={s.guestsSeeAll}
          onChange={(v) => {
            if (!v && !s.faceSearch) return toast("Turn on face search first, or guests would see nothing.", "error");
            patch.mutate({ guestsSeeAll: v });
          }}
        />
        <SwitchLine
          label="Find themselves with a selfie"
          sub={s.faceSearch ? "For them and their family" : "Face search is off for guests"}
          on={s.faceSearch}
          onChange={(v) => {
            if (!v && !s.guestsSeeAll) return toast("Let guests see all photos first, or they'd see nothing.", "error");
            patch.mutate({ faceSearch: v });
          }}
        />
        <div className="line" style={{ minHeight: 74 }}>
          <span className="col grow" style={{ gap: 1 }}>
            <b style={{ fontWeight: 600 }}>Each guest can add</b>
            <span className="sub num">
              {guestLimitLabel(s.guestMaxItems, s.guestMaxBytes)}
              {!event.isOwner && `. Only ${firstName(event.owner.name)} can change this`}
            </span>
          </span>
          {event.isOwner && (
            <button type="button" className="lk" aria-label="Change what each guest can add" onClick={() => setLimits(true)}>
              Change
            </button>
          )}
        </div>
      </div>
      {event.joinCode && (
        <div className="card row wrap" style={{ padding: "12px 12px 12px 18px" }}>
          <span className="col grow" style={{ gap: 0 }}>
            <span className="sub">Join code</span>
            <b className="h num" style={{ fontSize: 26, letterSpacing: ".06em" }}>
              {prettyCode(event.joinCode)}
            </b>
          </span>
          <Button
            kind="soft"
            size="sm"
            icon="again"
            loading={rotate.isPending}
            onClick={async () => {
              if (await confirm({ title: "Make a new code?", body: "The code, link and QR people have now stop working. Everyone who's already in stays in.", confirmLabel: "Make a new one", cancelLabel: "Keep this one" })) rotate.mutate();
            }}
          >
            New code
          </Button>
        </div>
      )}
      <Drawer open={limits} onClose={() => setLimits(false)} title="What each guest can add">
        <Limits event={event} onDone={() => setLimits(false)} />
      </Drawer>
    </Section>
  );
}

/** How much each guest may add: owners only, with "no limit" on either side. */
function Limits({ event, onDone }: { event: EventDetail; onDone: () => void }) {
  const { toast } = useFeedback();
  const patch = usePatchEvent(event);
  const s = event.settings;
  const [itemsOn, setItemsOn] = useState(s.guestMaxItems !== null);
  const [items, setItems] = useState(String(s.guestMaxItems ?? 300));
  const [bytesOn, setBytesOn] = useState(s.guestMaxBytes !== null);
  const [gb, setGb] = useState(String(s.guestMaxBytes !== null ? +(s.guestMaxBytes / GB).toFixed(2) : 2));
  const n = Math.floor(Number(items));
  const size = Number(gb);
  const itemsBad = itemsOn && !(n >= 1 && n <= 1_000_000);
  const sizeBad = bytesOn && !(size >= 0.001 && size <= 1024 * 1024);
  return (
    <form
      className="col"
      style={{ gap: 14 }}
      onSubmit={(e) => {
        e.preventDefault();
        if (itemsBad || sizeBad) return;
        patch.mutate(
          { guestMaxItems: itemsOn ? n : null, guestMaxBytes: bytesOn ? Math.round(size * GB) : null },
          {
            onSuccess: () => {
              toast("Saved.");
              onDone();
            },
          },
        );
      }}
    >
      <p className="sub" style={{ fontSize: 14 }}>
        Counted for each guest across the whole event. Hosts have no limit.
      </p>
      <div className="card col" style={{ ...padded, gap: 10, paddingBottom: itemsOn ? 16 : 6 }}>
        <SwitchLine label="Limit how many" on={itemsOn} onChange={setItemsOn} />
        {itemsOn && <TextField label="Photos and videos for each guest" type="number" inputMode="numeric" min={1} max={1_000_000} step={1} value={items} onChange={(e) => setItems(e.target.value)} error={itemsBad ? "At least 1." : null} />}
      </div>
      <div className="card col" style={{ ...padded, gap: 10, paddingBottom: bytesOn ? 16 : 6 }}>
        <SwitchLine label="Limit the size" on={bytesOn} onChange={setBytesOn} />
        {bytesOn && <TextField label="GB for each guest" type="number" inputMode="decimal" min={0.001} step="any" value={gb} onChange={(e) => setGb(e.target.value)} error={sizeBad ? "More than 0." : null} />}
      </div>
      <Button type="submit" size="tall" disabled={itemsBad || sizeBad} loading={patch.isPending}>
        Save limit
      </Button>
    </form>
  );
}

/** A guest's own side of it: may they add, and how much is left. */
function YouCanAdd({ event }: { event: EventDetail }) {
  const left = event.guestAllowance ? allowanceLeft(event.guestAllowance) : null;
  const [title, line] = !event.can.upload
    ? ["Only the hosts add photos", event.storage.connected ? "Ask them to let guests add, if you have some to share." : noStorageLine(false, firstName(event.owner.name))]
    : !left?.limited
      ? ["As many as you like", "Everyone in the event gets them at full size."]
      : left.exhausted
        ? ["You've added all you can", "The host sets how much each guest can add. Ask them if you have more to share."]
        : [[left.items !== null && plural(left.items, "more file"), left.bytes !== null && `${formatBytes(left.bytes)} left`].filter(Boolean).join(", "), `You've added ${plural(event.guestAllowance!.usedItems, "file")} so far.`];
  return (
    <Section title="What you can add">
      <div className="col" style={{ background: "var(--a)", color: "var(--at)", borderRadius: 28, padding: 24, alignItems: "flex-start" }}>
        <b className="h num" style={{ fontSize: 28 }}>
          {title}
        </b>
        <span>{line}</span>
        {event.can.upload && !left?.exhausted && (
          <LinkButton to={`/events/${event.id}/upload`} kind="sky" icon="plus" size="sm" style={{ marginTop: 6 }}>
            Add photos
          </LinkButton>
        )}
      </div>
    </Section>
  );
}

// ─── Who's in it ─────────────────────────────────────────────────────────
function Members({ event }: { event: EventDetail }) {
  const qc = useQueryClient();
  const { me } = useAuth();
  const { toast, confirm } = useFeedback();
  const [inviting, setInviting] = useState(false);
  const [all, setAll] = useState(false);
  const [chosen, setChosen] = useState<Member | null>(null);
  const members = useQuery({ queryKey: ["members", event.id], queryFn: () => api<{ members: Member[] }>(`/api/events/${event.id}/members`).then((r) => r.members) });
  const invites = useQuery({ queryKey: ["invites", event.id], enabled: event.isHost, queryFn: () => api<{ invites: PendingInvite[] }>(`/api/events/${event.id}/invites`).then((r) => r.invites) });
  const refresh = () => {
    for (const key of [["members", event.id], ["event", event.id], ["events"]]) qc.invalidateQueries({ queryKey: key });
  };
  const fail = (err: unknown) => toast(errorMessage(err), "error");
  const setRole = useMutation({
    mutationFn: ({ m, role }: { m: Member; role: "cohost" | "member" }) => api(`/api/events/${event.id}/members/${m.userId}`, { method: "PATCH", body: { role } }),
    onSuccess: (_, { m, role }) => {
      refresh();
      toast(`${firstName(m.name)} is a ${role === "cohost" ? "co-host" : "guest"} now.`);
    },
    onError: fail,
  });
  const remove = useMutation({
    mutationFn: (m: Member) => api(`/api/events/${event.id}/members/${m.userId}`, { method: "DELETE" }),
    onSuccess: (_, m) => {
      refresh();
      toast(`${firstName(m.name)} removed. Their photos stay.`);
    },
    onError: fail,
  });
  const revoke = useMutation({
    mutationFn: (i: PendingInvite) => api(`/api/events/${event.id}/invites/${i.id}`, { method: "DELETE" }),
    onSuccess: (_, i) => {
      qc.invalidateQueries({ queryKey: ["invites", event.id] });
      toast(`The invitation to ${i.email} doesn't work any more.`);
    },
    onError: fail,
  });
  const list = members.data ?? [];
  const shown = all ? list : list.slice(0, 12);
  const waiting = invites.data ?? [];
  const canChange = (m: Member) => !m.isYou && m.role !== "owner" && event.isHost && (m.role === "member" || event.isOwner);

  return (
    <Section
      title={plural(members.data?.length ?? event.counts.members, "person", "people")}
      action={
        event.isHost && (
          <Button kind="soft" size="sm" icon="plus" onClick={() => setInviting(true)}>
            Invite
          </Button>
        )
      }
    >
      <div className="card" style={padded}>
        {members.isLoading && <Waiting heights={[52, 52, 52]} label="Loading the people in it" />}
        {members.error && !members.data && (
          <button type="button" className="line" onClick={() => members.refetch()}>
            <Ic n="alert" />
            <span>
              <b className="block">The list didn't load</b>
              <span className="sub">Try again</span>
            </span>
          </button>
        )}
        {shown.map((m) => (
          <div key={m.userId} className="line" style={{ minHeight: 68 }}>
            <Avatar name={m.name} src={m.isYou ? me?.self?.selfieUrl : null} size={46} />
            <span className="col grow" style={{ gap: 0 }}>
              <b style={{ fontSize: 15.5, overflowWrap: "anywhere" }}>{m.isYou ? `${m.name}, you` : m.name}</b>
              {m.email && <span className="sub el">{m.email}</span>}
              {m.addedCount !== null && <span className="sub num">{m.addedCount > 0 ? `Added ${num(m.addedCount)}` : "No photos added yet"}</span>}
            </span>
            {canChange(m) ? (
              <button type="button" className="chip" onClick={() => setChosen(m)} aria-label={`${ROLE_LABEL[m.role]}. Change what ${m.name} can do`}>
                {ROLE_LABEL[m.role]}
                <Ic n="down" s={16} />
              </button>
            ) : (
              <b className="sub">{ROLE_LABEL[m.role]}</b>
            )}
          </div>
        ))}
        {list.length > shown.length && (
          <button type="button" className="line num" style={{ fontWeight: 600, color: "var(--pk)" }} onClick={() => setAll(true)}>
            And {plural(list.length - shown.length, "more person", "more people")}
          </button>
        )}
      </div>
      {waiting.length > 0 && (
        <div className="card" style={padded}>
          <b className="sub block" style={{ paddingTop: 8 }}>
            Invited, not here yet
          </b>
          {waiting.map((i) => (
            <div key={i.id} className="line">
              <Ic n="mail" s={20} style={{ color: "var(--sub)" }} />
              <span className="col grow" style={{ gap: 0 }}>
                <b className="el" style={{ fontWeight: 600 }}>
                  {i.email}
                </b>
                <span className="sub">
                  {i.role === "cohost" ? "As a co-host, " : ""}
                  {timeAgo(i.createdAt)}
                </span>
              </span>
              <button type="button" className="lk" style={{ color: "var(--bad)" }} aria-label={`Take back the invitation to ${i.email}`} disabled={revoke.isPending} onClick={() => revoke.mutate(i)}>
                Take back
              </button>
            </div>
          ))}
        </div>
      )}
      <ShareDrawer event={event} open={inviting} onClose={() => setInviting(false)} />
      <Drawer open={chosen !== null} onClose={() => setChosen(null)} title={chosen?.name ?? ""}>
        {chosen && (
          <div>
            {event.isOwner &&
              (
                [
                  ["member", "user", "Guest", "Can see and add photos"],
                  ["cohost", "star", "Co-host", "Can also invite, delete and change settings"],
                ] as const
              ).map(([role, icon, label, sub]) => (
                <button
                  key={role}
                  type="button"
                  className="line"
                  aria-pressed={chosen.role === role}
                  onClick={() => {
                    if (chosen.role !== role) setRole.mutate({ m: chosen, role });
                    setChosen(null);
                  }}
                >
                  <Ic n={icon} />
                  <span className="grow">
                    <b className="block" style={{ fontWeight: 600 }}>
                      {label}
                    </b>
                    <span className="sub">{sub}</span>
                  </span>
                  {chosen.role === role && <Ic n="check" w={3} style={{ color: "var(--pk)" }} />}
                </button>
              ))}
            <button
              type="button"
              className="line"
              style={{ color: "var(--bad)", fontWeight: 600 }}
              onClick={async () => {
                const m = chosen;
                setChosen(null);
                if (await confirm({ title: `Remove ${m.name}?`, body: `They stop seeing ${event.name}. The photos they added stay.`, confirmLabel: "Remove", cancelLabel: "Keep them", danger: true })) remove.mutate(m);
              }}
            >
              <Ic n="out" />
              Remove from this event
            </button>
          </div>
        )}
      </Drawer>
    </Section>
  );
}

// ─── Where photos are kept ───────────────────────────────────────────────
function Storage({ event }: { event: EventDetail }) {
  const s = event.storage;
  const qc = useQueryClient();
  const { toast, confirm } = useFeedback();
  const [params] = useSearchParams();
  // ?connect=1: sent here by "Pick where photos are kept".
  const [changing, setChanging] = useState(event.isOwner && (params.has("storage") || params.has("connect")));
  const [choice, setChoice] = useState<StorageChoice>(emptyStorageChoice);
  useStorageReturn(() => event.isOwner && setChanging(true));
  const placed = s.connected && s.provider !== null;
  const count = event.counts.all ?? 0;

  const sync = useMutation({
    mutationFn: () => api(`/api/events/${event.id}/sync`, { method: "POST" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["event", event.id] });
      toast("Looking in the folder for new photos.", "info");
    },
    onError: (err) => toast(errorMessage(err), "error"),
  });
  const change = useMutation({
    mutationFn: () => api<{ removedPhotos: number }>(`/api/events/${event.id}/storage`, { method: "PUT", body: { connectionId: choice.connectionId, folder: choice.mode === "existing" ? choice.folder.trim() : null } }),
    onSuccess: ({ removedPhotos }) => {
      for (const key of [["event", event.id], ["photos"], ["events"]]) qc.invalidateQueries({ queryKey: key });
      setChanging(false);
      toast(removedPhotos ? `Moved. ${plural(removedPhotos, "photo")} from the old folder left the album.` : `${event.name} can take photos now.`);
    },
    onError: (err) => toast(errorMessage(err), "error"),
  });
  const use = async () => {
    if (placed || (!s.pending && count > 0)) {
      const ok = await confirm({
        title: `Move ${event.name}?`,
        body: `It starts again in the new folder. ${count > 0 ? `${plural(count, "photo")} already here leave the album for everyone, but the files stay` : "Files already there stay"} in ${s.folderName ?? "the old folder"}.`,
        confirmLabel: "Move it",
        cancelLabel: "Keep it as it is",
        danger: true,
      });
      if (!ok) return;
    }
    change.mutate();
  };
  const title = placed ? PROVIDER_LABEL[s.provider!] : s.pending || !s.provider ? "Not picked yet" : `${PROVIDER_LABEL[s.provider]} is disconnected`;

  return (
    <Section id="storage" title="Where photos are kept" sub="Full-size files, in your own account. Photos put in the folder itself turn up here too.">
      <div className="col" style={{ background: "var(--a)", color: "var(--at)", borderRadius: 28, padding: "18px 20px", gap: 14 }}>
        <div className="row" style={{ gap: 14 }}>
          {s.provider ? (
            <span className="flex flex-none items-center justify-center" style={{ width: 52, height: 52, borderRadius: 16, background: "#ffffff" }}>
              <ProviderMark provider={s.provider} size={28} />
            </span>
          ) : (
            <Ic n="cloud" s={40} w={1.6} />
          )}
          <span className="col grow" style={{ gap: 0 }}>
            <b className="h" style={{ fontSize: 21 }}>
              {title}
            </b>
            {placed ? (
              <span style={{ fontSize: 13.5, overflowWrap: "anywhere" }}>
                Folder: {s.folderName ?? "InFrame"}
                {s.accountLabel && (
                  <>
                    <br />
                    {s.accountLabel}
                  </>
                )}
                <br />
                {s.syncState === "syncing" ? "Looking for new photos now" : `Last looked ${timeAgo(s.lastSyncedAt)}`}
              </span>
            ) : (
              <span style={{ fontSize: 13.5 }}>{event.isOwner ? "Nobody can add photos until you pick a place." : `Only ${firstName(event.owner.name)} can pick a place.`}</span>
            )}
          </span>
        </div>
        {(s.error || s.syncError) && (
          <p role="status" className="row" style={{ background: "var(--card)", color: "var(--bad)", fontWeight: 600, borderRadius: 14, padding: "10px 14px" }}>
            <Ic n="alert" s={20} />
            <span className="grow">{s.error ?? s.syncError}</span>
          </p>
        )}
        {(event.isHost || s.folderUrl) && (
          <div className="row wrap" style={{ gap: 8 }}>
            {event.isOwner && (
              <Button kind="sky" size="sm" onClick={() => setChanging(true)}>
                {placed ? "Change the folder" : "Pick a place"}
              </Button>
            )}
            {placed && event.isHost && (
              <Button kind="soft" size="sm" icon="again" loading={sync.isPending} disabled={s.syncState === "syncing"} onClick={() => sync.mutate()}>
                Look for new photos
              </Button>
            )}
            {s.folderUrl && (
              <a href={s.folderUrl} target="_blank" rel="noreferrer" className="btn2 sm" title="Opens in a new tab">
                <Ic n="folder" s={18} />
                Open the folder
              </a>
            )}
          </div>
        )}
      </div>
      <Drawer
        open={changing}
        onClose={() => setChanging(false)}
        title="Where photos are kept"
        footer={
          <Button loading={change.isPending} disabled={!storageReady(choice)} onClick={use}>
            Keep them here
          </Button>
        }
      >
        <p className="sub" style={{ fontSize: 14 }}>
          Full-size photos go into your own account. Guests don't need one.
        </p>
        <StoragePicker value={choice} onChange={setChoice} returnTo={`/events/${event.id}/settings`} eventName={event.name} />
      </Drawer>
    </Section>
  );
}

// ─── Albums, photos that got stuck, the end ──────────────────────────────
function Albums({ event }: { event: EventDetail }) {
  const qc = useQueryClient();
  const { toast, confirm } = useFeedback();
  const remove = useMutation({
    mutationFn: (f: Folder) => api(`/api/folders/${f.id}`, { method: "DELETE" }),
    onSuccess: () => {
      for (const key of ["event", "photos"]) qc.invalidateQueries({ queryKey: [key, event.id] });
      toast("Album gone. Its photos are still in the event.");
    },
    onError: (err) => toast(errorMessage(err), "error"),
  });
  return (
    <Section title="Albums" sub="Handy for a wedding. Trips are already split by day.">
      <div className="row wrap" style={{ gap: 8 }}>
        {event.folders.map((f) => (
          <span key={f.id} className="chip" style={{ padding: "0 0 0 14px", gap: 0, maxWidth: "100%" }}>
            <Link to={`/events/${event.id}?view=folder:${f.id}`} className="row el" style={{ gap: 6, minHeight: 44 }}>
              <span className="el">{f.name}</span>
              {f.count > 0 && <span className="num" style={{ color: "var(--sub)" }}>{num(f.count)}</span>}
            </Link>
            <IconButton
              label={`Remove the album ${f.name}`}
              icon="x"
              s={16}
              disabled={remove.isPending}
              onClick={async () => {
                if (await confirm({ title: `Remove the album ${f.name}?`, body: f.count > 0 ? `Its ${plural(f.count, "photo")} stay in the event, just not in an album.` : "There's nothing in it.", confirmLabel: "Remove", cancelLabel: "Keep it", danger: true })) remove.mutate(f);
              }}
            />
          </span>
        ))}
        <NewAlbum eventId={event.id} onMade={() => toast("Album ready.")} />
      </div>
    </Section>
  );
}

function Processing({ event }: { event: EventDetail }) {
  const { toast, confirm } = useFeedback();
  const qc = useQueryClient();
  const { failed, processing } = event.counts;
  const run = useMutation({
    mutationFn: (scope: "failed" | "all") => api<{ queued: number }>(`/api/events/${event.id}/reprocess`, { body: { scope } }),
    onSuccess: ({ queued }) => {
      qc.invalidateQueries({ queryKey: ["event", event.id] });
      toast(queued ? `Going through ${plural(queued, "photo")} again.` : "Nothing to redo.");
    },
    onError: (err) => toast(errorMessage(err), "error"),
  });
  return (
    <Section title="Getting photos ready" sub={`${failed ? `${plural(failed, "photo")} didn't go through.` : "Every photo went through fine."}${processing ? ` ${plural(processing, "photo")} on the way.` : ""}`}>
      <div className="row wrap" style={{ gap: 8 }}>
        {Boolean(failed) && (
          <Button size="sm" icon="again" loading={run.isPending && run.variables === "failed"} onClick={() => run.mutate("failed")}>
            Try those again
          </Button>
        )}
        <Button
          kind="soft"
          size="sm"
          icon="me"
          loading={run.isPending && run.variables === "all"}
          onClick={async () => {
            if (await confirm({ title: "Look for faces again?", body: "Every photo in this event is searched from the start. Worth doing after the face model changes.", confirmLabel: "Look again", cancelLabel: "Not now" })) run.mutate("all");
          }}
        >
          Look for faces again
        </Button>
      </div>
    </Section>
  );
}

function TheEnd({ event }: { event: EventDetail }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { user } = useAuth();
  const { toast, confirm } = useFeedback();
  const own = event.isOwner;
  const end = useMutation({
    mutationFn: () => api(own ? `/api/events/${event.id}` : `/api/events/${event.id}/members/${user?.id}`, { method: "DELETE" }),
    onSuccess: () => {
      navigate("/", { replace: true });
      qc.removeQueries({ queryKey: ["event", event.id] });
      for (const key of ["events", "photos", "people", "memories"]) qc.invalidateQueries({ queryKey: [key] });
      toast(own ? "Event deleted." : `You left ${event.name}.`);
    },
    onError: (err) => toast(errorMessage(err), "error"),
  });
  const place = event.storage.provider ? PROVIDER_LABEL[event.storage.provider] : "own storage";
  return (
    <Section title={own ? "Finished with it?" : "Not for you?"}>
      <Button
        kind="soft"
        icon={own ? "trash" : "out"}
        loading={end.isPending}
        style={{ color: "var(--bad)", justifyContent: "flex-start" }}
        onClick={async () => {
          const ok = await confirm(
            own
              ? { title: `Delete ${event.name}?`, body: `It goes for everyone, along with its albums and the faces found in it. The photos in your ${place} stay.`, confirmLabel: "Delete", cancelLabel: "Keep it", danger: true }
              : { title: `Leave ${event.name}?`, body: "You stop seeing its photos. The ones you added stay.", confirmLabel: "Leave", cancelLabel: "Stay", danger: true },
          );
          if (ok) end.mutate();
        }}
      >
        {own ? "Delete this event" : "Leave this event"}
      </Button>
    </Section>
  );
}

// ─── The cover ───────────────────────────────────────────────────────────
function Cover({ event }: { event: EventDetail }) {
  const { toast } = useFeedback();
  const patch = usePatchEvent(event);
  const { data } = useQuery({ queryKey: ["photos", event.id, "covers"], queryFn: () => api<PhotoPage>(`/api/events/${event.id}/photos?view=all&limit=40`) });
  const ready = (data?.items ?? []).filter((p) => p.mediaType === "image" && p.thumbUrl);
  if (ready.length < 2) return null;
  const chosen = patch.isPending ? (patch.variables.coverPhotoId as string) : event.coverPhotoId;
  const list = ready.slice(0, 16);
  return (
    <Section title="The cover" sub="What people see first. For one that isn't here, open it and choose Use as the event cover.">
      <div className="cvs">
        {list.map((p) => {
          const on = p.id === chosen;
          return (
            <button
              key={p.id}
              type="button"
              aria-pressed={on}
              aria-label={`Use as the cover: ${photoAlt(p)}`}
              disabled={patch.isPending}
              onClick={() => !on && patch.mutate({ coverPhotoId: p.id }, { onSuccess: () => toast("This is the cover now.") })}
              style={{ position: "relative", aspectRatio: 1.1, borderRadius: 16, overflow: "hidden", boxShadow: `0 0 0 ${on ? 4 : 0}px var(--p)` }}
            >
              <Pic src={photoSrc(p)} className="absolute inset-0" />
              {on && (
                <span className="tick on pop absolute" style={{ top: 10, left: 10, width: 30, height: 30 }}>
                  <Ic n="check" s={18} w={3.2} />
                </span>
              )}
            </button>
          );
        })}
      </div>
    </Section>
  );
}
