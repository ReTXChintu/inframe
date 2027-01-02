import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Navigate } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { copyText } from "@/lib/clipboard";
import { num } from "@/lib/format";
import type { AdminSettings, SettingKey } from "@/lib/types";
import { PhotoStorage } from "@/components/PhotoStorage";
import { errorMessage, useFeedback } from "@/components/feedback";
import { Button, ErrorNote, Ic, PasswordField, SwitchLine, Tag, TextField, useTitle, Waiting } from "@/components/ui";

type Draft = Partial<Record<SettingKey, string | boolean>>;
type Result = { ok: boolean; detail: string } | null;

const SECTIONS: Record<"google" | "smtp" | "model", SettingKey[]> = {
  google: ["google.clientId", "google.clientSecret"],
  smtp: ["smtp.host", "smtp.port", "smtp.secure", "smtp.user", "smtp.pass", "smtp.from"],
  model: ["model.url", "model.apiKey", "model.apiKeyHeader", "model.timeoutMs", "model.matchThreshold"],
};
const SECRETS = new Set<SettingKey>(["google.clientSecret", "smtp.pass", "model.apiKey"]);
const NUMBERS = new Set<SettingKey>(["smtp.port", "model.timeoutMs", "model.matchThreshold"]);

/** Super-admin only: what the whole server uses, changed without touching .env. */
export function AdminPage() {
  const { me } = useAuth();
  useTitle("Admin");
  if (me && !me.user.isAdmin) return <Navigate to="/" replace />;
  return <Content />;
}

const COUNTS = [
  ["users", "People", "who signed in"],
  ["events", "Events", "on this server"],
  ["photos", "Photos and videos", "in all of them"],
  ["faces", "Faces found", "across all photos"],
  ["connections", "Storage accounts", "Drive and MEGA"],
  ["failed", "Did not go through", ""],
] as const;

function Content() {
  const settings = useQuery({ queryKey: ["admin-settings"], queryFn: () => api<AdminSettings>("/api/admin/settings") });
  const overview = useQuery({ queryKey: ["admin-overview"], queryFn: () => api<{ counts: Record<string, number> }>("/api/admin/overview").then((r) => r.counts) });
  const counts = overview.data;
  return (
    <div className="col in1" style={{ gap: 28 }}>
      <header className="row sb wrap" style={{ alignItems: "flex-end" }}>
        <h1 className="bigt page">Admin</h1>
        <p className="sub" style={{ fontSize: 14.5 }}>
          Settings for everyone on this server. They work as soon as you save, and win over the server's own .env file.
        </p>
      </header>
      {counts ? (
        <div className="cnt">
          {COUNTS.map(([k, label, sub]) => {
            const bad = k === "failed" && (counts[k] ?? 0) > 0;
            return (
              <span key={k}>
                <span className="sub" style={{ fontWeight: 600 }}>
                  {label}
                </span>
                <b className="h num" style={{ fontSize: "clamp(28px, 2.9vw, 42px)", color: bad ? "var(--bad)" : undefined }}>
                  {counts[k] === undefined ? "–" : num(counts[k])}
                </b>
                <span className="sub">{k === "failed" ? (bad ? "Try them again in the event's settings" : "All fine") : sub}</span>
              </span>
            );
          })}
        </div>
      ) : (
        !overview.error && <Waiting heights={[90]} label="Counting" />
      )}
      <PhotoStorage />
      {settings.data ? (
        <div className="g3">
          <Model data={settings.data} />
          <Google data={settings.data} />
          <Smtp data={settings.data} />
        </div>
      ) : settings.error ? (
        <ErrorNote
          action={
            <Button kind="soft" size="sm" onClick={() => settings.refetch()}>
              Try again
            </Button>
          }
        >
          {errorMessage(settings.error)}
        </ErrorNote>
      ) : (
        <Waiting heights={[480]} label="Loading the settings" />
      )}
    </div>
  );
}

// ─── What all three cards do ─────────────────────────────────────────────
function initialDraft(data: AdminSettings, keys: SettingKey[]): Draft {
  const d: Draft = {};
  for (const k of keys) {
    const s = data.settings[k];
    if (SECRETS.has(k)) d[k] = "";
    else if (typeof s.value === "boolean") d[k] = s.value;
    else d[k] = s.value === null || s.value === undefined ? "" : String(s.value);
  }
  return d;
}

