import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { Folder } from "@/lib/types";
import { errorMessage, useFeedback } from "@/components/feedback";
import { Button, Chip, Drawer, TextField } from "@/components/ui";

function NameDrawer({ open, title, start, save, onClose, hint }: { open: boolean; title: string; start: string; save: (name: string) => Promise<unknown>; onClose: () => void; hint?: string }) {
  return (
    <Drawer open={open} onClose={onClose} title={title}>
      <NameForm start={start} save={save} onClose={onClose} hint={hint} />
    </Drawer>
  );
}

function NameForm({ start, save, onClose, hint }: { start: string; save: (name: string) => Promise<unknown>; onClose: () => void; hint?: string }) {
  const [name, setName] = useState(start);
  const { toast } = useFeedback();
  const go = useMutation({ mutationFn: () => save(name.trim()), onSuccess: onClose, onError: (err) => toast(errorMessage(err), "error") });
  return (
    <form
      className="col"
      style={{ gap: 16 }}
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) go.mutate();
      }}
    >
      <TextField data-first label="Album name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="Haldi, Day at the beach" hint={hint} />
      <Button type="submit" loading={go.isPending} disabled={!name.trim()}>
        Save
      </Button>
    </form>
  );
}

/** Hosts can sort an event into albums. */
export function NewAlbum({ eventId, onMade }: { eventId: string; onMade: (f: Folder) => void }) {
  const [open, setOpen] = useState(false);
  const qc = useQueryClient();
  return (
    <>
      <Chip dashed icon="folder" onClick={() => setOpen(true)}>
        New album
      </Chip>
      <NameDrawer
        open={open}
        title="New album"
        start=""
        hint="Photos added to it go into a folder with this name in the event's storage."
        onClose={() => setOpen(false)}
        save={async (name) => {
          const { folder } = await api<{ folder: Folder }>(`/api/events/${eventId}/folders`, { body: { name } });
          await qc.invalidateQueries({ queryKey: ["event", eventId] });
          onMade(folder);
        }}
      />
    </>
  );
}

export function AlbumActions({ folder, eventId, onDeleted }: { folder: Folder; eventId: string; onDeleted: () => void }) {
  const [renaming, setRenaming] = useState(false);
  const qc = useQueryClient();
  const { toast, confirm } = useFeedback();
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["event", eventId] });
    qc.invalidateQueries({ queryKey: ["photos", eventId] });
  };
  const remove = useMutation({
    mutationFn: () => api(`/api/folders/${folder.id}`, { method: "DELETE" }),
    onSuccess: () => {
      refresh();
      onDeleted();
      toast("Album gone. Its photos are still in the event.");
    },
    onError: (err) => toast(errorMessage(err), "error"),
  });
  return (
    <span className="row" style={{ gap: 4 }}>
      <button type="button" className="lk" style={{ padding: "0 8px" }} onClick={() => setRenaming(true)}>
        Rename
      </button>
      <button
        type="button"
        className="lk"
        style={{ padding: "0 8px", color: "var(--bad)" }}
        disabled={remove.isPending}
        onClick={async () => {
          const ok = await confirm({
            title: `Delete the album ${folder.name}?`,
            body: "The photos stay in the event, under Everyone. Nothing is deleted from storage.",
            confirmLabel: "Delete album",
            cancelLabel: "Keep",
            danger: true,
          });
          if (ok) remove.mutate();
        }}
      >
        Delete album
      </button>
      <NameDrawer
        open={renaming}
        title="Rename this album"
        start={folder.name}
        onClose={() => setRenaming(false)}
        save={async (name) => {
          await api(`/api/folders/${folder.id}`, { method: "PATCH", body: { name } });
          refresh();
        }}
      />
    </span>
  );
}
