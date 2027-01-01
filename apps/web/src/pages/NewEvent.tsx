import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "@/lib/api";
import { KIND_LABEL, shortDates } from "@/lib/format";
import type { EventDetail, EventKind } from "@/lib/types";
import { Calendar, calendarHint } from "@/components/Calendar";
import { errorMessage, useFeedback } from "@/components/feedback";
import { emptyStorageChoice, StoragePicker, storageReady, useStorageReturn, type StorageChoice } from "@/components/StoragePicker";
import { Button, Ic, IconButton, KIND_ICON, useTitle } from "@/components/ui";

const DRAFT_KEY = "inframe:new-event";
const KINDS: EventKind[] = ["trip", "wedding", "party", "other"];
/** The print's picture, in each kind's own colours. */
const TINT: Record<EventKind, [string, string]> = { trip: ["#a9e4ff", "#062a3c"], wedding: ["#ffc2d1", "#7a0d33"], party: ["#ffd36e", "#4b2b00"], other: ["#cfeedd", "#0b4a30"] };

interface Draft {
  name: string;
  kind: EventKind;
  startsOn: string;
  endsOn: string;
  storage: StorageChoice;
}

function loadDraft(): Draft {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    /* ignore */
  }
  return { name: "", kind: "trip", startsOn: "", endsOn: "", storage: emptyStorageChoice };
}

