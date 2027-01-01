import { useNavigate, useParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { EventPreview } from "@/lib/types";
import { errorMessage, useFeedback } from "@/components/feedback";
import { Empty, LinkButton, useTitle, Waiting } from "@/components/ui";
import { EventInviteCard, welcome } from "./Join";

/** Landing page for the link in an invite email. */
export function InvitePage() {
  const { token = "" } = useParams();
  const { me, user } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { toast } = useFeedback();
  const q = useQuery({
    queryKey: ["invite-token", token],
    retry: false,
    queryFn: () =>
      api<{ invite: { id: string; role: "cohost" | "member"; email: string; forYou: boolean }; event: EventPreview; isMember: boolean }>(`/api/invites/token/${encodeURIComponent(token)}`),
  });
  useTitle(q.data ? `Join ${q.data.event.name}` : "Invitation");
  const accept = useMutation({
    mutationFn: () => api<{ eventId: string; matched: number }>(`/api/invites/token/${encodeURIComponent(token)}/accept`, { method: "POST" }),
    onSuccess: ({ eventId, matched }) => {
      for (const key of ["events", "me", "invites"]) qc.invalidateQueries({ queryKey: [key] });
      toast(welcome(q.data!.event, matched, Boolean(me?.self?.hasSelfie)));
      navigate(`/events/${eventId}`, { replace: true });
    },
    onError: (err) => toast(errorMessage(err), "error"),
  });

  if (q.isLoading) return <Waiting heights={[420]} label="Opening your invitation" />;
  if (!q.data) {
    return (
      <Empty icon="mail" title="This invitation doesn't work any more" action={<LinkButton to="/">Go to your events</LinkButton>}>
        It may have run out or been used already. Ask the host to send a new one.
      </Empty>
    );
  }
  const { invite, event, isMember } = q.data;
  const note = [
    invite.role === "cohost" && "You'd be a co-host: you can manage photos, albums and guests.",
    !invite.forYou && `This went to ${invite.email}. You're signed in as ${user?.email}, so that's who joins.`,
  ]
    .filter(Boolean)
    .join(" ");
  return <EventInviteCard event={event} isMember={isMember} onJoin={() => accept.mutate()} joining={accept.isPending} note={note || undefined} />;
}
