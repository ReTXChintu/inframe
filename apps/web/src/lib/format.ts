import type { Chapter, EventKind, Role } from "./types";

/* How the app says numbers, dates and sizes: the same words the phone app uses (apps/mobile/lib/util/format.dart). */

const grouped = new Intl.NumberFormat("en-IN");
/** 1,284 (and 1,28,400, the way it's written here). */
export const num = (n: number) => grouped.format(n);

export const plural = (n: number, one: string, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;

/** "42 photos, 2 videos", or just the one there is. */
export const photosAndVideos = (photos: number, videos: number) =>
  [(photos > 0 || videos === 0) && plural(photos, "photo"), videos > 0 && plural(videos, "video")].filter(Boolean).join(", ");

/** "photos", "videos" or "files", for a mixed handful. */
export function mediaWord(items: { mediaType: "image" | "video" }[]) {
  const videos = items.filter((x) => x.mediaType === "video").length;
  const word = videos === 0 ? "photo" : videos === items.length ? "video" : "file";
  return items.length === 1 ? word : `${word}s`;
}

const WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];
/** A small number in words: "Three days". */
export const inWords = (n: number) => WORDS[n] ?? num(n);

export const KIND_LABEL: Record<EventKind, string> = { trip: "Trip", wedding: "Wedding", party: "Party", other: "Something else" };
export const ROLE_LABEL: Record<Role, string> = { owner: "Owner", cohost: "Co-host", member: "Guest" };
export const PROVIDER_LABEL = { gdrive: "Google Drive", mega: "MEGA", memory: "Test storage" } as const;
export const PROVIDER_SHORT = { gdrive: "Drive", mega: "MEGA", memory: "storage" } as const;

/** Show a join code as XXXX-XXXX. */
export const prettyCode = (code: string) => code.replace(/(.{4})(?=.)/g, "$1-");

export const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? "";

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("") || "?";

export function formatBytes(n: number | null | undefined): string {
  if (!n) return "—";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let i = 0;
  let v = n;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(v < 10 && i > 0 ? 1 : 0)} ${units[i]}`;
}

/** 75_000 → "1:15", 3_725_000 → "1:02:05". */
export function formatDuration(ms: number | null | undefined): string {
  if (!ms || ms < 0) return "";
  const total = Math.round(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

// ─── Days ────────────────────────────────────────────────────────────────
// A day is a Date at midnight UTC, so a plain "YYYY-MM-DD" never slides to its neighbour.

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const wd = (d: Date) => WEEKDAYS[d.getUTCDay()]!;
const mon = (d: Date) => MONTHS[d.getUTCMonth()]!;
const mon3 = (d: Date) => mon(d).slice(0, 3);
const yr = (d: Date) => d.getUTCFullYear();
const dd = (d: Date) => d.getUTCDate();

export const dayOf = (iso: string | null | undefined): Date | null => (iso ? new Date(`${iso.slice(0, 10)}T00:00:00Z`) : null);
export const today = (now = new Date()) => new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
/** "2027-01-26" */
export const isoDay = (d: Date) => d.toISOString().slice(0, 10);
export const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86_400_000);
export const daysBetween = (a: Date, b: Date) => Math.round((b.getTime() - a.getTime()) / 86_400_000);

/** "23–28 Jan 2027", "30 Jan – 2 Feb 2027", "8 Nov 2026". */
export function shortDates(startsOn: string | null, endsOn: string | null): string | null {
  const a = dayOf(startsOn) ?? dayOf(endsOn);
  const b = dayOf(endsOn) ?? a;
  if (!a || !b) return null;
  const full = (d: Date) => `${dd(d)} ${mon3(d)} ${yr(d)}`;
  if (+a === +b) return full(a);
  if (yr(a) === yr(b) && a.getUTCMonth() === b.getUTCMonth()) return `${dd(a)}–${full(b)}`;
  if (yr(a) === yr(b)) return `${dd(a)} ${mon3(a)} – ${full(b)}`;
  return `${full(a)} – ${full(b)}`;
}

/** "28 January" */
export const dayMonth = (d: Date) => `${dd(d)} ${mon(d)}`;

/** "Saturday, 6 February", with the year unless it's this one's or a few months away. */
export function longDay(d: Date, from?: Date) {
  const near = from && (yr(d) === yr(from) || Math.abs(daysBetween(from, d)) < 120);
  return `${wd(d)}, ${dayMonth(d)}${near ? "" : ` ${yr(d)}`}`;
}
export const weekday = wd;

export type Phase = "undated" | "ahead" | "live" | "over";

/** Where today falls in an event. */
export class When {
  start: Date | null;
  end: Date | null;
  day: Date;
  constructor(e: { startsOn: string | null; endsOn: string | null }, now?: Date) {
    this.start = dayOf(e.startsOn) ?? dayOf(e.endsOn);
    this.end = dayOf(e.endsOn) ?? this.start;
    this.day = today(now);
  }
  get phase(): Phase {
    if (!this.start || !this.end) return "undated";
    return this.day < this.start ? "ahead" : this.day > this.end ? "over" : "live";
  }
  get days() {
    return this.start && this.end ? daysBetween(this.start, this.end) + 1 : 0;
  }
  /** Which day of the event `d` (default: today) is, from 1. Null outside it. */
  nth(d = this.day): number | null {
    if (!this.start || !this.end || d < this.start || d > this.end) return null;
    return daysBetween(this.start, d) + 1;
  }
  get daysToGo() {
    return this.start ? daysBetween(this.day, this.start) : 0;
  }
}

/** "since lunch", "since yesterday", "since 12 January": when you last looked, the way people say it. */
export function sinceWords(since: Date, now = new Date()): string {
  const ago = daysBetween(today(since), today(now));
  const h = since.getHours();
  if (ago <= 0) {
    if (now.getTime() - since.getTime() < 3_600_000) return "in the last hour";
    if (h < 5) return "since last night";
    if (h < 11) return "since this morning";
    if (h < 15) return "since lunch";
    return `since ${h % 12 || 12} ${h < 12 ? "am" : "pm"}`;
  }
  if (ago === 1) return h >= 18 ? "since last night" : "since yesterday";
  const d = today(since);
  if (ago < 7) return `since ${wd(d)}`;
  return `since ${yr(d) === now.getFullYear() ? dayMonth(d) : `${dd(d)} ${mon3(d)} ${yr(d)}`}`;
}

/** A chapter's heading, its quieter date line, and its label in the rail. */
export interface ChapterWords {
  title: string;
  /** "26 January, day 3 of 6". Empty when there's nothing honest to say. */
  date: string;
  railBig: string;
  railSmall: string | null;
}

export function chapterWords(c: Pick<Chapter, "kind" | "title" | "from" | "to">, event: When, now = new Date()): ChapterWords {
  if (c.kind === "later") return { title: "No date", date: "Files that don't say when", railBig: "Other", railSmall: null };
  if (c.kind === "unfiled") return { title: "Not in an album", date: "", railBig: "Other", railSmall: null };
  const a = dayOf(c.from);
  const b = dayOf(c.to);
  const f = (d: Date) => `${wd(d).slice(0, 3)} ${dd(d)} ${mon3(d)}`;
  if (c.kind === "album") {
    return { title: c.title ?? "Album", date: !a || !b ? "" : +a === +b ? f(a) : `${f(a)} to ${f(b)}`, railBig: c.title ?? "Album", railSmall: null };
  }
  if (!a) return { title: "No date", date: "", railBig: "Other", railSmall: null };
  const t = today(now);
  const ago = daysBetween(a, t);
  const nth = event.nth(a);
  const within = nth !== null && event.days > 1 ? `, day ${nth} of ${event.days}` : "";
  const year = yr(a) === yr(t) || (event.days > 0 && event.days <= 31) ? "" : ` ${yr(a)}`;
  const [title, date] =
    ago === 0
      ? ["Today", f(a)]
      : ago === 1
        ? ["Yesterday", f(a)]
        : nth !== null && event.days <= 7
          ? [wd(a), dayMonth(a) + year]
          : [dayMonth(a), wd(a) + year];
  return { title, date: date + within, railBig: String(dd(a)), railSmall: ago === 0 ? "Today" : wd(a).slice(0, 3) };
}

// takenAt is the camera's own clock, sent as if it were UTC: read it back the same way.
export const clock = (iso: string) => {
  const d = new Date(iso);
  const h = d.getUTCHours();
  return `${h % 12 || 12}:${String(d.getUTCMinutes()).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
};
/** "Tue 26 Jan 2027, 6:21 pm" on the camera's clock. */
export function takenLine(iso: string | null, withYear = false) {
  if (!iso) return "No date on the file";
  const d = new Date(iso);
  return `${wd(d).slice(0, 3)} ${dd(d)} ${mon3(d)}${withYear ? ` ${yr(d)}` : ""}, ${clock(iso)}`;
}

