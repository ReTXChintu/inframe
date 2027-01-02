import { useEffect, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { useSearchParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "@/lib/api";
import { formatBytes, num, plural, PROVIDER_LABEL, timeAgo } from "@/lib/format";
import type { ProviderName, StorageAccount, StorageOverview } from "@/lib/types";
import { errorMessage, useFeedback } from "./feedback";
import { Button, Choices, Drawer, ErrorNote, Ic, IconButton, Note, PasswordField, Tag, TextField, Waiting } from "./ui";

/*
 * Admin → Photo storage: the Google Drive and MEGA accounts everyone's photos go to, in the order
 * they fill up, and how much one event may hold.
 */

const GB = 1024 ** 3;
const KEY = ["admin-storage"];
const inGb = (bytes: number) => String(+(bytes / GB).toFixed(1));
/** What's typed in a "GB" box, in bytes; null when it isn't a usable number. */
const fromGb = (text: string) => {
  const n = Number(text.replace(",", "."));
  return Number.isFinite(n) && n >= 1 && n <= 1024 * 1024 ? Math.round(n * GB) : null;
};
const size = (bytes: number) => (bytes > 0 ? formatBytes(bytes) : "0 GB");

/** Every change answers with the whole list again. */
function useStorageChange<T>(call: (v: T) => Promise<StorageOverview>, done?: (v: T) => string | undefined) {
  const qc = useQueryClient();
  const { toast } = useFeedback();
  return useMutation({
    mutationFn: call,
    onSuccess: (next, v) => {
      qc.setQueryData(KEY, next);
      for (const key of ["admin-overview", "event", "admin-settings"]) qc.invalidateQueries({ queryKey: [key] });
      const words = done?.(v);
      if (words) toast(words);
    },
    onError: (err) => {
      toast(errorMessage(err), "error");
      qc.invalidateQueries({ queryKey: KEY });
    },
  });
}

/** Back from Google's page with `?storage=…`: say how it went, once, and tidy the address. */
function useGoogleReturn() {
  const [params, setParams] = useSearchParams();
  const { toast } = useFeedback();
  const told = useRef<string | null>(null);
  const status = params.get("storage");
  useEffect(() => {
    if (!status || told.current === status) return;
    told.current = status;
    if (status === "connected") toast("Google Drive connected.");
    else if (status === "cancelled") toast("Google Drive was not connected.", "info");
    else if (status === "no-refresh-token") toast("Google didn't give InFrame lasting access. Remove InFrame at myaccount.google.com/permissions, then connect again.", "error");
    else toast("Google Drive couldn't be connected. Try again.", "error");
    setParams(
      (p) => {
        p.delete("storage");
        return p;
      },
      { replace: true },
    );
  }, [status]); // eslint-disable-line react-hooks/exhaustive-deps
}

function ProviderMark({ provider, s = 24 }: { provider: ProviderName; s?: number }) {
  if (provider === "memory") return <Ic n="server" s={s} />;
  return provider === "gdrive" ? (
    <svg viewBox="0 0 24 24" width={s} height={s} className="flex-none" aria-hidden>
      <path d="M8.2 3h7.6l6 10.4h-7.6z" fill="#ffc107" />
      <path d="M2.2 13.4 6 20h12l3.8-6.6H2.2z" fill="#1e88e5" />
      <path d="M8.2 3 2.2 13.4 6 20l6-10.4z" fill="#4caf50" />
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" width={s} height={s} className="flex-none" aria-hidden>
      <circle cx="12" cy="12" r="10" fill="#d9272e" />
      <path d="M7 16V8.5l5 5 5-5V16" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const STATE: Record<StorageAccount["state"], string> = { filling: "Filling now", waiting: "Waiting its turn", full: "Full", broken: "Sign in again" };

/** The order after moving `id` one step among the accounts that can still move; the others don't budge. */
export function moved(accounts: Pick<StorageAccount, "id" | "locked">[], id: string, step: -1 | 1): string[] | null {
  const free = accounts.map((a, i) => ({ ...a, i })).filter((a) => !a.locked);
  const at = free.findIndex((a) => a.id === id);
  const other = free[at + step];
  if (at < 0 || !other) return null;
  const ids = accounts.map((a) => a.id);
  ids[other.i] = id;
  ids[free[at]!.i] = other.id;
  return ids;
}

export function PhotoStorage() {
  useGoogleReturn();
  const { toast } = useFeedback();
  const { data, error, refetch } = useQuery({ queryKey: KEY, queryFn: () => api<StorageOverview>("/api/admin/storage") });
  const [open, setOpen] = useState<string | null>(null);
  const [mega, setMega] = useState<string | true | null>(null);
  const google = () =>
    api<{ url: string }>("/api/admin/storage/google/start", { body: { returnTo: "/admin" } })
      .then(({ url }) => window.location.assign(url))
      .catch((err) => toast(errorMessage(err), "error"));
  const order = useStorageChange((ids: string[]) => api<StorageOverview>("/api/admin/storage/order", { method: "PUT", body: { ids } }));
  const test = useStorageChange(() => api<StorageOverview>("/api/admin/storage/dev-memory", { method: "POST" }));

  if (!data) {
    return error ? (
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
      <Waiting heights={[260]} label="Loading the storage accounts" />
    );
  }

  const { accounts } = data;
  const kept = accounts.reduce((n, a) => n + a.keptBytes, 0);
  const working = accounts.filter((a) => a.state !== "broken");
  const room = working.some((a) => a.roomBytes === null) ? null : working.reduce((n, a) => n + a.roomBytes!, 0);
  const picked = accounts.find((a) => a.id === open) ?? null;
  const signIn = (a: StorageAccount) => (a.provider === "mega" ? setMega(a.label) : google());

  return (
    <section id="storage" className="g2w" style={{ scrollMarginTop: 90 }}>
      <div className="card col" style={{ gap: 16, padding: 22 }}>
        <span className="col" style={{ gap: 2 }}>
          <h2 className="h2">Photo storage</h2>
          <span className="sub">Everyone's photos go to these accounts, from the top down. When one is full, the next takes over. Only you see them.</span>
        </span>
        {accounts.length > 0 && (
          <p className="num" style={{ fontSize: 15.5 }}>
            <b>{size(kept)}</b> of photos kept{room === null ? "." : `, room for ${size(room)} more.`}
          </p>
        )}
        {data.waitingPhotos > 0 && (
          <Note icon="clock" role="status">
            {plural(data.waitingPhotos, "photo")} {data.waitingPhotos === 1 ? "waits" : "wait"} on the server until there's room, and {data.waitingPhotos === 1 ? "goes" : "go"} in by {data.waitingPhotos === 1 ? "itself" : "themselves"}.
          </Note>
        )}
        {accounts.length > 0 ? (
          <ol className="col" style={{ gap: 0 }}>
            {accounts.map((a, i) => (
              <Account key={a.id} a={a} n={i + 1} busy={order.isPending} up={moved(accounts, a.id, -1)} down={moved(accounts, a.id, 1)} onMove={(ids) => order.mutate(ids)} onOpen={() => setOpen(a.id)} onSignIn={() => signIn(a)} />
            ))}
          </ol>
        ) : (
          <Note icon="cloud" tone="sky" title="No account yet.">
            Nobody can add photos until you connect one.
          </Note>
        )}
        <div className="row wrap" style={{ gap: 8 }}>
          <Button kind={accounts.length ? "soft" : "p"} icon="plus" disabled={!data.googleEnabled} onClick={google}>
            Google Drive
          </Button>
          <Button kind={accounts.length ? "soft" : "p"} icon="plus" onClick={() => setMega(true)}>
            MEGA
          </Button>
          {data.devMemoryStorage && !accounts.some((a) => a.provider === "memory") && (
            <Button kind="soft" icon="plus" loading={test.isPending} onClick={() => test.mutate(undefined)}>
              Test storage
            </Button>
          )}
        </div>
        {!data.googleEnabled && <p className="sub">To add a Google Drive, fill in the Google Drive card below first.</p>}
        {accounts.length > 1 && (
          <p className="sub row" style={{ gap: 8, alignItems: "flex-start" }}>
            <Ic n="lock" s={16} style={{ marginTop: 2 }} />
            <span className="grow">Once an account holds photos its place is fixed. The others can still be moved around it.</span>
          </p>
        )}
      </div>
      <EventRoom data={data} />
      <Details a={picked} onClose={() => setOpen(null)} onSignIn={signIn} />
      <MegaDrawer open={mega !== null} email={typeof mega === "string" ? mega : undefined} onClose={() => setMega(null)} />
    </section>
  );
}

const fillOf = (a: StorageAccount) => (a.sizeBytes && a.roomBytes !== null ? Math.min(100, Math.max(0, (1 - a.roomBytes / a.sizeBytes) * 100)) : null);

function Account({ a, n, up, down, busy, onMove, onOpen, onSignIn }: { a: StorageAccount; n: number; up: string[] | null; down: string[] | null; busy: boolean; onMove: (ids: string[]) => void; onOpen: () => void; onSignIn: () => void }) {
  const broken = a.state === "broken";
  const fill = fillOf(a);
  return (
    <li className="line wrap" style={{ minHeight: 84, gap: "8px 12px" }}>
      <span className="h num flex flex-none items-center justify-center" aria-hidden style={{ width: 34, height: 34, borderRadius: "50%", fontSize: 16, background: a.state === "filling" ? "var(--p)" : "var(--soft)", color: a.state === "filling" ? "var(--pt)" : "var(--ink)" }}>
        {n}
      </span>
      <ProviderMark provider={a.provider} />
      <span className="col grow" style={{ gap: 4, flexBasis: 190 }}>
        <span className="row wrap" style={{ gap: "2px 8px" }}>
          <b style={{ fontSize: 15.5, overflowWrap: "anywhere" }}>{a.label}</b>
          <Tag quiet={a.state !== "filling"} style={broken ? { color: "var(--bad)" } : undefined}>
            {STATE[a.state]}
          </Tag>
        </span>
        {fill !== null && (
          <span className="bar" role="img" aria-label={`${Math.round(fill)}% full`}>
            <i style={{ width: `${fill}%`, background: fill >= 90 ? "var(--bad)" : undefined }} />
          </span>
        )}
        <span className="sub num">
          {a.photos > 0 ? `${plural(a.photos, "photo")}, ${size(a.keptBytes)}` : "Nothing in it yet"}
          {a.roomBytes && !broken ? `. Room for ${size(a.roomBytes)}` : ""}
        </span>
        {broken && (
          <span role="status" style={{ color: "var(--bad)", fontWeight: 600, fontSize: 13 }}>
            {a.error ?? "It refuses InFrame's sign-in."}
          </span>
        )}
      </span>
      <span className="row ml-auto" style={{ gap: 2 }}>
        {broken && a.provider !== "memory" && (
          <Button size="sm" onClick={onSignIn}>
            Sign in
          </Button>
        )}
        {a.locked ? (
          <span className="flex items-center justify-center" style={{ width: 88, height: 44, color: "var(--sub)" }} title="It holds photos, so its place is fixed">
            <Ic n="lock" s={18} />
            <span className="sr-only">Its place is fixed</span>
          </span>
        ) : (
          <>
            <IconButton label={`Move ${a.label} up`} icon="up" s={20} disabled={!up || busy} onClick={() => up && onMove(up)} />
            <IconButton label={`Move ${a.label} down`} icon="down" s={20} disabled={!down || busy} onClick={() => down && onMove(down)} />
          </>
        )}
        <IconButton label={`More about ${a.label}`} icon="more" onClick={onOpen} />
      </span>
    </li>
  );
}

/** One account: what's in it, how much InFrame may use, and taking it off the list. */
function Details({ a: live, onClose, onSignIn }: { a: StorageAccount | null; onClose: () => void; onSignIn: (a: StorageAccount) => void }) {
  const { confirm } = useFeedback();
  // Keep showing it while the drawer slides away.
  const [last, setLast] = useState(live);
  if (live && live !== last) setLast(live);
  const a = live ?? last;
  const [capped, setCapped] = useState<"all" | "cap">("all");
  const [gb, setGb] = useState("");
  const [bad, setBad] = useState<string | null>(null);
  const id = live?.id;
  useEffect(() => {
    if (!live) return;
    setCapped(live.maxBytes === null ? "all" : "cap");
    setGb(live.maxBytes === null ? "" : inGb(live.maxBytes));
    setBad(null);
  }, [id, live?.maxBytes]); // eslint-disable-line react-hooks/exhaustive-deps
  const cap = useStorageChange(
    (maxBytes: number | null) => api<StorageOverview>(`/api/admin/storage/accounts/${a!.id}`, { method: "PATCH", body: { maxBytes } }),
    () => "Saved.",
  );
  const check = useStorageChange(
    () => api<StorageOverview>(`/api/admin/storage/accounts/${a!.id}/check`, { method: "POST" }),
    () => "It works.",
  );
  const remove = useStorageChange(
    () => api<StorageOverview>(`/api/admin/storage/accounts/${a!.id}`, { method: "DELETE" }),
    () => {
      onClose();
      return "Taken off the list.";
    },
  );
  const submit = (e: FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (capped === "all") return cap.mutate(null);
    const bytes = fromGb(gb);
    if (bytes === null) return setBad("Type a number of GB, 1 or more.");
    cap.mutate(bytes);
  };
  if (!a) return null;
  const same = capped === "all" ? a.maxBytes === null : a.maxBytes !== null && inGb(a.maxBytes) === gb;
  const fact = (k: string, v: string) => (
    <div key={k} className="line sb" style={{ minHeight: 46 }}>
      <span className="sub" style={{ fontSize: 14.5 }}>
        {k}
      </span>
      <b className="num">{v}</b>
    </div>
  );
  return createPortal(
    <Drawer open={live !== null} onClose={onClose} title={a.label}>
      <div>
        {fact(PROVIDER_LABEL[a.provider], STATE[a.state])}
        {fact("Kept by InFrame", a.photos > 0 ? `${num(a.photos)} photos, ${size(a.keptBytes)}` : "Nothing yet")}
        {a.totalBytes !== null && fact("The whole account", `${size(a.usedBytes ?? 0)} of ${size(a.totalBytes)}`)}
        {a.roomBytes !== null && fact("Room for more photos", size(a.roomBytes))}
        {fact("Last looked", a.checkedAt ? timeAgo(a.checkedAt) : "Never")}
      </div>
      <form className="col" style={{ gap: 12 }} onSubmit={submit} noValidate>
        <b className="h" style={{ fontSize: 19 }}>
          How much may InFrame use?
        </b>
        <Choices
          label="How much may InFrame use?"
          value={capped}
          onChange={setCapped}
          options={[
            { value: "all", label: "As much as fits" },
            { value: "cap", label: "Up to a limit" },
          ]}
        />
        {capped === "cap" && (
          <TextField
            label="Limit in GB"
            inputMode="decimal"
            placeholder="4096"
            hint="1,024 GB is 1 TB. Leave yourself some of a Drive you use for other things."
            value={gb}
            error={bad ?? undefined}
            onChange={(e) => {
              setBad(null);
              setGb(e.target.value);
            }}
          />
        )}
        <Button type="submit" disabled={same} loading={cap.isPending}>
          {same ? "Saved" : "Save limit"}
        </Button>
      </form>
      <div className="row wrap" style={{ gap: 8 }}>
        <Button kind="soft" size="sm" icon="again" loading={check.isPending} onClick={() => check.mutate(undefined)}>
          Check it now
        </Button>
        {a.provider !== "memory" && (
          <Button kind="soft" size="sm" onClick={() => onSignIn(a)}>
            Sign in again
          </Button>
        )}
      </div>
      {a.photos > 0 ? (
        <p className="sub">It holds photos people still look at, so it can't be taken off the list.</p>
      ) : (
        <button
          type="button"
          className="lk self-start"
          style={{ color: "var(--bad)" }}
          disabled={remove.isPending}
          onClick={async () => {
            const ok = await confirm({ title: `Take ${a.label} off the list?`, body: "InFrame forgets its sign-in. There are no photos in it.", confirmLabel: "Take it off", cancelLabel: "Keep it", danger: true });
            if (ok) remove.mutate(undefined);
          }}
        >
          <Ic n="trash" s={18} />
          Take it off the list
        </button>
      )}
    </Drawer>,
    document.body,
  );
}

/** Signs in to MEGA. Also used to renew the sign-in of one that's already on the list. */
function MegaDrawer({ open, onClose, email: known }: { open: boolean; onClose: () => void; email?: string }) {
  const qc = useQueryClient();
  const { toast } = useFeedback();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [was, setWas] = useState(false);
  if (open !== was) {
    setWas(open);
    if (open) {
      setEmail(known ?? "");
      setPassword("");
      setError(null);
      setFields({});
    }
  }
  const save = useMutation({
    mutationFn: () => api<StorageOverview>("/api/admin/storage/mega", { body: { email: email.trim(), password } }),
    onSuccess: (next) => {
      qc.setQueryData(KEY, next);
      for (const key of ["admin-overview", "event"]) qc.invalidateQueries({ queryKey: [key] });
      setPassword("");
      toast("MEGA connected.");
      onClose();
    },
    onError: (err) => {
      if (err instanceof ApiError && Object.keys(err.fields).length) setFields(err.fields);
      else setError(errorMessage(err));
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setError(null);
    setFields({});
    save.mutate();
  };
  return createPortal(
    <Drawer open={open} onClose={onClose} title={known ? "Sign in to MEGA again" : "Connect MEGA"}>
      <form onSubmit={submit} className="col" style={{ gap: 16 }} noValidate>
        <p style={{ color: "var(--sub)" }}>InFrame signs in to MEGA to save everyone's photos there, and keeps the password encrypted. Accounts with two-step sign-in don't work.</p>
        {error && <ErrorNote>{error}</ErrorNote>}
        <TextField label="MEGA email" type="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} error={fields.email} data-first={known ? undefined : true} />
        <PasswordField label="MEGA password" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} error={fields.password} data-first={known ? true : undefined} />
        <Button type="submit" size="tall" disabled={!email.trim() || !password} loading={save.isPending}>
          {known ? "Sign in" : "Connect MEGA"}
        </Button>
      </form>
    </Drawer>,
    document.body,
  );
}

// ─── How much one event may hold ─────────────────────────────────────────
function EventRoom({ data }: { data: StorageOverview }) {
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const shown = all ? data.events : data.events.slice(0, 6);
  const event = data.events.find((e) => e.id === open) ?? null;
  return (
    <div className="card col" style={{ gap: 16, padding: 22 }}>
      <span className="col" style={{ gap: 2 }}>
        <h2 className="h2">Room for each event</h2>
        <span className="sub">So one event can't fill everything. Press an event to give it more, or less.</span>
      </span>
      <Usual bytes={data.eventMaxBytes} />
      {data.events.length > 0 && (
        <div>
          {shown.map((e) => {
            const max = e.maxBytes ?? data.eventMaxBytes;
            const fill = Math.min(100, (e.bytes / max) * 100);
            return (
              <button key={e.id} type="button" className="line" style={{ minHeight: 72, textAlign: "left" }} onClick={() => setOpen(e.id)}>
                <span className="col grow" style={{ gap: 4 }}>
                  <span className="row sb" style={{ gap: 10 }}>
                    <b className="el">{e.name}</b>
                    {e.maxBytes !== null && <Tag quiet>Its own limit</Tag>}
                  </span>
                  <span className="bar">
                    <i style={{ width: `${fill}%`, background: fill >= 90 ? "var(--bad)" : undefined }} />
                  </span>
                  <span className="sub num">
                    {size(e.bytes)} of {size(max)}, by {e.owner}
                  </span>
                </span>
                <Ic n="next" s={18} />
              </button>
            );
          })}
        </div>
      )}
      {data.events.length > shown.length && (
        <button type="button" className="lk self-start num" onClick={() => setAll(true)}>
          Show all {num(data.events.length)}
        </button>
      )}
      <EventLimit event={event} usual={data.eventMaxBytes} onClose={() => setOpen(null)} />
    </div>
  );
}

function Usual({ bytes }: { bytes: number }) {
  const [gb, setGb] = useState(inGb(bytes));
  const [bad, setBad] = useState<string | null>(null);
  useEffect(() => setGb(inGb(bytes)), [bytes]);
  const save = useStorageChange(
    async (max: number) => {
      await api("/api/admin/settings", { method: "PUT", body: { "storage.eventMaxBytes": max } });
      return api<StorageOverview>("/api/admin/storage");
    },
    () => "Saved.",
  );
  const same = gb === inGb(bytes);
  return (
    <form
      className="two"
      style={{ gridTemplateColumns: "minmax(0, 1fr) auto", alignItems: "end" }}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const max = fromGb(gb);
        if (max === null) setBad("Type a number of GB, 1 or more.");
        else save.mutate(max);
      }}
    >
      <TextField
        label="Every event, in GB"
        inputMode="decimal"
        value={gb}
        error={bad ?? undefined}
        onChange={(e) => {
          setBad(null);
          setGb(e.target.value);
        }}
      />
      <Button type="submit" kind="soft" disabled={same} loading={save.isPending}>
        {same ? "Saved" : "Save"}
      </Button>
    </form>
  );
}

function EventLimit({ event: live, usual, onClose }: { event: StorageOverview["events"][number] | null; usual: number; onClose: () => void }) {
  const [last, setLast] = useState(live);
  if (live && live !== last) setLast(live);
  const e = live ?? last;
  const [mode, setMode] = useState<"usual" | "own">("usual");
  const [gb, setGb] = useState("");
  const [bad, setBad] = useState<string | null>(null);
  const id = live?.id;
  useEffect(() => {
    if (!live) return;
    setMode(live.maxBytes === null ? "usual" : "own");
    setGb(inGb(live.maxBytes ?? usual));
    setBad(null);
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = useStorageChange(
    (maxBytes: number | null) => api<StorageOverview>(`/api/admin/storage/events/${e!.id}`, { method: "PATCH", body: { maxBytes } }),
    () => {
      onClose();
      return "Saved.";
    },
  );
  if (!e) return null;
  return createPortal(
    <Drawer small open={live !== null} onClose={onClose} title={e.name}>
      <form
        className="col"
        style={{ gap: 16 }}
        noValidate
        onSubmit={(ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          if (mode === "usual") return save.mutate(null);
          const max = fromGb(gb);
          if (max === null) return setBad("Type a number of GB, 1 or more.");
          save.mutate(max);
        }}
      >
        <p className="num">
          {plural(e.photos, "photo")}, {size(e.bytes)}. Owned by {e.owner}.
        </p>
        <Choices
          label="How much it may hold"
          value={mode}
          onChange={setMode}
          options={[
            { value: "usual", label: `The usual ${size(usual)}` },
            { value: "own", label: "Its own limit" },
          ]}
        />
        {mode === "own" && (
          <TextField
            label="Limit in GB"
            inputMode="decimal"
            hint="Photos already in it stay, even over the limit."
            value={gb}
            error={bad ?? undefined}
            onChange={(ev) => {
              setBad(null);
              setGb(ev.target.value);
            }}
          />
        )}
        <Button type="submit" size="tall" loading={save.isPending}>
          Save
        </Button>
      </form>
    </Drawer>,
    document.body,
  );
}
