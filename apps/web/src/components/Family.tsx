import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { Person } from "@/lib/types";
import { errorMessage, useFeedback } from "./feedback";
import { Button, Chip, Drawer, TextField } from "./ui";

/** You and the people you look for. */
export const usePeople = () => useQuery({ queryKey: ["people"], queryFn: () => api<{ people: Person[] }>("/api/people").then((r) => r.people) });

/** Who InFrame looks for changed: everything that counts faces is asked for again. */
export function useRefreshFaces() {
  const qc = useQueryClient();
  return () => {
    for (const key of ["people", "event", "events", "photos", "me", "memories"]) qc.invalidateQueries({ queryKey: [key] });
  };
}

const KNOWN = ["Mother", "Father", "Partner", "Daughter", "Son", "Grandparent"];

/** A name and who they are to you; a new person goes straight on to their photo. */
export function FamilyDrawer({ person, onClose, onCreated }: { person: Person | "new" | null; onClose: () => void; onCreated: (p: Person) => void }) {
  const refresh = useRefreshFaces();
  const { toast } = useFeedback();
  const isNew = person === "new";
  const [name, setName] = useState("");
  const [relation, setRelation] = useState("");
  const [other, setOther] = useState(false);
  const [last, setLast] = useState<typeof person>(null);
  if (person !== last) {
    setLast(person);
    if (person) {
      const r = person === "new" ? "" : (person.relation ?? "");
      setName(person === "new" ? "" : person.name);
      setRelation(r);
      setOther(Boolean(r) && !KNOWN.includes(r));
    }
  }

  const save = useMutation({
    mutationFn: () => {
      const body = { name: name.trim(), relation: relation.trim() };
      return isNew ? api<{ person: Person }>("/api/people", { body }) : api<{ person: Person }>(`/api/people/${(person as Person).id}`, { method: "PATCH", body });
    },
    onSuccess: ({ person: saved }) => {
      refresh();
      if (isNew) onCreated(saved);
      else onClose();
    },
    onError: (err) => toast(errorMessage(err), "error"),
  });

  const self = person !== null && person !== "new" && person.kind === "self";
  return (
    <Drawer open={person !== null} onClose={onClose} title={isNew ? "Add someone in your family" : "Change name"}>
      <form
        className="col"
        style={{ gap: 18 }}
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim() && !save.isPending) save.mutate();
        }}
      >
        <TextField label={self ? "Your name" : "Their name"} placeholder={self ? undefined : "Maa"} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="off" data-first />
        {!self && (
          <div className="col" role="group" aria-labelledby="who-to-you">
            <b id="who-to-you">Who they are to you</b>
            <div className="row wrap" style={{ gap: 8 }}>
              {KNOWN.map((r) => {
                const on = !other && relation === r;
                return (
                  <Chip
                    key={r}
                    on={on}
                    aria-pressed={on}
                    onClick={() => {
                      setOther(false);
                      setRelation(on ? "" : r);
                    }}
                  >
                    {r}
                  </Chip>
                );
              })}
              <Chip
                on={other}
                aria-pressed={other}
                onClick={() => {
                  setOther(!other);
                  setRelation("");
                }}
              >
                Someone else
              </Chip>
            </div>
          </div>
        )}
        {!self && other && <TextField label="Who are they to you?" placeholder="Cousin" value={relation} onChange={(e) => setRelation(e.target.value)} maxLength={40} autoComplete="off" />}
        <Button type="submit" size="tall" disabled={!name.trim()} loading={save.isPending}>
          {isNew ? "Next: add their photo" : "Save"}
        </Button>
      </form>
    </Drawer>
  );
}
