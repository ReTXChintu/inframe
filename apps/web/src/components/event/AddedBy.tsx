import { useAuth } from "@/lib/auth";
import { photosAndVideos, plural, ROLL, rollProgress } from "@/lib/format";
import { useAddedBy } from "@/lib/queries";
import type { EventDetail } from "@/lib/types";
import { errorMessage } from "@/components/feedback";
import { Avatar, Button, Drawer, ErrorNote, Ic, Waiting } from "@/components/ui";

/** Who added what, counted in rolls of film. */
export function AddedByDrawer({ event, open, onClose, onInvite }: { event: EventDetail; open: boolean; onClose: () => void; onInvite?: () => void }) {
  const { me } = useAuth();
  const { data, error, isLoading } = useAddedBy(event.id, open);
  const quiet = Math.max(0, event.counts.members - (data?.addedBy.length ?? 0));
  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Who added what"
      footer={
        onInvite && (
          <Button kind="soft" icon="invite" className="grow" onClick={onInvite}>
            Invite more people
          </Button>
        )
      }
    >
      <p className="sub" style={{ fontSize: 14 }}>
        Every {ROLL} photos fill one roll.
      </p>
      {isLoading && <Waiting heights={[64, 64, 64]} />}
      {error && <ErrorNote>{errorMessage(error)}</ErrorNote>}
      {data && (
        <ul>
          {data.addedBy.map((a) => (
            <li key={a.userId} className="line" style={{ alignItems: "flex-start", padding: "12px 0" }}>
              <Avatar name={a.name} src={a.isYou ? me?.self?.selfieUrl : null} size={46} />
              <div className="col grow" style={{ gap: 6 }}>
                <div className="row sb">
                  <b className="el" style={{ fontSize: 16 }}>
                    {a.isYou ? "You" : a.name}
                  </b>
                  <span className="num" style={{ fontWeight: 700, whiteSpace: "nowrap" }}>
                    {photosAndVideos(a.photos, a.videos)}
                  </span>
                </div>
                {a.count > 0 && (
                  <>
                    <span className="bar">
                      <i style={{ width: `${((a.count % ROLL || ROLL) / ROLL) * 100}%` }} />
                    </span>
                    <span className="sub num">{rollProgress(a.count)}</span>
                  </>
                )}
              </div>
            </li>
          ))}
          {data.unknown > 0 && (
            <li className="line">
              <span className="av" style={{ width: 46, height: 46, background: "var(--soft)", color: "var(--ink)" }}>
                <Ic n="cloud" />
              </span>
              <b className="grow">Straight from the storage folder</b>
              <span className="num" style={{ fontWeight: 700 }}>
                {plural(data.unknown, "file")}
              </span>
            </li>
          )}
        </ul>
      )}
      {data && quiet > 0 && <p className="sub">{plural(quiet, "person hasn't", "people haven't")} added any yet.</p>}
    </Drawer>
  );
}
