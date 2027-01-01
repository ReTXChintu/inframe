import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { addDays, dayOf, isoDay, MONTHS, today } from "@/lib/format";
import { Ic, IconButton } from "./ui";

/** What to press next, in words. */
export const calendarHint = (from: string, to: string) =>
  !from ? "Tap the first day. Leave it empty if you're not sure." : !to ? "Now tap the last day, or go on for a one-day event." : "Tap any day to start over.";

const first = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));

/** A month to pick the first and last day from: one tap is one day, a later one makes it a stretch, a third starts over. */
export function Calendar({ from, to, onChange }: { from: string; to: string; onChange: (from: string, to: string) => void }) {
  const now = today();
  const a = dayOf(from);
  const b = dayOf(to) ?? a;
  const [month, setMonth] = useState(() => first(a ?? now));
  const [focus, setFocus] = useState<string | null>(null);
  const grid = useRef<HTMLDivElement>(null);
  const y = month.getUTCFullYear();
  const m = month.getUTCMonth();
  const days = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const lead = (month.getUTCDay() + 6) % 7;
  const go = (year: number, mon: number) => setMonth(new Date(Date.UTC(year, mon, 1)));
  const thisYear = now.getUTCFullYear();
  const years = Array.from(new Set([y, ...Array.from({ length: 41 }, (_, i) => thisYear + 5 - i)])).sort((p, q) => q - p);

  useEffect(() => {
    if (focus) grid.current?.querySelector<HTMLElement>(`[data-day="${focus}"]`)?.focus();
  }, [focus, month]);

  const tap = (d: Date) => (!a || to || d < a ? onChange(isoDay(d), "") : onChange(from, isoDay(d)));
  const key = (e: KeyboardEvent, d: Date) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = addDays(d, step);
    if (next.getUTCMonth() !== m) setMonth(first(next));
    setFocus(isoDay(next));
  };
  // One stop for the Tab key; the arrows move between days.
  const inMonth = (d: Date | null) => d && d.getUTCFullYear() === y && d.getUTCMonth() === m;
  const stop = isoDay(focus && inMonth(dayOf(focus)) ? dayOf(focus)! : inMonth(a) ? a! : inMonth(now) ? now : month);
  const pick = { appearance: "none", fontWeight: 700, fontSize: 16, minHeight: 44, padding: "0 8px", borderRadius: 12, background: "none" } as const;

  return (
    <div className="card" style={{ padding: 10 }}>
      <div className="row sb">
        <IconButton label="Month before" icon="back" s={20} onClick={() => go(y, m - 1)} />
        <span className="row" style={{ gap: 0 }}>
          <select aria-label="Month" value={m} onChange={(e) => go(y, Number(e.target.value))} style={{ ...pick, paddingRight: 2 }}>
            {MONTHS.map((x, i) => (
              <option key={x} value={i} style={{ color: "#141113", background: "#ffffff" }}>
                {x}
              </option>
            ))}
          </select>
          <select aria-label="Year" value={y} onChange={(e) => go(Number(e.target.value), m)} style={{ ...pick, paddingRight: 24, marginRight: -22 }}>
            {years.map((x) => (
              <option key={x} value={x} style={{ color: "#141113", background: "#ffffff" }}>
                {x}
              </option>
            ))}
          </select>
          <Ic n="down" s={14} style={{ pointerEvents: "none" }} />
        </span>
        <IconButton label="Next month" icon="next" s={20} onClick={() => go(y, m + 1)} />
      </div>
      <div ref={grid} style={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))", rowGap: 3, textAlign: "center" }}>
        {["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((w) => (
          <span key={w} className="sub" aria-hidden style={{ fontWeight: 700, padding: "4px 0" }}>
            {w}
          </span>
        ))}
        {Array.from({ length: days }, (_, i) => {
          const d = new Date(Date.UTC(y, m, i + 1));
          const id = isoDay(d);
          const on = Boolean(a && b && d >= a && d <= b);
          const start = on && +d === +a!;
          const end = on && +d === +b!;
          return (
            <button
              key={id}
              type="button"
              data-day={id}
              className="num"
              tabIndex={id === stop ? 0 : -1}
              aria-pressed={on}
              aria-label={`${i + 1} ${MONTHS[m]} ${y}${+d === +now ? ", today" : ""}`}
              onClick={() => tap(d)}
              onKeyDown={(e) => key(e, d)}
              style={{
                gridColumnStart: i === 0 ? lead + 1 : undefined,
                minHeight: 48,
                textAlign: "center",
                fontWeight: 700,
                background: start || end ? "var(--p)" : on ? "var(--soft)" : undefined,
                color: start || end ? "var(--pt)" : +d === +now ? "var(--pk)" : undefined,
                borderRadius: start && end ? 14 : start ? "14px 0 0 14px" : end ? "0 14px 14px 0" : on ? 0 : 14,
              }}
            >
              {i + 1}
            </button>
          );
        })}
      </div>
      {from && (
        <button type="button" className="lk" style={{ marginLeft: 8 }} onClick={() => onChange("", "")}>
          Clear the dates
        </button>
      )}
    </div>
  );
}
