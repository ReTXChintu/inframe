import { useState } from "react";
import { useNavigate, useParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { dayOf, firstName, longDay, num, plural, prettyCode, shortDates } from "@/lib/format";
import type { EventPreview } from "@/lib/types";
import { errorMessage, useFeedback } from "@/components/feedback";
import { KIND_SCENES, PaintedPrints, PILE } from "@/components/Painted";
import { Avatar, BackLink, Button, LinkButton, Note, useTitle, Waiting } from "@/components/ui";

const LEN = 8;
const WRONG = "That code doesn't work. Check it, or ask the host for a new one.";

/** The code in what was typed or pasted: a code, or the host's whole link. Only letters and numbers a code can have. */
function readCode(raw: string) {
  const fromLink = raw.match(/\/join\/([A-Za-z0-9-]+)/)?.[1];
  return (fromLink ?? raw)
    .toUpperCase()
    .replace(/[^A-HJ-NP-Z2-9]/g, "")
    .slice(0, LEN);
}

export function JoinCodePage() {
  useTitle("Join an event");
  return <AskCode />;
}

function AskCode({ start = "", wrong }: { start?: string; wrong?: string }) {
  const navigate = useNavigate();
  const [code, setCode] = useState(start);
  const [error, setError] = useState(wrong ?? null);
  return (
    <div className="jng in1">
      <form
        className="col"
        style={{ background: "var(--hero)", color: "var(--ht)", borderRadius: 32, padding: "clamp(22px, 3vw, 34px)", justifyContent: "center", gap: 16 }}
        onSubmit={(e) => {
          e.preventDefault();
          if (code.length < LEN) return setError(`The code has ${LEN} letters and numbers, like ABCD-2345.`);
          // The same code again isn't a new page: ask for it again all the same.
          navigate(`/join/${code}`, { state: { at: Date.now() } });
        }}
      >
        <span style={{ "--pk": "var(--ht)" } as React.CSSProperties}>
          <BackLink to="/" label="Back" />
        </span>
        <h1 className="bigt" style={{ fontSize: "clamp(38px, 4.6vw, 68px)" }}>
          Got a code?
        </h1>
        <p style={{ fontSize: 17, color: "var(--hs)" }}>The host has it under Invite. If they sent a link, just open it.</p>
        <div className="col" style={{ gap: 8, marginTop: 8 }}>
          <label htmlFor="jn-code" style={{ fontWeight: 700 }}>
            Type the code
          </label>
          <input
            id="jn-code"
            className="inp num"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            autoFocus
            placeholder="ABCD-2345"
            value={prettyCode(code)}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "jn-note" : undefined}
            onChange={(e) => {
              setError(null);
              setCode(readCode(e.target.value));
            }}
            style={{ fontSize: "clamp(25px, 2.6vw, 32px)", fontWeight: 800, letterSpacing: ".1em", minHeight: 78, textAlign: "center" }}
          />
          {error && (
            <p id="jn-note" role="alert" style={{ background: "var(--card)", color: "var(--bad)", fontWeight: 700, padding: "10px 14px", borderRadius: 12 }}>
              {error}
            </p>
          )}
        </div>
        <Button type="submit" kind="hero" size="tall">
          Find the event
        </Button>
      </form>
      <div className="wid relative overflow-hidden" style={{ borderRadius: 32, minHeight: 420, background: "var(--a)" }}>
        <PaintedPrints scenes={[2, 4, 5, 1, 0]} spots={PILE.map((p) => ({ ...p, x: 10 + p.x * 0.8, w: p.w * 0.8 }))} />
        <span className="absolute inset-0" style={{ background: "linear-gradient(transparent 46%, rgba(14,5,8,.84))" }} />
        <span className="col absolute" style={{ left: 30, right: 30, bottom: 28, color: "#ffffff", gap: 6 }}>
          <b className="h" style={{ fontSize: 36 }}>
            There's a seat for you
          </b>
          <span style={{ fontSize: 16, maxWidth: 460 }}>Everyone's photos, in one place. One selfie, and yours find you.</span>
        </span>
      </div>
    </div>
  );
}

