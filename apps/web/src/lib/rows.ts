import type { Photo } from "./types";

/*
 * Photos in full rows, nothing cropped out of shape: the same way the phone app and the approved
 * board do it. A cell is one photo, or two landscapes stacked beside a tall one. The best places to
 * break the rows are found for the whole set at once, so no row ends up squashed.
 */
export interface Cell {
  /** How wide it is for one unit of height. */
  a: number;
  photos: Photo[];
}
export interface Row {
  cells: Cell[];
  height: number;
  /** Set when the row stops short of the edge rather than blow a photo up. */
  width: number | null;
}

export const aspect = (p: Photo) => {
  const a = p.width && p.height ? p.width / p.height : 1;
  return Math.min(2.4, Math.max(0.56, a));
};

function cellsOf(photos: Photo[], stack: boolean): Cell[] {
  const out: Cell[] = [];
  for (let i = 0; i < photos.length; i++) {
    const p = photos[i]!;
    const q = photos[i + 1];
    const before = photos[i - 1];
    const after = photos[i + 2];
    const a = aspect(p);
    // Two wide ones beside a tall one read as one picture.
    if (stack && q && a > 1.2 && aspect(q) > 1.2 && ((before && aspect(before) < 0.95) || (after && aspect(after) < 0.95)) && out.at(-1)?.photos.length !== 2) {
      const b = aspect(q);
      out.push({ a: 1 / (1 / a + 1 / b), photos: [p, q] });
      i++;
    } else out.push({ a, photos: [p] });
  }
  return out;
}

export function layRows(photos: Photo[], width: number, target: number, gap = 6): Row[] {
  if (!photos.length || width <= 0) return [];
  const cells = cellsOf(photos, width > 620);
  const n = cells.length;
  const best = new Array<number>(n + 1).fill(Infinity);
  const from = new Array<number>(n + 1).fill(0);
  best[0] = 0;
  for (let j = 1; j <= n; j++) {
    let sum = 0;
    for (let i = j - 1; i >= 0 && j - i <= 12; i--) {
      sum += cells[i]!.a;
      const h = (width - gap * (j - i - 1)) / sum;
      if (h < target * 0.45 && j - i > 1) break;
      const last = j === n;
      // A short last row costs little: it just ends early.
      const off = Math.log(h / target);
      const cost = last && h > target ? 0.04 * off * off : off * off;
      if (best[i]! + cost < best[j]!) {
        best[j] = best[i]! + cost;
        from[j] = i;
      }
    }
  }
  const rows: Row[] = [];
  for (let j = n; j > 0; j = from[j]!) {
    const part = cells.slice(from[j]!, j);
    const ratio = part.reduce((s, c) => s + c.a, 0);
    const h = (width - gap * (part.length - 1)) / ratio;
    const most = target * 1.12;
    rows.unshift(
      h > most
        ? { cells: part, height: Math.round(most), width: Math.round(ratio * most + gap * (part.length - 1)) }
        : { cells: part, height: Math.round(h * 100) / 100, width: null },
    );
  }
  return rows;
}

/** The same idea as plain boxes that exactly fill a space: for a pile of prints that settles into a wall. */
export function fillBox(ratios: number[], width: number, height: number, gap = 8): { x: number; y: number; w: number; h: number }[] {
  const n = ratios.length;
  if (!n || width <= 0 || height <= 0) return [];
  const sum = (a: number[]) => a.reduce((s, x) => s + x, 0);
  const split = (r: number) => Array.from({ length: r }, (_, i) => ratios.slice(Math.round((i * n) / r), Math.round(((i + 1) * n) / r))).filter((x) => x.length);
  let best = split(1);
  let off = Infinity;
  for (let r = 1; r <= Math.min(6, n); r++) {
    const rows = split(r);
    const d = Math.abs(sum(rows.map((x) => width / sum(x))) - height);
    if (d < off) [off, best] = [d, rows];
  }
  const heights = best.map((x) => width / sum(x));
  const k = (height - gap * (best.length - 1)) / sum(heights);
  const out: { x: number; y: number; w: number; h: number }[] = [];
  let y = 0;
  best.forEach((row, i) => {
    const h = heights[i]! * k;
    const inner = width - gap * (row.length - 1);
    let x = 0;
    for (const a of row) {
      const w = (inner * a) / sum(row);
      out.push({ x, y, w, h });
      x += w + gap;
    }
    y += h + gap;
  });
  return out;
}
