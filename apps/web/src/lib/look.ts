import { useSyncExternalStore } from "react";

/* Which of the three looks this browser uses. index.html sets it before the first paint; keep the two in step. */
export type Look = "pop" | "night" | "clean";

export const LOOKS: { id: Look; name: string; sub: string }[] = [
  { id: "pop", name: "Pop", sub: "Pink and sky blue" },
  { id: "night", name: "Night", sub: "Dark, easy on the eyes" },
  { id: "clean", name: "Clean", sub: "White and quiet" },
];

const KEY = "inframe:look";
const BAR: Record<Look, string> = { pop: "#ffffff", night: "#1c1618", clean: "#ffffff" };
const listeners = new Set<() => void>();

function stored(): Look {
  try {
    const v = localStorage.getItem(KEY);
    if (v === "pop" || v === "night" || v === "clean") return v;
    // People who had picked the dark theme before the redesign keep a dark app.
    return localStorage.getItem("inframe:theme") === "dark" ? "night" : "pop";
  } catch {
    return "pop";
  }
}

let look = stored();

export function applyLook() {
  document.documentElement.dataset.look = look;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", BAR[look]);
}

export function setLook(next: Look) {
  look = next;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    /* private window: it lasts until the tab closes */
  }
  applyLook();
  for (const l of listeners) l();
}

export const useLook = () =>
  useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => look,
  );
