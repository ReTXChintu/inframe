import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { useMutation } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { firstName, num, plural } from "@/lib/format";
import { useFound } from "@/lib/queries";
import type { Person } from "@/lib/types";
import { errorMessage, useFeedback } from "@/components/feedback";
import { FamilyDrawer, usePeople, useRefreshFaces } from "@/components/Family";
import type { IconName } from "@/components/icons";
import { PhotoRows, useGallery } from "@/components/Photos";
import { SelfieFlow } from "@/components/SelfieFlow";
import { Avatar, Button, Corners, Drawer, ErrorNote, Ic, IconButton, LinkButton, PageHead, Pic, useTitle, Waiting } from "@/components/ui";

type Option = [icon: IconName, label: string, run: () => void];

/** The faces InFrame looks for: yours, and your family's. */
export function PeoplePage() {
  const [params] = useSearchParams();
  const welcome = params.get("welcome") === "1";
  const refresh = useRefreshFaces();
  const { user } = useAuth();
  const { toast, confirm } = useFeedback();
  const { data, error, isLoading, refetch } = usePeople();
  const [selfieFor, setSelfieFor] = useState<Person | null>(null);
  const [editing, setEditing] = useState<Person | "new" | null>(null);
  const [options, setOptions] = useState<Person | null>(null);
  const self = data?.find((p) => p.kind === "self");
  const family = data?.filter((p) => p.kind === "family") ?? [];
  const found = useFound(self?.hasSelfie ? self.id : undefined, { each: 5 }).data;
  const lately = found?.events.flatMap((e) => e.photos).slice(0, 8) ?? [];
  const g = useGallery(lately);
  useTitle("Faces we look for");

  const removePerson = useMutation({
    mutationFn: (p: Person) => api(`/api/people/${p.id}`, { method: "DELETE" }),
    onSuccess: (_, p) => {
      refresh();
      toast(`${p.name} removed`);
    },
    onError: (err) => toast(errorMessage(err), "error"),
  });
  const clearSelfie = useMutation({
    mutationFn: (p: Person) => api(`/api/people/${p.id}/selfie`, { method: "DELETE" }),
    onSuccess: refresh,
    onError: (err) => toast(errorMessage(err), "error"),
  });

  if (isLoading) return <Waiting heights={[60, 380]} label="Loading the faces we look for" />;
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

  const askRemoveSelfie = async (p: Person) => {
    const ok = await confirm({
      title: p.kind === "self" ? "Remove your selfie?" : `Remove the photo of ${p.name}?`,
      body: "We stop looking in every event until there's a new one. The photos stay where they are.",
      confirmLabel: "Remove",
      cancelLabel: "Keep",
      danger: true,
    });
    if (ok) clearSelfie.mutate(p);
  };
  const askRemove = async (p: Person) => {
    if (await confirm({ title: `Remove ${p.name}?`, body: "Their photo here goes, and we stop looking for them. The photos stay in the events.", confirmLabel: "Remove", cancelLabel: "Keep", danger: true })) removePerson.mutate(p);
  };

  return (
    <div className="col in1" style={{ gap: 26 }}>
      <PageHead
        title={welcome ? `Hello, ${firstName(user?.name ?? "") || "you"}` : "Faces we look for"}
        sub={welcome ? "One thing before you start: show us your face once, and we find the photos you're in. You can do it later too." : "Selfies are only used to find photos. Other guests never see them."}
        actions={
          welcome && (
            <LinkButton to="/" kind={self?.hasSelfie ? "p" : "soft"} size="tall">
              {self?.hasSelfie ? "Go to my events" : "Skip for now"}
            </LinkButton>
          )
        }
      />
      <div className="pplg">
        {self && (
          <section className="col" style={{ background: "var(--hero)", color: "var(--ht)", borderRadius: 32, padding: "clamp(20px, 2.6vw, 30px)", gap: 20 }}>
            <div className="row wrap" style={{ gap: 20 }}>
              <span className="vf" style={{ width: "clamp(120px, 15vw, 196px)", aspectRatio: 1 }}>
                <Corners />
                {self.selfieUrl ? <Avatar name={self.name} src={self.selfieUrl} size={100} style={{ width: "80%", height: "80%", fontSize: 52 }} /> : <Ic n="user" w={1.2} style={{ width: "50%", height: "50%" }} />}
              </span>
              <div className="col grow" style={{ gap: 4, flexBasis: 170 }}>
                <h2 className="h" style={{ fontSize: "clamp(27px, 2.7vw, 38px)", overflowWrap: "anywhere" }}>
                  {firstName(self.name)}, you
                </h2>
                <p className="num" style={{ color: "var(--hs)", fontSize: 16 }}>
                  {!self.hasSelfie ? "No selfie yet, so we can't find your photos" : self.matchCount === 0 ? "Not found in any photo yet. We keep looking" : `Found in ${plural(self.matchCount, "photo")}`}
                </p>
              </div>
            </div>
            {found && found.events.length > 0 && (
              <div className="col" style={{ gap: 2 }}>
                {found.events.slice(0, 4).map((e) => (
                  <Link key={e.id} to={`/events/${e.id}?view=me`} className="row" style={{ minHeight: 44 }}>
                    <span className="dot" />
                    <span className="el grow" style={{ fontWeight: 600 }}>
                      {e.name}
                    </span>
                    <b className="num">{num(e.count)}</b>
                    <Ic n="next" s={16} />
                  </Link>
                ))}
                {found.events.length > 4 && (
                  <Link to="/photos" className="row" style={{ minHeight: 44, fontWeight: 700 }}>
                    {plural(found.events.length - 4, "more event")}
                    <Ic n="next" s={16} />
                  </Link>
                )}
              </div>
            )}
            <div className="row wrap" style={{ marginTop: "auto" }}>
              <Button kind="hero" icon="cam" onClick={() => setSelfieFor(self)}>
                {self.hasSelfie ? "Take a new selfie" : "Take a selfie"}
              </Button>
              {self.hasSelfie && (
                <Button kind="heroSoft" icon="trash" disabled={clearSelfie.isPending} onClick={() => askRemoveSelfie(self)}>
                  Remove it
                </Button>
              )}
            </div>
          </section>
        )}
        <section className="fam" aria-label="Your family">
          {family.map((p) => {
            const cta = !p.hasSelfie ? "Add a photo" : p.matchCount > 0 ? plural(p.matchCount, "photo") : "Still looking";
            const inside = p.selfieUrl ? (
              <Pic src={p.selfieUrl} className="absolute inset-0" />
            ) : (
              <span className="h absolute inset-0 flex items-center justify-center" style={{ fontSize: 110 }} aria-hidden>
                {p.name.trim()[0]?.toUpperCase()}
              </span>
            );
            const face = { flex: 1, minHeight: 230, position: "relative", background: "var(--a)", color: "var(--at)", overflow: "hidden", display: "block", width: "100%" } as const;
            return (
              <article key={p.id} className="card col" style={{ padding: 0, overflow: "hidden", gap: 0, borderRadius: 32, minHeight: 380 }}>
                {p.hasSelfie ? (
                  <Link to={`/photos?who=${p.id}`} aria-label={`Photos of ${p.name}`} style={face}>
                    {inside}
                  </Link>
                ) : (
                  <button type="button" onClick={() => setSelfieFor(p)} aria-label={`Add a photo of ${p.name}`} style={face}>
                    {inside}
                  </button>
                )}
                <div className="col" style={{ padding: "14px 10px 14px 20px", gap: 4 }}>
                  <div className="row sb">
                    <span className="col grow" style={{ gap: 0 }}>
                      <h2 className="h" style={{ fontSize: 26, overflowWrap: "anywhere" }}>
                        {p.name}
                      </h2>
                      <span className="sub">{p.relation || "Family"}</span>
                    </span>
                    <IconButton label={`Options for ${p.name}`} onClick={() => setOptions(p)}>
                      <Ic n="more" w={3.4} />
                    </IconButton>
                  </div>
                  {p.hasSelfie ? (
                    <Link to={`/photos?who=${p.id}`} className="lk num self-start">
                      {cta}
                      <Ic n="next" s={16} />
                    </Link>
                  ) : (
                    <button type="button" className="lk self-start" onClick={() => setSelfieFor(p)}>
                      {cta}
                      <Ic n="next" s={16} />
                    </button>
                  )}
                </div>
              </article>
            );
          })}
          <button type="button" onClick={() => setEditing("new")} className="col" style={{ gap: 12, border: "2px dashed var(--line)", borderRadius: 32, padding: 22, justifyContent: "flex-end", minHeight: 220 }}>
            <span className="ib" style={{ background: "var(--p)", color: "var(--pt)", width: 60, height: 60 }}>
              <Ic n="plus" s={28} />
            </span>
            <span className="col" style={{ gap: 3 }}>
              <b className="h" style={{ fontSize: 22 }}>
                Add someone in your family
              </b>
              <span className="sub" style={{ fontSize: 14 }}>
                Kids, parents, partner. They don't need the app.
              </span>
            </span>
          </button>
        </section>
      </div>
      {lately.length > 0 && (
        <section className="col" style={{ gap: 12 }}>
          <div className="row sb">
            <h2 className="h2" style={{ fontSize: 28 }}>
              Lately, you
            </h2>
            <Link to="/photos" className="lk">
              All photos of you
              <Ic n="next" s={18} />
            </Link>
          </div>
          <PhotoRows photos={lately} g={g} maxRows={2} target={[240, 170]} label="Lately, you" />
        </section>
      )}
      {g.layer}

      <Drawer open={options !== null} onClose={() => setOptions(null)} title={options?.name ?? ""}>
        {options && (
          <div>
            {(
              [
                ["edit", "Change name", () => setEditing(options)],
                ["cam", options.hasSelfie ? "Use another photo" : "Add a photo", () => setSelfieFor(options)],
                ...(options.hasSelfie ? [["eyeoff", "Take the photo away, stop looking", () => void askRemoveSelfie(options)] as Option] : []),
                ["trash", `Remove ${options.name}`, () => void askRemove(options)],
              ] satisfies Option[]
            ).map(([icon, label, run]) => (
                <button
                  key={icon}
                  type="button"
                  className="line"
                  style={{ fontWeight: 600, color: icon === "trash" ? "var(--bad)" : undefined }}
                  onClick={() => {
                    setOptions(null);
                    run();
                  }}
                >
                  <Ic n={icon} />
                  {label}
                </button>
            ))}
          </div>
        )}
      </Drawer>
      <SelfieFlow open={Boolean(selfieFor)} person={selfieFor} onClose={() => setSelfieFor(null)} />
      <FamilyDrawer
        person={editing}
        onClose={() => setEditing(null)}
        onCreated={(p) => {
          setEditing(null);
          setSelfieFor(p);
        }}
      />
    </div>
  );
}