export function NewEventPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { toast } = useFeedback();
  // Google's sign-in leaves the page and comes back: the form waits in sessionStorage.
  const [draft, setDraft] = useState<Draft>(loadDraft);
  const [fields, setFields] = useState<Record<string, string>>({});
  useStorageReturn();
  useTitle("New event");

  useEffect(() => {
    try {
      sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    } catch {
      /* ignore */
    }
  }, [draft]);

  const later = !draft.storage.connectionId;
  const create = useMutation({
    mutationFn: () =>
      api<{ event: EventDetail }>("/api/events", {
        body: {
          name: draft.name.trim(),
          kind: draft.kind,
          startsOn: draft.startsOn || null,
          endsOn: draft.endsOn || draft.startsOn || null,
          storage: later ? null : { connectionId: draft.storage.connectionId, folder: draft.storage.mode === "existing" ? draft.storage.folder.trim() : null },
        },
      }),
    onSuccess: ({ event }) => {
      try {
        sessionStorage.removeItem(DRAFT_KEY);
      } catch {
        /* ignore */
      }
      qc.invalidateQueries({ queryKey: ["events"] });
      toast(`${event.name} is ready. Invite people next.`);
      navigate(`/events/${event.id}?share=1`, { replace: true });
    },
    onError: (err) => {
      if (err instanceof ApiError && Object.keys(err.fields).length) setFields(err.fields);
      else toast(errorMessage(err), "error");
    },
  });

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => ({ ...d, [key]: value }));
  function submit() {
    setFields({});
    if (!draft.name.trim()) {
      setFields({ name: "Give it a name first" });
      document.getElementById("ne-name")?.focus();
      return;
    }
    if (!later && !storageReady(draft.storage)) return toast("Paste the folder link first.", "error");
    create.mutate();
  }

  const named = draft.name.trim();
  const [bg, fg] = TINT[draft.kind];
  const dateError = fields.startsOn ?? fields.endsOn;
  return (
    <div className="col in1" style={{ gap: 22 }}>
      <div className="row" style={{ gap: 6, marginLeft: -10 }}>
        <IconButton label="Back" icon="back" s={24} onClick={() => navigate(-1)} />
        <h1 className="bigt page">New event</h1>
      </div>
      <div className="neg">
        <div className="col nebx" style={{ background: "var(--hero)", borderRadius: 32, alignSelf: "stretch", alignItems: "center", justifyContent: "center", padding: "30px 20px" }} aria-hidden>
          <span style={{ background: "#ffffff", borderRadius: 10, padding: "14px 14px 0", width: "min(330px, 86%)", transform: "rotate(-4deg)", boxShadow: "0 18px 44px rgba(38,9,15,.32)", display: "block" }}>
            <span className="flex items-center justify-center" style={{ aspectRatio: 1.06, borderRadius: 4, background: bg, color: fg, transition: "background .8s, color .8s" }}>
              <span key={draft.kind} className="pop">
                <Ic n={KIND_ICON[draft.kind]} s={96} w={1.4} />
              </span>
            </span>
            <span className="col" style={{ gap: 2, padding: "16px 4px 20px", color: "#26090f", textAlign: "center" }}>
              <b className="h el" style={{ fontSize: 23, opacity: named ? 1 : 0.55, lineHeight: 1.25 }}>
                {named || "Your event"}
              </b>
              <span className="num" style={{ fontSize: 14, color: "#6e4650" }}>
                {shortDates(draft.startsOn || null, draft.endsOn || null) ?? "No dates yet"}
              </span>
            </span>
          </span>
        </div>

        <div className="col" style={{ gap: 24 }}>
          <form
            className="col"
            style={{ gap: 8 }}
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <label htmlFor="ne-name" className="h" style={{ fontSize: 23, alignSelf: "flex-start" }}>
              What shall we call it?
            </label>
            <input
              id="ne-name"
              className="inp"
              style={{ minHeight: 58, fontSize: 18 }}
              maxLength={100}
              placeholder="Holi at Aarav's"
              autoComplete="off"
              autoFocus
              value={draft.name}
              onChange={(e) => {
                setFields({});
                set("name", e.target.value);
              }}
              aria-invalid={fields.name ? true : undefined}
              aria-describedby={fields.name ? "ne-name-note" : undefined}
            />
            {fields.name && (
              <p id="ne-name-note" role="alert" style={{ color: "var(--bad)", fontWeight: 600 }}>
                {fields.name}
              </p>
            )}
          </form>
          <div className="col" style={{ gap: 10 }} role="group" aria-labelledby="ne-kind">
            <h2 id="ne-kind" className="h" style={{ fontSize: 23 }}>
              What is it?
            </h2>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              {KINDS.map((k) => {
                const on = k === draft.kind;
                return (
                  <button key={k} type="button" aria-pressed={on} onClick={() => set("kind", k)} className="row" style={{ minHeight: 60, borderRadius: 16, padding: "0 16px", background: on ? "var(--p)" : "var(--soft)", color: on ? "var(--pt)" : "var(--ink)", fontWeight: 700 }}>
                    <Ic n={KIND_ICON[k]} />
                    {KIND_LABEL[k]}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="col" style={{ gap: 10 }}>
            <span className="col" style={{ gap: 2 }}>
              <h2 className="h" style={{ fontSize: 23 }}>
                Where should photos be kept?
              </h2>
              <span className="sub">In your own account, at full size. You can pick this later, before anyone adds photos.</span>
            </span>
            <StoragePicker value={draft.storage} onChange={(storage) => set("storage", storage)} returnTo="/events/new" eventName={draft.name} />
          </div>
        </div>

        <div className="col" style={{ gap: 10 }}>
          <span className="col" style={{ gap: 2 }}>
            <h2 className="h" style={{ fontSize: 23 }}>
              When is it?
            </h2>
            <span className="sub" role="status">
              {calendarHint(draft.startsOn, draft.endsOn)}
            </span>
          </span>
          <Calendar from={draft.startsOn} to={draft.endsOn} onChange={(startsOn, endsOn) => setDraft((d) => ({ ...d, startsOn, endsOn }))} />
          {dateError && (
            <p role="alert" style={{ color: "var(--bad)", fontWeight: 600 }}>
              {dateError}
            </p>
          )}
          <Button size="tall" style={{ marginTop: 10 }} loading={create.isPending} onClick={submit}>
            {later ? "Create it, pick storage later" : "Create event"}
          </Button>
        </div>
      </div>
    </div>
  );
}