export function JoinPage() {
  const { code = "" } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { me } = useAuth();
  const { toast } = useFeedback();
  const preview = useQuery({
    queryKey: ["join", code],
    retry: false,
    gcTime: 0,
    queryFn: () => api<{ event: EventPreview; isMember: boolean }>(`/api/join/${encodeURIComponent(code)}`),
  });
  const event = preview.data?.event;
  useTitle(event ? `Join ${event.name}` : "Join an event");
  const join = useMutation({
    mutationFn: () => api<{ eventId: string; matched: number }>(`/api/join/${encodeURIComponent(code)}`, { method: "POST" }),
    onSuccess: ({ eventId, matched }) => {
      for (const key of ["events", "me", "invites"]) qc.invalidateQueries({ queryKey: [key] });
      toast(welcome(event!, matched, Boolean(me?.self?.hasSelfie)));
      navigate(`/events/${eventId}`, { replace: true });
    },
    onError: (err) => toast(errorMessage(err), "error"),
  });

  if (preview.isLoading) return <Waiting heights={[420]} label="Looking for the event" />;
  if (!preview.data) {
    const wrong = preview.error instanceof ApiError && preview.error.status === 404 ? WRONG : errorMessage(preview.error);
    return <AskCode key={code} start={readCode(code)} wrong={wrong} />;
  }
  return <EventInviteCard event={preview.data.event} isMember={preview.data.isMember} onJoin={() => join.mutate()} joining={join.isPending} another />;
}

/** What to say on the way in. */
export const welcome = (e: EventPreview, matched: number, hasSelfie: boolean) =>
  matched > 0 ? `You're in. You're already in ${plural(matched, "photo")}.` : hasSelfie && e.photoCount > 0 ? `You're in. We're looking for you in ${plural(e.photoCount, "photo")}.` : `You're in ${e.name}.`;

const JOIN_SPOTS = [
  { x: 4, y: 6, w: 44, r: -7 },
  { x: 50, y: 16, w: 42, r: 6 },
  { x: 22, y: 46, w: 46, r: -2 },
];

/** What a code or an invitation opens. Its photos stay hidden until you're in, so the picture is painted. */
export function EventInviteCard({ event, isMember, onJoin, joining, note, another }: { event: EventPreview; isMember: boolean; onJoin: () => void; joining: boolean; note?: string; another?: boolean }) {
  const one = dayOf(event.startsOn);
  const dates = one && (!event.endsOn || event.endsOn === event.startsOn) ? longDay(one) : shortDates(event.startsOn, event.endsOn);
  const counts = [plural(event.memberCount, "person", "people"), event.photoCount > 0 && `${num(event.photoCount)} ${event.photoCount === 1 ? "photo" : "photos"}`].filter(Boolean).join(", ");
  const scenes = KIND_SCENES[event.kind];
  return (
    <div className="jng in1">
      <div className="big relative overflow-hidden joinpic" style={{ borderRadius: 32, background: "var(--a)" }}>
        <PaintedPrints scenes={[scenes[2]!, scenes[0]!, scenes[1]!]} spots={JOIN_SPOTS} />
      </div>
      <div className="col in1" style={{ justifyContent: "center", gap: 14, padding: "10px clamp(0px, 1.6vw, 20px)" }}>
        <span className="row" style={{ gap: 10, fontSize: 16, fontWeight: 600 }}>
          <Avatar name={event.ownerName} size={44} />
          {firstName(event.ownerName)} is hosting
        </span>
        <h1 className="bigt">{event.name}</h1>
        <p className="num" style={{ fontSize: 18, color: "var(--sub)" }}>
          {dates && `${dates}. `}
          {counts}.
        </p>
        {note && <Note icon="info">{note}</Note>}
        <div className="row wrap" style={{ marginTop: 12 }}>
          {isMember ? (
            <LinkButton to={`/events/${event.id}`} size="tall">
              You're in. Open it
            </LinkButton>
          ) : (
            <Button size="tall" loading={joining} onClick={onJoin}>
              Join and see the photos
            </Button>
          )}
          {another && (
            <LinkButton to="/join" kind="soft" size="tall">
              Use another code
            </LinkButton>
          )}
        </div>
      </div>
    </div>
  );
}
