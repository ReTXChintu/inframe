import { useEffect, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { firstName, hourName, plural, PROVIDER_LABEL } from "@/lib/format";
import { LOOKS, setLook, useLook } from "@/lib/look";
import { useFound, useNews } from "@/lib/queries";
import type { Connection, NewsKind, NewsSettings, Voice } from "@/lib/types";
import { AndroidAppCard } from "@/components/AndroidApp";
import { errorMessage, useFeedback } from "@/components/feedback";
import { useRefreshFaces } from "@/components/Family";
import type { IconName } from "@/components/icons";
import { Scene } from "@/components/Painted";
import { connectGoogle, GoogleNotSetUp, MegaDrawer, ProviderMark, useConnections, useStorageReturn } from "@/components/StoragePicker";
import { Avatar, Button, Choices, cx, Drawer, ErrorNote, Ic, IconButton, LogoMark, Note, photoSrc, Pic, SwitchLine, TextField, useTitle, Waiting } from "@/components/ui";

export function SettingsPage() {
  const { me, signOut } = useAuth();
  const navigate = useNavigate();
  const { hash } = useLocation();
  const [naming, setNaming] = useState(false);
  useStorageReturn();
  useTitle("Me");

  const ready = Boolean(me);
  useEffect(() => {
    if (hash && ready) document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [hash, ready]);

  if (!me) return <Waiting heights={[96, 220, 320]} label="Loading your page" />;
  return (
    <div className="col in1" style={{ gap: 30 }}>
      <header className="row wrap" style={{ gap: 18 }}>
        <Avatar name={me.user.name} src={me.self?.selfieUrl} size={96} />
        <div className="col" style={{ gap: 2, flex: 1, minWidth: 200 }}>
          <div className="row" style={{ gap: 12 }}>
            <h1 className="bigt page" style={{ fontSize: "clamp(32px, 4vw, 56px)" }}>
              {me.user.name}
            </h1>
            <IconButton label="Change your name" icon="edit" s={20} soft onClick={() => setNaming(true)} />
          </div>
          <span className="sub" style={{ fontSize: 15, overflowWrap: "anywhere" }}>
            {me.user.email}
          </span>
        </div>
        <Button kind="soft" icon="out" onClick={() => signOut().then(() => navigate("/login"))}>
          Sign out
        </Button>
      </header>

      <Looks />

      <div className="g2w">
        <News />
        <div className="col" style={{ gap: 26 }}>
          <StorageAccounts />
          <section className="card" style={{ padding: "4px 18px" }}>
            {me.user.isAdmin && <GoTo to="/admin" icon="gear" label="Admin" sub="Face search, Google Drive and email for the whole server" />}
            <GoTo to="/people" icon="me" label="Faces we look for" sub={me.self?.hasSelfie ? "Your selfie, and your family's" : "Add your selfie, and your family's"} />
            <div className="line" style={{ minHeight: 72 }}>
              <Ic n="lock" style={{ color: "var(--pk)" }} />
              <span className="col grow" style={{ gap: 0 }}>
                <b style={{ fontSize: 15.5 }}>Your account</b>
                <span className="sub">The same sign-in as SpendLog and Trippin. Its password is changed where you sign in.</span>
              </span>
            </div>
          </section>
          <AndroidAppCard />
          <DeleteAccount />
        </div>
      </div>

      <Drawer open={naming} onClose={() => setNaming(false)} title="Your name">
        <NameForm name={me.user.name} onDone={() => setNaming(false)} />
      </Drawer>
    </div>
  );
}

const GoTo = ({ to, icon, label, sub }: { to: string; icon: IconName; label: string; sub: string }) => (
  <Link to={to} className="line" style={{ minHeight: 72 }}>
    <Ic n={icon} style={{ color: "var(--pk)" }} />
    <span className="col grow" style={{ gap: 0 }}>
      <b style={{ fontSize: 15.5 }}>{label}</b>
      <span className="sub">{sub}</span>
    </span>
    <Ic n="next" s={18} />
  </Link>
);

function NameForm({ name: start, onDone }: { name: string; onDone: () => void }) {
  const refresh = useRefreshFaces();
  const { toast } = useFeedback();
  const [name, setName] = useState(start);
  const save = useMutation({
    mutationFn: () => api("/api/me", { method: "PATCH", body: { name: name.trim() } }),
    onSuccess: () => {
      refresh();
      toast("Name changed.");
      onDone();
    },
    onError: (err) => toast(errorMessage(err), "error"),
  });
  return (
    <form
      className="col"
      style={{ gap: 16 }}
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) save.mutate();
      }}
    >
      <TextField label="Your name" hint="This is what others see next to your photos." value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="name" data-first />
      <Button type="submit" size="tall" disabled={!name.trim() || name.trim() === start} loading={save.isPending}>
        Save
      </Button>
    </form>
  );
}