/** Only fields that changed; secrets only when something was typed. */
function changes(data: AdminSettings, keys: SettingKey[], draft: Draft) {
  const out: Record<string, unknown> = {};
  for (const k of keys) {
    const v = draft[k];
    if (SECRETS.has(k)) {
      if (typeof v === "string" && v.trim()) out[k] = v.trim();
      continue;
    }
    const current = data.settings[k].value;
    if (typeof v === "boolean") {
      if (v !== current) out[k] = v;
    } else if ((v ?? "") !== (current === null || current === undefined ? "" : String(current))) {
      out[k] = v === "" ? "" : NUMBERS.has(k) ? Number(v) : v;
    }
  }
  return out;
}

function useSection(data: AdminSettings, keys: SettingKey[]) {
  const qc = useQueryClient();
  const { toast } = useFeedback();
  const [draft, setDraft] = useState<Draft>(() => initialDraft(data, keys));
  const [fields, setFields] = useState<Record<string, string>>({});
  // Refill when this card's saved values change (saving another card mustn't wipe what's typed here).
  const signature = JSON.stringify(keys.map((k) => data.settings[k]));
  useEffect(() => setDraft(initialDraft(data, keys)), [signature]); // eslint-disable-line react-hooks/exhaustive-deps

  const pending = changes(data, keys, draft);
  const save = useMutation({
    mutationFn: (body: Record<string, unknown>) => api<AdminSettings>("/api/admin/settings", { method: "PUT", body }),
    onSuccess: (next) => {
      qc.setQueryData(["admin-settings"], next);
      qc.invalidateQueries({ queryKey: ["admin-storage"] });
      setFields({});
      toast("Saved. It works from now on.");
    },
    onError: (err) => {
      if (err instanceof ApiError && Object.keys(err.fields).length) setFields(err.fields);
      else toast(errorMessage(err), "error");
    },
  });

  return {
    draft,
    fields,
    pending,
    dirty: Object.keys(pending).length > 0,
    save,
    set: (k: SettingKey, v: string | boolean) => setDraft((d) => ({ ...d, [k]: v })),
    text: (k: SettingKey) => (typeof draft[k] === "string" ? (draft[k] as string) : ""),
    /** Takes out every value saved here: .env or the defaults count again. */
    resetBody: Object.fromEntries(keys.filter((k) => data.settings[k].source === "admin").map((k) => [k, null])),
  };
}
type Section = ReturnType<typeof useSection>;

const from = (s: { set: boolean; source: string }) => (!s.set ? undefined : s.source === "admin" ? "Saved here" : s.source === "env" ? "From the .env file" : "The usual value");
const secret = (s: { set: boolean; source: string }) => (s.set ? `One is saved${s.source === "env" ? " in the .env file" : ""}. Leave it empty to keep it.` : undefined);

function SectionCard({ title, sub, on, section, children }: { title: string; sub: string; on: boolean; section: Section; children: ReactNode }) {
  const submit = (e: FormEvent) => {
    e.preventDefault();
    section.save.mutate(section.pending);
  };
  return (
    <form className="card col" style={{ gap: 16, padding: 22 }} onSubmit={submit} noValidate>
      <span className="col" style={{ gap: 2 }}>
        <span className="row sb">
          <h2 className="h2">{title}</h2>
          <Tag quiet={!on}>{on ? "Set up" : "Not set up"}</Tag>
        </span>
        <span className="sub">{sub}</span>
      </span>
      {children}
    </form>
  );
}

function Actions({ section, test, testing, testLabel = "Test it", result }: { section: Section; test?: () => void; testing?: boolean; testLabel?: string; result?: Result }) {
  const { confirm } = useFeedback();
  return (
    <>
      {result && (
        <p role="status" className="row in1" style={{ color: result.ok ? "var(--good)" : "var(--bad)", fontWeight: 700, alignItems: "flex-start" }}>
          <Ic n={result.ok ? "check" : "alert"} s={20} w={result.ok ? 3 : 2} />
          <span className="grow" style={{ overflowWrap: "anywhere" }}>
            {result.detail}
          </span>
        </p>
      )}
      <div className="row wrap">
        {test && (
          <Button kind="soft" className="grow" loading={testing} onClick={test}>
            {testLabel}
          </Button>
        )}
        <Button type="submit" className="grow" disabled={!section.dirty} loading={section.save.isPending}>
          {section.dirty ? "Save changes" : "Saved"}
        </Button>
      </div>
      {Object.keys(section.resetBody).length > 0 && (
        <button
          type="button"
          className="lk self-start"
          onClick={async () => {
            if (await confirm({ title: "Take out what's saved here?", body: "The server's .env values, or the usual ones, count again.", confirmLabel: "Take them out", cancelLabel: "Keep them", danger: true })) section.save.mutate(section.resetBody);
          }}
        >
          Use the .env values instead
        </button>
      )}
    </>
  );
}

