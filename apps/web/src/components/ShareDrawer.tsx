import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import QRCode from "qrcode";
import { api } from "@/lib/api";
import { copyText } from "@/lib/clipboard";
import { plural, prettyCode } from "@/lib/format";
import type { EventDetail } from "@/lib/types";
import { errorMessage, useFeedback } from "./feedback";
import { AnchorButton, Button, Choices, Drawer, Note, TextArea } from "./ui";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** A QR to point a phone at, the code, a link to send, and emails for the host. */
export function ShareDrawer({ event, open, onClose }: { event: EventDetail; open: boolean; onClose: () => void }) {
  return (
    <Drawer open={open} onClose={onClose} title={`Invite people to ${event.name}`}>
      <Inside event={event} />
    </Drawer>
  );
}

function Inside({ event }: { event: EventDetail }) {
  const { toast } = useFeedback();
  const [qr, setQr] = useState<string | null>(null);
  const [copied, setCopied] = useState<"link" | "code" | null>(null);
  const code = event.joinCode;
  const link = code ? `${window.location.origin}/join/${code}` : null;

  useEffect(() => {
    if (!link) return;
    QRCode.toDataURL(link, { margin: 1, width: 640, errorCorrectionLevel: "M", color: { dark: "#26090f", light: "#ffffff" } })
      .then(setQr)
      .catch(() => setQr(null));
  }, [link]);

  async function copy(text: string, what: "link" | "code") {
    try {
      await copyText(text);
      setCopied(what);
      window.setTimeout(() => setCopied(null), 2200);
    } catch {
      toast("Your browser didn't let us copy it. Select it and copy it yourself.", "error");
    }
  }

  const words = `Join ${event.name} on InFrame. Add your photos, and find the ones you're in.`;
  return (
    <>
      {link && code ? (
        <>
          {/* Dark on white in every look, so any camera can read it. */}
          <div className="col" style={{ background: "#ffffff", color: "#26090f", borderRadius: 24, padding: 18, alignItems: "center", gap: 10, border: "1px solid var(--line)" }}>
            {qr ? <img src={qr} alt={`QR code to join ${event.name}`} style={{ width: "min(100%, 230px)", aspectRatio: 1 }} /> : <div style={{ width: 230, height: 230 }} />}
            <span style={{ fontSize: 13.5, fontWeight: 600, color: "#6e4650" }}>Point a phone's camera at it</span>
            <b className="h num" style={{ fontSize: 34, letterSpacing: "0.06em" }} aria-label={`Code ${prettyCode(code)}`}>
              {prettyCode(code)}
            </b>
          </div>
          <div className="grid grid-cols-2" style={{ gap: 8 }}>
            <Button icon={copied === "link" ? "check" : "link"} onClick={() => copy(link, "link")}>
              {copied === "link" ? "Copied" : "Copy link"}
            </Button>
            <Button kind="soft" icon={copied === "code" ? "check" : "qr"} onClick={() => copy(code, "code")}>
              {copied === "code" ? "Copied" : "Copy code"}
            </Button>
            <AnchorButton kind="soft" icon="share" href={`https://wa.me/?text=${encodeURIComponent(`${words} ${link}`)}`} target="_blank" rel="noreferrer">
              WhatsApp
            </AnchorButton>
            {qr && (
              <AnchorButton kind="soft" icon="save" href={qr} download={`${event.name}, InFrame QR.png`}>
                Save the QR
              </AnchorButton>
            )}
            {"share" in navigator && (
              <Button kind="soft" icon="out" className="col-span-2" onClick={() => navigator.share({ title: event.name, text: words, url: link }).catch(() => {})}>
                Send it another way
              </Button>
            )}
          </div>
        </>
      ) : (
        <Note icon="lock">Joining with a code is turned off here. {event.isHost ? "Turn it on in the event's settings, or invite people by email." : "Ask the host to invite you and others."}</Note>
      )}
      {event.isHost && <ByEmail event={event} />}
    </>
  );
}

function ByEmail({ event }: { event: EventDetail }) {
  const qc = useQueryClient();
  const { toast } = useFeedback();
  const [text, setText] = useState("");
  const [role, setRole] = useState<"member" | "cohost">("member");
  const emails = text
    .split(/[\s,;]+/)
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  const wrong = emails.filter((e) => !EMAIL_RE.test(e));
  const invite = useMutation({
    mutationFn: () => api<{ sent: number; skipped: string[] }>(`/api/events/${event.id}/invites`, { body: { emails, role } }),
    onSuccess: ({ sent, skipped }) => {
      setText("");
      qc.invalidateQueries({ queryKey: ["invites", event.id] });
      toast(sent ? `Invited ${plural(sent, "person", "people")}.${skipped.length ? ` ${skipped.length} already here.` : ""}` : "They're all here already.");
    },
    onError: (err) => toast(errorMessage(err), "error"),
  });
  return (
    <form
      className="col"
      style={{ gap: 12, borderTop: "1px solid var(--line)", paddingTop: 16 }}
      onSubmit={(e) => {
        e.preventDefault();
        if (emails.length && !wrong.length) invite.mutate();
      }}
    >
      <TextArea
        label="Or invite by email"
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={2}
        placeholder="priya@example.com, rahul@example.com"
        // Only once they've moved on to the next address: half an email isn't a mistake yet.
        error={wrong.length && /[\s,;]$/.test(text) ? `Check ${wrong.join(", ")}` : null}
        hint="They get a link. If they're new, signing in makes their account."
      />
      {event.isOwner && (
        <Choices
          label="Invite them as"
          value={role}
          onChange={setRole}
          options={[
            { value: "member", label: "Guest" },
            { value: "cohost", label: "Co-host" },
          ]}
        />
      )}
      {role === "cohost" && <p className="sub">A co-host can change settings, invite people and delete any photo.</p>}
      <Button type="submit" kind="soft" icon="mail" disabled={!emails.length || wrong.length > 0} loading={invite.isPending}>
        {emails.length > 1 ? `Send ${emails.length} invites` : "Send invite"}
      </Button>
    </form>
  );
}
