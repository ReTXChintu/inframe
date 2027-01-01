import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link, useSearchParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { PROVIDER_LABEL } from "@/lib/format";
import type { Connection, ProviderName } from "@/lib/types";
import { errorMessage, useFeedback } from "./feedback";
import { Button, Choices, Drawer, ErrorNote, Ic, PasswordField, TextField, Waiting } from "./ui";

export interface StorageChoice {
  connectionId: string | null;
  mode: "new" | "existing";
  folder: string;
}

export const emptyStorageChoice: StorageChoice = { connectionId: null, mode: "new", folder: "" };
/** Enough to go ahead: an account, and the folder if it's one they already have. */
export const storageReady = (c: StorageChoice) => Boolean(c.connectionId && (c.mode === "new" || c.folder.trim()));

export const useConnections = () =>
  useQuery({
    queryKey: ["connections"],
    queryFn: () => api<{ connections: Connection[]; googleEnabled: boolean; devMemoryStorage: boolean }>("/api/storage/connections"),
  });

/** Redirects the browser to Google's consent screen; Google sends it back to `returnTo`. */
export async function connectGoogle(returnTo: string) {
  const { url } = await api<{ url: string }>("/api/storage/google/start", { body: { returnTo } });
  window.location.assign(url);
}

/** Back from Google's page with `?storage=…`: say how it went, once, and tidy the address. */
export function useStorageReturn(onReturn?: () => void) {
  const [params, setParams] = useSearchParams();
  const { toast } = useFeedback();
  const qc = useQueryClient();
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
    qc.invalidateQueries({ queryKey: ["connections"] });
    onReturn?.();
  }, [status]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** Shown while the admin hasn't added a Google OAuth client yet. */
export function GoogleNotSetUp() {
  const { me } = useAuth();
  return (
    <p className="sub">
      {me?.user.isAdmin ? (
        <>
          Google Drive isn't set up yet.{" "}
          <Link to="/admin" style={{ fontWeight: 700, color: "var(--pk)", textDecoration: "underline" }}>
            Add it in Admin
          </Link>
        </>
      ) : (
        "Google Drive can't be used yet: whoever runs this InFrame hasn't set it up."
      )}
    </p>
  );
}