// ─── Face search ─────────────────────────────────────────────────────────
function Model({ data }: { data: AdminSettings }) {
  const section = useSection(data, SECTIONS.model);
  const { text, set, fields } = section;
  const [result, setResult] = useState<Result>(null);
  const s = data.settings;
  const test = useMutation({
    mutationFn: () => api<{ ok: true; ms: number; faces: number } | { ok: false; error: string }>("/api/admin/settings/test-model", { body: section.pending }),
    onMutate: () => setResult(null),
    onSuccess: (r) => setResult(r.ok ? { ok: true, detail: `It answered in ${(r.ms / 1000).toFixed(1)} seconds, the way it should.` } : { ok: false, detail: r.error }),
    onError: (err) => setResult({ ok: false, detail: errorMessage(err) }),
  });
  const sure = Number(text("model.matchThreshold") || 0.5);
  const words = sure < 0.42 ? "Finds more, some may be wrong" : sure < 0.6 ? "Balanced" : "Very sure, may miss some";
  const ms = text("model.timeoutMs");
  return (
    <SectionCard title="Face search" sub="The service that finds people in photos. InFrame sends each picture to its address, followed by /extract, and gets 512 numbers back for every face." on={s["model.url"].set} section={section}>
      <TextField label="Address" inputMode="url" placeholder="https://faces.example.com" value={text("model.url")} onChange={(e) => set("model.url", e.target.value)} error={fields["model.url"]} hint={from(s["model.url"])} autoComplete="off" />
      <PasswordField label="Secret key, if it has one" autoComplete="off" placeholder={s["model.apiKey"].set ? "Type to replace it" : "None"} value={text("model.apiKey")} onChange={(e) => set("model.apiKey", e.target.value)} error={fields["model.apiKey"]} hint={secret(s["model.apiKey"])} />
      <div className="two">
        <TextField label="Sent in header" value={text("model.apiKeyHeader")} onChange={(e) => set("model.apiKeyHeader", e.target.value)} error={fields["model.apiKeyHeader"]} autoComplete="off" />
        <TextField
          label="Give up after (seconds)"
          type="number"
          inputMode="numeric"
          min={1}
          step={1}
          value={ms === "" ? "" : Number(ms) / 1000}
          onChange={(e) => set("model.timeoutMs", e.target.value === "" ? "" : String(Math.round(Number(e.target.value) * 1000)))}
          error={fields["model.timeoutMs"]}
        />
      </div>
      <div className="col" style={{ gap: 4 }}>
        <label htmlFor="ad-strict" style={{ fontWeight: 700 }}>
          How sure before we say it's someone
        </label>
        <input id="ad-strict" type="range" min={0.3} max={0.8} step={0.01} value={sure} aria-valuetext={`${words}, ${sure.toFixed(2)}`} onChange={(e) => set("model.matchThreshold", e.target.value)} />
        <span className="row sb">
          <b style={{ color: "var(--pk)" }} aria-live="polite">
            {words}
          </b>
          <span className="sub num">{sure.toFixed(2)}</span>
        </span>
        <span className="sub">0.50 suits most models.</span>
        {fields["model.matchThreshold"] && (
          <span role="alert" style={{ color: "var(--bad)", fontWeight: 600 }}>
            {fields["model.matchThreshold"]}
          </span>
        )}
      </div>
      <Actions section={section} test={() => test.mutate()} testing={test.isPending} result={result} />
    </SectionCard>
  );
}