// ─── How it looks ────────────────────────────────────────────────────────
function Looks() {
  const now = useLook();
  return (
    <section className="col" style={{ gap: 12 }}>
      <h2 className="h2">How it looks</h2>
      <div className="lks" role="group" aria-label="How it looks">
        {LOOKS.map((l) => {
          const on = l.id === now;
          return (
            <button key={l.id} type="button" className="col" aria-pressed={on} onClick={() => setLook(l.id)} style={{ gap: 9 }}>
              {/* A little page in that look's own colours. */}
              <span
                data-look={l.id}
                className="block"
                aria-hidden
                style={{ width: "100%", height: "clamp(104px, 13vw, 186px)", borderRadius: 24, overflow: "hidden", position: "relative", background: "var(--bg)", boxShadow: on ? "0 0 0 4px var(--p)" : "0 0 0 1px var(--line)" }}
              >
                <i style={{ position: "absolute", left: "4%", right: "4%", top: "8%", height: "52%", borderRadius: 16, background: "var(--hero)" }} />
                {[
                  { left: "38%", top: "16%", width: "15%", r: -8, n: 0 },
                  { left: "52%", top: "11%", width: "17%", r: 4, n: 4 },
                  { left: "69%", top: "18%", width: "15%", r: 11, n: 2 },
                ].map((p) => (
                  <span key={p.n} className="print" style={{ left: p.left, top: p.top, width: p.width, aspectRatio: 0.84, padding: "4px 4px 9px", borderRadius: 4, transform: `rotate(${p.r}deg)` }}>
                    <span className="pic" style={{ borderRadius: 2 }}>
                      <Scene n={p.n} />
                    </span>
                  </span>
                ))}
                <i style={{ position: "absolute", left: "4%", bottom: "10%", width: "26%", height: "22%", borderRadius: 10, background: "var(--p)" }} />
                <i style={{ position: "absolute", left: "33%", bottom: "10%", width: "28%", height: "22%", borderRadius: 10, background: "var(--a)" }} />
                <i style={{ position: "absolute", right: "4%", bottom: "10%", width: "32%", height: "22%", borderRadius: 10, background: "var(--soft)" }} />
              </span>
              <span className="col" style={{ gap: 0 }}>
                <b className="row" style={{ gap: 6, fontSize: 15 }}>
                  {l.name}
                  {on && <Ic n="check" s={18} w={3} style={{ color: "var(--pk)" }} />}
                </b>
                <span className="sub">{l.sub}</span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

// ─── Tell me when ────────────────────────────────────────────────────────
const KINDS: [NewsKind, string, string, IconName][] = [
  ["me", "You're in new photos", "Once an hour at most, all in one", "me"],
  ["family", "Your family is in new photos", "For the people you look for", "users"],
  ["add", "New photos in an event", "One message for the whole batch", "prints"],
  ["inv", "Invitations", "Someone wants you in their event", "mail"],
  ["join", "Someone joined", "For events you own", "invite"],
  ["trip", "Added from Trippin", "A trip plan made you an album", "trip"],
  ["start", "An event starts today", "In the morning, on the day", "cal"],
  ["recap", "Your recap is ready", "The day after an event ends", "play"],
  ["year", "One year ago", "On the day, once a year", "clock"],
  ["fav", "Your favourite of the day", "At 9 pm, one you gave a heart", "heart"],
  ["full", "Storage is nearly full", "For the accounts your events use", "cloud"],
  ["up", "Your photos finished adding", "When the app is closed", "check"],
];
const VOICES: [Voice, string, string][] = [
  ["mix", "A mix", "Whichever suits the news"],
  ["cheeky", "Cheeky", "A friend who teases"],
  ["hinglish", "Hinglish", "Thoda Hindi, thoda English"],
  ["coach", "Plain", "Just the facts, kindly"],
];
const WITH_PHOTOS: NewsKind[] = ["me", "add", "recap", "year", "fav"];

type Change = { kinds?: Partial<Record<NewsKind, boolean>>; voice?: Voice; quiet?: Partial<NewsSettings["quiet"]> };

function News() {
  const qc = useQueryClient();
  const { me } = useAuth();
  const { toast } = useFeedback();
  const { data, error, isLoading, refetch } = useNews();
  const [seen, setSeen] = useState<NewsKind>("me");
  const photos = useFound(me?.self?.hasSelfie ? me.self.id : undefined, { each: 2 }).data?.events[0]?.photos ?? [];
  const save = useMutation({
    mutationFn: (body: Change) => api<NewsSettings>("/api/me/notifications", { method: "PATCH", body: { ...body, utcOffsetMinutes: -new Date().getTimezoneOffset() } }),
    onMutate: (body) => {
      const before = qc.getQueryData<NewsSettings>(["notifications"]);
      if (before) qc.setQueryData<NewsSettings>(["notifications"], { ...before, voice: body.voice ?? before.voice, kinds: { ...before.kinds, ...body.kinds }, quiet: { ...before.quiet, ...body.quiet } });
      return before;
    },
    onSuccess: (next) => qc.setQueryData<NewsSettings>(["notifications"], (now) => (now ? { ...now, ...next } : next)),
    onError: (err, _, before) => {
      if (before) qc.setQueryData(["notifications"], before);
      toast(errorMessage(err), "error");
    },
  });

  if (isLoading) return <Waiting heights={[100, 420]} label="Loading your notifications" />;
  if (!data) {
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
  const q = data.quiet;
  const s = data.samples?.[seen];
  const words = s?.[data.voice] ?? s?.coach ?? s?.cheeky ?? s?.hinglish;
  const hour = (label: string, value: number, other: number, set: (h: number) => void) => (
    <label className="line">
      <span className="grow" style={{ fontWeight: 600 }}>
        {label}
      </span>
      <span className="relative">
        <select className="inp" style={{ width: 130 }} value={value} onChange={(e) => (Number(e.target.value) === other ? toast("Pick two different times.", "error") : set(Number(e.target.value)))}>
          {Array.from({ length: 24 }, (_, h) => (
            <option key={h} value={h}>
              {hourName(h)}
            </option>
          ))}
        </select>
        <Ic n="down" s={16} style={{ position: "absolute", right: 14, top: 17, pointerEvents: "none" }} />
      </span>
    </label>
  );

  return (
    <section className="col" id="news" style={{ gap: 12 }}>
      <span className="col" style={{ gap: 2 }}>
        <h2 className="h2">Tell me when</h2>
        <span className="sub">These arrive on your phone, in the InFrame app.</span>
      </span>
      {!data.available && (
        <Note icon="info" title="This server doesn't send notifications yet.">
          Your choices are kept for when it does.
        </Note>
      )}
      {words && (
        <div style={{ background: "var(--hero)", borderRadius: 28, padding: 18 }} role="status" aria-label="How it looks on your phone">
          <div key={seen + data.voice} className="in1 row" style={{ background: "var(--card)", color: "var(--ink)", borderRadius: 20, padding: "12px 14px", gap: 14 }}>
            <LogoMark size={34} />
            <span className="col grow" style={{ gap: 1 }}>
              <b style={{ fontSize: 15.5 }}>{words.title}</b>
              <span className="sub">{words.body}</span>
            </span>
            {WITH_PHOTOS.includes(seen) && photos.length > 0 && (
              <span className="flex flex-none" style={{ paddingLeft: 14 }}>
                {photos.slice(0, 2).map((p, i) => (
                  <Pic key={p.id} src={photoSrc(p, "thumb")} style={{ width: 52, height: 62, borderRadius: 5, border: "3px solid #ffffff", marginLeft: -14, transform: `rotate(${i ? 7 : -5}deg)`, boxShadow: "0 3px 8px rgba(0,0,0,.25)" }} />
                ))}
              </span>
            )}
          </div>
        </div>
      )}
      <div className="card" style={{ padding: "4px 18px" }}>
        {KINDS.map(([id, label, sub, icon]) => {
          const on = data.kinds[id];
          return (
            <div key={id} className="line" style={{ padding: 0, gap: 8 }}>
              <button type="button" className="row grow" aria-pressed={seen === id} aria-label={`${label}. See how it looks`} onClick={() => setSeen(id)} style={{ minHeight: 64, gap: 14 }}>
                <Ic n={icon} style={{ color: seen === id ? "var(--pk)" : "var(--sub)" }} />
                <span className="col grow" style={{ gap: 0 }}>
                  <b>{label}</b>
                  <span className="sub">{sub}</span>
                </span>
              </button>
              <button
                type="button"
                role="switch"
                aria-checked={on}
                aria-label={label}
                style={{ minHeight: 44, display: "flex", alignItems: "center" }}
                onClick={() => {
                  setSeen(id);
                  save.mutate({ kinds: { [id]: !on } });
                }}
              >
                <span className={cx("sw", on && "on")}>
                  <i />
                </span>
              </button>
            </div>
          );
        })}
      </div>
      {data.samples && <span className="sub">Press a row to see how it looks.</span>}
      <div className="col" style={{ gap: 10, marginTop: 8 }}>
        <span className="col" style={{ gap: 2 }}>
          <h3 className="h" style={{ fontSize: 20 }}>
            How they talk
          </h3>
          <span className="sub">{VOICES.find((v) => v[0] === data.voice)?.[2]}</span>
        </span>
        <Choices label="How they talk" value={data.voice} onChange={(voice) => save.mutate({ voice })} options={VOICES.map(([value, label]) => ({ value, label }))} />
      </div>
      <div className="card" style={{ padding: "4px 18px" }}>
        <SwitchLine label="Keep quiet at night" sub={q.on ? `News waits until ${hourName(q.to)}` : "They come at any hour"} on={q.on} onChange={(on) => save.mutate({ quiet: { on } })} />
        {q.on && hour("From", q.from, q.to, (from) => save.mutate({ quiet: { from } }))}
        {q.on && hour("Until", q.to, q.from, (to) => save.mutate({ quiet: { to } }))}
      </div>
    </section>
  );
}

// ─── Where photos are kept ───────────────────────────────────────────────
function StorageAccounts() {
  const qc = useQueryClient();
  const { toast, confirm } = useFeedback();
  const { data, error, isLoading, refetch } = useConnections();
  const [mega, setMega] = useState<string | true | null>(null);
  const google = () => connectGoogle("/settings").catch((err) => toast(errorMessage(err), "error"));
  const remove = useMutation({
    mutationFn: (c: Connection) => api(`/api/storage/connections/${c.id}`, { method: "DELETE" }),
    onSuccess: (_, c) => {
      for (const key of ["connections", "event", "events"]) qc.invalidateQueries({ queryKey: [key] });
      toast(`${PROVIDER_LABEL[c.provider]} disconnected.`);
    },
    onError: (err) => toast(errorMessage(err), "error"),
  });
  const list = data?.connections ?? [];
  const has = (p: string) => list.some((c) => c.provider === p);
  const line = (key: string, mark: ReactNode, title: string, sub: ReactNode, end: ReactNode) => (
    <div key={key} className="line" style={{ minHeight: 76 }}>
      <span className="ib" style={{ background: "var(--soft)" }}>
        {mark}
      </span>
      <span className="col grow" style={{ gap: 0 }}>
        <b style={{ fontSize: 15.5 }}>{title}</b>
        {sub}
      </span>
      {end}
    </div>
  );

  return (
    <section id="storage" className="col" style={{ gap: 12, scrollMarginTop: 90 }}>
      <span className="col" style={{ gap: 2 }}>
        <h2 className="h2">Where your photos are kept</h2>
        <span className="sub">InFrame only touches the folders you pick for your events.</span>
      </span>
      {isLoading ? (
        <Waiting heights={[152]} label="Loading your storage accounts" />
      ) : !data ? (
        <ErrorNote
          action={
            <Button kind="soft" size="sm" onClick={() => refetch()}>
              Try again
            </Button>
          }
        >
          {errorMessage(error)}
        </ErrorNote>
      ) : (
        <>
          <div className="card" style={{ padding: "4px 18px" }}>
            {list.map((c) => {
              const broken = c.status === "error";
              return line(
                c.id,
                <ProviderMark provider={c.provider} />,
                PROVIDER_LABEL[c.provider],
                <>
                  <span className="sub el">{c.accountLabel}</span>
                  <span className="sub num">{c.eventCount > 0 ? `Keeps ${plural(c.eventCount, "event")}` : "Nothing kept here yet"}</span>
                  {broken && (
                    <span style={{ color: "var(--bad)", fontWeight: 600, fontSize: 13 }} role="status">
                      {c.lastError ?? "Needs connecting again"}
                    </span>
                  )}
                </>,
                <span className="col" style={{ gap: 0, alignItems: "flex-end" }}>
                  {broken && c.provider !== "memory" && (
                    <Button size="sm" onClick={() => (c.provider === "gdrive" ? google() : setMega(c.accountLabel))}>
                      {c.provider === "gdrive" ? "Connect again" : "Sign in again"}
                    </Button>
                  )}
                  <button
                    type="button"
                    className="lk"
                    aria-label={`Disconnect ${PROVIDER_LABEL[c.provider]}, ${c.accountLabel}`}
                    disabled={remove.isPending}
                    onClick={async () => {
                      const ok = await confirm({
                        title: `Disconnect ${PROVIDER_LABEL[c.provider]}?`,
                        body: c.eventCount ? `${plural(c.eventCount, "event")} will stop taking new photos until you connect it again. Photos already there stay.` : "InFrame forgets this account. Photos already there stay.",
                        confirmLabel: "Disconnect",
                        cancelLabel: "Keep it",
                        danger: true,
                      });
                      if (ok) remove.mutate(c);
                    }}
                  >
                    Disconnect
                  </button>
                </span>,
              );
            })}
            {!has("gdrive") &&
              line(
                "gdrive",
                <ProviderMark provider="gdrive" />,
                "Google Drive",
                <span className="sub">{data.googleEnabled ? "Not connected" : "Not set up yet"}</span>,
                <Button size="sm" disabled={!data.googleEnabled} aria-label="Connect Google Drive" onClick={google}>
                  Connect
                </Button>,
              )}
            {!has("mega") &&
              line(
                "mega",
                <ProviderMark provider="mega" />,
                "MEGA",
                <span className="sub">Not connected</span>,
                <Button size="sm" aria-label="Connect MEGA" onClick={() => setMega(true)}>
                  Connect
                </Button>,
              )}
          </div>
          {(has("gdrive") || has("mega")) && (
            <div className="row wrap" style={{ gap: "0 18px" }}>
              {has("gdrive") && data.googleEnabled && (
                <button type="button" className="lk" onClick={google}>
                  <Ic n="plus" s={16} />
                  Another Google account
                </button>
              )}
              {has("mega") && (
                <button type="button" className="lk" onClick={() => setMega(true)}>
                  <Ic n="plus" s={16} />
                  Another MEGA account
                </button>
              )}
            </div>
          )}
          {!data.googleEnabled && <GoogleNotSetUp />}
        </>
      )}
      <MegaDrawer open={mega !== null} email={typeof mega === "string" ? mega : undefined} onClose={() => setMega(null)} onConnected={() => toast("MEGA connected.")} />
    </section>
  );
}

// ─── The way out ─────────────────────────────────────────────────────────
function DeleteAccount() {
  const { signOut, user } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const del = useMutation({
    mutationFn: () => api("/api/me", { method: "DELETE", body: { confirm: typed.trim() } }),
    onSuccess: async () => {
      await signOut();
      navigate("/login", { replace: true });
    },
    onError: (err) => setError(err instanceof ApiError ? (err.fields.confirm ?? err.message) : errorMessage(err)),
  });
  const ready = typed.trim() === "DELETE";
  return (
    <>
      <button
        type="button"
        className="lk self-start"
        style={{ color: "var(--bad)" }}
        onClick={() => {
          setTyped("");
          setError(null);
          setOpen(true);
        }}
      >
        <Ic n="trash" s={18} />
        Delete my account
      </button>
      <Drawer small open={open} onClose={() => setOpen(false)} title={`Goodbye${user ? `, ${firstName(user.name)}` : ""}?`}>
        <form
          className="col"
          style={{ gap: 16 }}
          onSubmit={(e) => {
            e.preventDefault();
            if (ready) del.mutate();
          }}
        >
          <p style={{ fontSize: 15.5, lineHeight: 1.5 }}>
            Your selfie, your family and your connected storage go, and so do the events you own, for everyone in them. Photo files in your Drive or MEGA stay where they are. Your sign-in stays too, for SpendLog and Trippin.
          </p>
          <TextField
            label="Type DELETE to go ahead"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            value={typed}
            onChange={(e) => {
              setError(null);
              setTyped(e.target.value);
            }}
            error={error}
            data-first
          />
          <div className="row wrap" style={{ justifyContent: "flex-end" }}>
            <Button kind="soft" onClick={() => setOpen(false)}>
              Keep it
            </Button>
            <Button type="submit" kind="danger" disabled={!ready} loading={del.isPending}>
              Delete my account
            </Button>
          </div>
        </form>
      </Drawer>
    </>
  );
}
