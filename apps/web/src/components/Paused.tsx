import { useAuth } from "@/lib/auth";
import type { EventDetail, StoragePaused } from "@/lib/types";
import { LinkButton, Note } from "./ui";

/** Why nothing new can be added right now, for anyone. */
export const PAUSED_LINE: Record<StoragePaused, string> = {
  setup: "Whoever runs this InFrame still has to connect a place to keep photos.",
  full: "There's no room left. Whoever runs this InFrame has been told.",
  broken: "InFrame can't reach the place it keeps them. Whoever runs it has been told.",
};

/** Shown on the event of someone who'd otherwise be adding photos. The super admin can go and fix it. */
export function PausedNote({ event }: { event: EventDetail }) {
  const { me } = useAuth();
  const why = event.storage.paused;
  if (!why) return null;
  return (
    <Note
      icon="cloud"
      title="New photos are paused."
      action={
        me?.user.isAdmin && (
          <LinkButton to="/admin#storage" size="sm">
            {why === "setup" ? "Connect an account" : "Open photo storage"}
          </LinkButton>
        )
      }
    >
      {PAUSED_LINE[why]}
    </Note>
  );
}