export function ProviderMark({ provider, size = 22 }: { provider: ProviderName; size?: number }) {
  if (provider === "memory") return <Ic n="server" s={size} />;
  return provider === "gdrive" ? (
    <svg viewBox="0 0 24 24" width={size} height={size} className="flex-none" aria-hidden>
      <path d="M8.2 3h7.6l6 10.4h-7.6z" fill="#ffc107" />
      <path d="M2.2 13.4 6 20h12l3.8-6.6H2.2z" fill="#1e88e5" />
      <path d="M8.2 3 2.2 13.4 6 20l6-10.4z" fill="#4caf50" />
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" width={size} height={size} className="flex-none" aria-hidden>
      <circle cx="12" cy="12" r="10" fill="#d9272e" />
      <path d="M7 16V8.5l5 5 5-5V16" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Signs in to MEGA. Outside the page's own markup, so it can open from inside a form or another drawer. */
export function MegaDrawer({ open, onClose, onConnected, email: known }: { open: boolean; onClose: () => void; onConnected?: (c: Connection) => void; email?: string }) {
  const qc = useQueryClient();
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
    mutationFn: () => api<{ connection: Connection }>("/api/storage/mega", { body: { email: email.trim(), password } }),
    onSuccess: ({ connection }) => {
      qc.invalidateQueries({ queryKey: ["connections"] });
      setPassword("");
      onConnected?.(connection);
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
        <p style={{ color: "var(--sub)" }}>InFrame signs in to MEGA to save your event photos, and keeps your password encrypted. Accounts with two-step sign-in don't work yet.</p>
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

/** One account, or one that could be connected. */
function AccountRow({ mark, name, sub, on, cta, disabled, onClick }: { mark: ReactNode; name: string; sub: string; on?: boolean; cta?: string; disabled?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      className="row"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={cta ? undefined : on}
      style={{ width: "100%", minHeight: 72, borderRadius: "var(--rad)", padding: "10px 14px", gap: 12, background: "var(--card)", border: `2px solid ${on ? "var(--p)" : "var(--line)"}`, opacity: disabled ? 0.6 : 1, cursor: disabled ? "not-allowed" : undefined }}
    >
      <span className="ib" style={{ background: "var(--soft)" }}>
        {mark}
      </span>
      <span className="col grow" style={{ gap: 0 }}>
        <b>{name}</b>
        <span className="sub el">{sub}</span>
      </span>
      {on && (
        <span className="pop" style={{ color: "var(--pk)" }}>
          <Ic n="check" s={24} w={3} />
        </span>
      )}
      {cta && !disabled && <span className="lk">{cta}</span>}
    </button>
  );
}

/** Pick an account and a folder for an event. Used by "New event" and the event's own settings. */
export function StoragePicker({ value, onChange, returnTo, eventName }: { value: StorageChoice; onChange: (v: StorageChoice) => void; returnTo: string; eventName: string }) {
  const { toast } = useFeedback();
  const qc = useQueryClient();
  const { data, isLoading, error, refetch } = useConnections();
  const [mega, setMega] = useState<string | true | null>(null);
  const [resolved, setResolved] = useState<{ input: string; name: string } | null>(null);
  const list = data?.connections ?? [];
  const selected = list.find((c) => c.id === value.connectionId);
  const has = (p: ProviderName) => list.some((c) => c.provider === p);
  const google = () => connectGoogle(returnTo).catch((err) => toast(errorMessage(err), "error"));

  const check = useMutation({
    mutationFn: () => api<{ folder: { name: string } }>(`/api/storage/connections/${value.connectionId}/resolve`, { body: { folder: value.folder } }),
    onSuccess: ({ folder }) => setResolved({ input: value.folder, name: folder.name }),
    onError: (err) => {
      setResolved(null);
      toast(errorMessage(err), "error");
    },
  });
  const testStorage = () =>
    api<{ connection: Connection }>("/api/storage/dev-memory", { method: "POST" })
      .then(({ connection }) => {
        qc.invalidateQueries({ queryKey: ["connections"] });
        onChange({ ...value, connectionId: connection.id });
      })
      .catch((err) => toast(errorMessage(err), "error"));

  if (isLoading) return <Waiting heights={[72, 72]} label="Loading your storage accounts" />;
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

  return (
    <div className="col" style={{ gap: 10 }}>
      <div className="col" role="group" aria-label="Storage account" style={{ gap: 10 }}>
        {list.map((c) => {
          const broken = c.status === "error";
          return (
            <AccountRow
              key={c.id}
              mark={<ProviderMark provider={c.provider} />}
              name={PROVIDER_LABEL[c.provider]}
              sub={broken ? `Needs connecting again, ${c.accountLabel}` : c.accountLabel}
              on={!broken && value.connectionId === c.id}
              cta={broken ? "Connect" : undefined}
              onClick={() => (broken ? (c.provider === "mega" ? setMega(c.accountLabel) : google()) : onChange({ ...value, connectionId: value.connectionId === c.id ? null : c.id }))}
            />
          );
        })}
        {!has("gdrive") && <AccountRow mark={<ProviderMark provider="gdrive" />} name="Google Drive" sub={data.googleEnabled ? "Sign in to use it" : "Not set up yet"} cta="Connect" disabled={!data.googleEnabled} onClick={google} />}
        {!has("mega") && <AccountRow mark={<ProviderMark provider="mega" />} name="MEGA" sub="Sign in to use it" cta="Connect" onClick={() => setMega(true)} />}
        {data.devMemoryStorage && !has("memory") && <AccountRow mark={<ProviderMark provider="memory" />} name={PROVIDER_LABEL.memory} sub="For trying things out. Gone when the server restarts" cta="Use it" onClick={testStorage} />}
      </div>
      {!data.googleEnabled && <GoogleNotSetUp />}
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

      {selected && (
        <div className="col in1" style={{ gap: 12 }}>
          <Choices
            label="Folder"
            value={value.mode}
            onChange={(mode) => onChange({ ...value, mode })}
            options={[
              { value: "new", label: "Make a new folder" },
              { value: "existing", label: "Use one I have" },
            ]}
          />
          {value.mode === "new" ? (
            <p className="row">
              <Ic n="folder" s={20} style={{ color: "var(--pk)" }} />
              <b className="grow" style={{ overflowWrap: "anywhere" }}>
                InFrame · {eventName.trim() || "your event"}
              </b>
            </p>
          ) : (
            <>
              <TextField
                label={selected.provider === "mega" ? "MEGA folder link or path" : `${PROVIDER_LABEL[selected.provider]} folder link`}
                placeholder="Paste it here"
                hint={`It has to belong to this account. Photos already in it are added too, and folders inside become albums.`}
                value={value.folder}
                onChange={(e) => {
                  setResolved(null);
                  onChange({ ...value, folder: e.target.value });
                }}
              />
              <div className="row wrap">
                <Button kind="soft" size="sm" disabled={!value.folder.trim()} loading={check.isPending} onClick={() => check.mutate()}>
                  Check the folder
                </Button>
                {resolved && resolved.input === value.folder && (
                  <b className="row" role="status" style={{ color: "var(--good)", gap: 6 }}>
                    <Ic n="check" s={18} w={3} />
                    Found “{resolved.name}”
                  </b>
                )}
              </div>
            </>
          )}
          <p className="sub">Small previews go in a hidden folder next to them, so the album stays quick. InFrame keeps no copies of its own.</p>
        </div>
      )}
      <MegaDrawer open={mega !== null} email={typeof mega === "string" ? mega : undefined} onClose={() => setMega(null)} onConnected={(c) => onChange({ ...value, connectionId: c.id })} />
    </div>
  );
}
