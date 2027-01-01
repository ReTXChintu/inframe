import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { plural } from "@/lib/format";
import { errorMessage, useFeedback } from "./feedback";

/** The same photo can be on screen from several lists at once: change it in all of them. */
function patchPhotos(node: unknown, ids: Set<string>, change: object): unknown {
  if (Array.isArray(node)) {
    let hit = false;
    const next = node.map((x) => {
      const y = patchPhotos(x, ids, change);
      hit ||= y !== x;
      return y;
    });
    return hit ? next : node;
  }
  if (!node || typeof node !== "object") return node;
  const o = node as Record<string, unknown>;
  if (typeof o.id === "string" && "favorite" in o) return ids.has(o.id) ? { ...o, ...change } : o;
  let out = o;
  for (const k of Object.keys(o)) {
    const v = patchPhotos(o[k], ids, change);
    if (v !== o[k]) out = { ...out, [k]: v };
  }
  return out;
}

function setFavorite(qc: QueryClient, ids: string[], favorite: boolean) {
  const set = new Set(ids);
  for (const key of ["photos", "photo", "events", "memories"]) qc.setQueriesData({ queryKey: [key] }, (data: unknown) => patchPhotos(data, set, { favorite }));
}

/** Favourite, save and delete: shared by the rows, the choosing bar and the viewer. */
export function usePhotoActions() {
  const qc = useQueryClient();
  const { toast, confirm } = useFeedback();

  const refresh = () => {
    for (const key of ["photos", "event", "events", "photo"]) qc.invalidateQueries({ queryKey: [key] });
  };

  const favorite = useMutation({
    mutationFn: ({ ids, value }: { ids: string[]; value: boolean }) => api("/api/photos/favorite", { body: { photoIds: ids, favorite: value } }),
    // The heart fills under your finger; the server catches up.
    onMutate: ({ ids, value }) => setFavorite(qc, ids, value),
    onSuccess: refresh,
    onError: (err, { ids, value }) => {
      setFavorite(qc, ids, !value);
      toast(errorMessage(err), "error");
    },
  });

  const remove = useMutation({
    mutationFn: (ids: string[]) => api<{ deleted: string[]; failed: { id: string; error: string }[] }>("/api/photos/delete", { body: { photoIds: ids } }),
    onSuccess: (res) => {
      refresh();
      if (res.failed.length) toast(`${plural(res.failed.length, "file")} couldn't be deleted. ${res.failed[0]!.error}`, "error");
      else toast(`${plural(res.deleted.length, "file")} deleted for everyone.`);
    },
    onError: (err) => toast(errorMessage(err), "error"),
  });

  async function download(ids: string[]) {
    try {
      const { url } = await api<{ url: string }>("/api/downloads", { body: { photoIds: ids } });
      // A plain navigation lets the browser stream the zip straight to disk.
      const a = document.createElement("a");
      a.href = url;
      a.rel = "noopener";
      document.body.append(a);
      a.click();
      a.remove();
      toast(`Getting ${plural(ids.length, "file")} ready. Your browser saves them as one zip.`, "info");
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  }

  /** One file as itself, at full size; the zip if it isn't ready on its own. */
  function save(p: { id: string; originalUrl: string | null }) {
    if (p.originalUrl) window.location.assign(`${p.originalUrl}&dl=1`);
    else download([p.id]);
  }

  async function confirmDelete(ids: string[], onDone?: () => void) {
    const ok = await confirm({
      title: ids.length === 1 ? "Delete this for everyone?" : `Delete ${plural(ids.length, "file")} for everyone?`,
      body: `${ids.length === 1 ? "It goes" : "They go"} from the event for everyone in it. The full-size ${ids.length === 1 ? "file moves" : "files move"} to the trash of the Drive or MEGA folder.`,
      confirmLabel: "Delete",
      cancelLabel: "Keep",
      danger: true,
    });
    if (ok) remove.mutate(ids, { onSuccess: () => onDone?.() });
  }

  return { favorite, remove, download, save, confirmDelete };
}

/** A zip holds at most this many. */
export const ZIP_MAX = 500;