/** "8 to 9 pm", "11 am to noon". */
export function hourSpan(hour: number) {
  const h = (x: number) => (x === 0 || x === 24 ? "midnight" : x === 12 ? "noon" : `${x % 12} ${x < 12 ? "am" : "pm"}`);
  const [a, b] = [h(hour), h(hour + 1)];
  const [sa, sb] = [a.split(" "), b.split(" ")];
  return sa.length === 2 && sb.length === 2 && sa[1] === sb[1] ? `${sa[0]} to ${b}` : `${a} to ${b}`;
}

/** "8 am", "10 pm", "midnight", for quiet hours. */
export const hourName = (h: number) => (h === 0 ? "midnight" : h === 12 ? "noon" : `${h % 12} ${h < 12 ? "am" : "pm"}`);

export function timeAgo(iso: string | null): string {
  if (!iso) return "never";
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 45) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return plural(h, "hour") + " ago";
  const d = Math.round(h / 24);
  return d < 30 ? plural(d, "day") + " ago" : shortDates(isoDay(today(new Date(iso))), null)!;
}

// ─── Rolls ───────────────────────────────────────────────────────────────

/** A roll of film is 36 photos: the app's one bit of counting for fun. */
export const ROLL = 36;

export const rollLine = (n: number) =>
  n >= ROLL * 2 ? `That's ${num(Math.floor(n / ROLL))} full rolls.` : n >= ROLL ? "That's one full roll." : `${ROLL - n} more and you fill a roll.`;

/** "That's nearly six rolls.", or null when it isn't one yet. */
export function rollsWorth(n: number): string | null {
  const full = Math.floor(n / ROLL);
  const part = (n % ROLL) / ROLL;
  if (n < ROLL * 0.85) return null;
  const many = (k: number) => (k === 1 ? "one roll" : `${inWords(k).toLowerCase()} rolls`);
  if (part >= 0.8) return `That's nearly ${many(full + 1)}.`;
  if (part <= 0.1) return `That's ${full === 1 ? "one full roll" : `${inWords(full).toLowerCase()} full rolls`}.`;
  return `That's more than ${many(full)}.`;
}

/** "1 full roll, 11 of 36 on the next" */
export function rollProgress(n: number) {
  const full = Math.floor(n / ROLL);
  const rest = n % ROLL;
  if (rest === 0 && full > 0) return plural(full, "full roll");
  return `${full > 0 ? `${plural(full, "full roll")}, ` : ""}${rest} of ${ROLL} on ${full > 0 ? "the next" : "the first"}`;
}