// ─── Google Drive ────────────────────────────────────────────────────────
function Google({ data }: { data: AdminSettings }) {
  const section = useSection(data, SECTIONS.google);
  const { toast } = useFeedback();
  const { text, set, fields } = section;
  const s = data.settings;
  return (
    <SectionCard title="Google Drive" sub="What you need before adding a Google Drive above. It isn't used for signing in." on={s["google.clientId"].set && s["google.clientSecret"].set} section={section}>
      <TextField label="Client ID" placeholder="1234-abc.apps.googleusercontent.com" value={text("google.clientId")} onChange={(e) => set("google.clientId", e.target.value)} error={fields["google.clientId"]} hint={from(s["google.clientId"])} autoComplete="off" />
      <PasswordField
        label="Client secret"
        autoComplete="off"
        placeholder={s["google.clientSecret"].set ? "Type to replace it" : undefined}
        value={text("google.clientSecret")}
        onChange={(e) => set("google.clientSecret", e.target.value)}
        error={fields["google.clientSecret"]}
        hint={secret(s["google.clientSecret"])}
      />
      <div className="col" style={{ gap: 6 }}>
        <b>Return address</b>
        <button
          type="button"
          className="row"
          aria-label="Copy the return address"
          style={{ background: "var(--soft)", borderRadius: 14, minHeight: 50, padding: "0 14px", width: "100%" }}
          onClick={() =>
            copyText(data.googleRedirectUri)
              .then(() => toast("Return address copied."))
              .catch(() => toast("Couldn't copy it. Select it and copy it yourself.", "error"))
          }
        >
          <span className="grow el" style={{ fontWeight: 600 }}>
            {data.googleRedirectUri}
          </span>
          <span className="lk">Copy</span>
        </button>
      </div>
      <details className="note">
        <summary style={{ fontWeight: 700, minHeight: 28, cursor: "pointer" }}>How to get these from Google</summary>
        <ol style={{ listStyle: "decimal", paddingLeft: 20, display: "grid", gap: 6, marginTop: 8 }}>
          <li>
            In the Google Cloud console, turn on the <b>Google Drive API</b>.
          </li>
          <li>
            Set up the OAuth consent screen for <b>External</b> users, then press <b>Publish app</b>. Left in Testing, Google signs InFrame out every 7 days.
          </li>
          <li>
            Under Credentials, make an <b>OAuth client ID</b> for a web application, and give it the return address above.
          </li>
          <li>Save both here. Then press Google Drive under Photo storage, once for each account.</li>
        </ol>
      </details>
      <Actions section={section} />
    </SectionCard>
  );
}

// ─── Email ───────────────────────────────────────────────────────────────
function Smtp({ data }: { data: AdminSettings }) {
  const section = useSection(data, SECTIONS.smtp);
  const { text, set, fields, draft } = section;
  const [result, setResult] = useState<Result>(null);
  const s = data.settings;
  const test = useMutation({
    mutationFn: () => api<{ ok: true; to: string } | { ok: false; error: string }>("/api/admin/settings/test-email", { body: section.pending }),
    onMutate: () => setResult(null),
    onSuccess: (r) => setResult(r.ok ? { ok: true, detail: `Sent to ${r.to}. Check the inbox, and spam.` } : { ok: false, detail: r.error }),
    onError: (err) => setResult({ ok: false, detail: errorMessage(err) }),
  });
  return (
    <SectionCard title="Email" sub="Sends invitations to people who aren't here yet. Until it's set up, emails only go to the server's log." on={s["smtp.host"].set} section={section}>
      <div className="two" style={{ gridTemplateColumns: "minmax(0, 1fr) 96px" }}>
        <TextField label="Mail server" placeholder="smtp.gmail.com" value={text("smtp.host")} onChange={(e) => set("smtp.host", e.target.value)} error={fields["smtp.host"]} hint={from(s["smtp.host"])} autoComplete="off" />
        <TextField label="Port" type="number" inputMode="numeric" value={text("smtp.port")} onChange={(e) => set("smtp.port", e.target.value)} error={fields["smtp.port"]} />
      </div>
      <SwitchLine label="Always use a secure connection" sub="On for port 465, off for 587" on={draft["smtp.secure"] === true} onChange={(v) => set("smtp.secure", v)} />
      <TextField label="User name" value={text("smtp.user")} onChange={(e) => set("smtp.user", e.target.value)} error={fields["smtp.user"]} autoComplete="off" />
      <PasswordField label="Password" autoComplete="new-password" placeholder={s["smtp.pass"].set ? "Type to replace it" : undefined} value={text("smtp.pass")} onChange={(e) => set("smtp.pass", e.target.value)} error={fields["smtp.pass"]} hint={secret(s["smtp.pass"])} />
      <TextField label="Emails come from" placeholder="InFrame <no-reply@yourdomain.com>" value={text("smtp.from")} onChange={(e) => set("smtp.from", e.target.value)} error={fields["smtp.from"]} autoComplete="off" />
      <Actions section={section} test={() => test.mutate()} testing={test.isPending} testLabel="Send me a test" result={result} />
    </SectionCard>
  );
}
