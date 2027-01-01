import type { EventKind } from "@/lib/types";
import type { Spot } from "./ui";

/*
 * Little painted pictures, for the places where there is no photo to show yet: the way in, an
 * invitation (its photos are for members only), an event nobody has added to.
 */

const SKIN = ["#8d5a3b", "#c68b5e", "#5b3a28", "#e0ac7e", "#a8704a"];
const HAIR = ["#1c1012", "#3a2018", "#120b0d", "#57351f", "#26161a"];

/** Someone smiling: head and shoulders, drawn the way the logo's face is. */
function Face({ x, y, s = 1, i = 0, top = "#ff5c86", long }: { x: number; y: number; s?: number; i?: number; top?: string; long?: boolean }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      {long && <path d="M-12-2a12 12 0 0 1 24 0v17h-24z" fill={HAIR[i % 5]} />}
      <path d="M-17 34a17 17 0 0 1 34 0z" fill={top} />
      <circle r="11" fill={SKIN[i % 5]} />
      <path d="M-11.5-1a11.5 11.5 0 0 1 23 0q-6-6-11.5-6t-11.5 6z" fill={HAIR[i % 5]} />
      <circle cx="-4" cy="1" r="1.4" fill="#1a0d10" />
      <circle cx="4" cy="1" r="1.4" fill="#1a0d10" />
      <path d="M-4.6 5q4.6 4.6 9.2 0" fill="none" stroke="#1a0d10" strokeWidth="1.7" strokeLinecap="round" />
    </g>
  );
}

const SCENES = [
  // the beach
  <>
    <rect width="100" height="100" fill="#a9e4ff" />
    <circle cx="76" cy="22" r="11" fill="#ffd36e" />
    <path d="M0 52h100v20H0z" fill="#3a9cc8" />
    <path d="M0 68q25-7 50 0t50 0v32H0z" fill="#ffe0b5" />
    <Face x={36} y={60} s={1.25} i={1} top="#ff5c86" long />
    <Face x={64} y={64} s={1.2} i={0} top="#ffffff" />
  </>,
  // the wedding
  <>
    <rect width="100" height="100" fill="#ffd3de" />
    <path d="M0 10q25 16 50 2t50 4" fill="none" stroke="#b80f45" strokeWidth="1" />
    {[8, 22, 36, 50, 64, 78, 92].map((x, i) => (
      <circle key={x} cx={x} cy={17 + (i % 2) * 3} r="3.4" fill={i % 2 ? "#ffb02e" : "#ff5c86"} />
    ))}
    <Face x={35} y={58} s={1.4} i={3} top="#b80f45" long />
    <Face x={67} y={55} s={1.4} i={4} top="#f4e3c1" />
  </>,
  // the cake
  <>
    <rect width="100" height="100" fill="#3a1630" />
    {["14 16", "38 8", "70 14", "88 30", "24 34", "80 52"].map((c, i) => (
      <circle key={c} cx={c.split(" ")[0]} cy={c.split(" ")[1]} r="2.6" fill={["#a9e4ff", "#ffd36e", "#ff8fab"][i % 3]} />
    ))}
    <Face x={50} y={44} s={1.3} i={2} top="#a9e4ff" />
    <path d="M24 78h52v22H24z" fill="#ffe6eb" />
    <path d="M24 78q6.5 8 13 0t13 0 13 0 13 0v-3H24z" fill="#ff5c86" />
    <path d="M50 75V66" stroke="#ffffff" strokeWidth="2.4" />
    <circle cx="50" cy="63" r="2.6" fill="#ffd36e" />
  </>,
  // the hills
  <>
    <rect width="100" height="100" fill="#ffe9c9" />
    <circle cx="28" cy="26" r="9" fill="#ff8f6b" />
    <path d="M0 62l26-30 20 22 18-28 36 40v34H0z" fill="#7fb59c" />
    <path d="M0 74q30-12 60-3t40-4v33H0z" fill="#4f8d74" />
    <Face x={54} y={66} s={1.3} i={1} top="#ffd36e" />
  </>,
  // everyone
  <>
    <rect width="100" height="100" fill="#ff8fab" />
    <path d="M0 0h100v40H0z" fill="#ffb6c8" />
    <Face x={24} y={46} i={0} top="#062a3c" />
    <Face x={50} y={40} i={3} top="#a9e4ff" long />
    <Face x={77} y={46} i={2} top="#ffd36e" />
    <Face x={36} y={70} s={1.1} i={4} top="#ffffff" long />
    <Face x={65} y={71} s={1.1} i={1} top="#b80f45" />
  </>,
  // sparklers at night
  <>
    <rect width="100" height="100" fill="#120b22" />
    {[
      [26, 30],
      [72, 24],
    ].map(([x, y]) => (
      <g key={x} stroke="#ffd36e" strokeWidth="1.5" strokeLinecap="round">
        {[0, 30, 60, 90, 120, 150].map((r) => (
          <path key={r} d="M-13 0h26" transform={`translate(${x} ${y}) rotate(${r})`} />
        ))}
      </g>
    ))}
    <path d="M26 30l8 34M72 24L66 62" stroke="#c9b3b9" strokeWidth="1.5" />
    <Face x={36} y={72} s={1.1} i={3} top="#ff5c86" long />
    <Face x={64} y={72} s={1.1} i={0} top="#a9e4ff" />
  </>,
];

export const Scene = ({ n }: { n: number }) => (
  <svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" aria-hidden className="block h-full w-full">
    {SCENES[n % SCENES.length]}
  </svg>
);

/** Which pictures suit what kind of event. */
export const KIND_SCENES: Record<EventKind, number[]> = { trip: [0, 3, 4], wedding: [1, 4, 5], party: [2, 5, 4], other: [4, 3, 0] };

export function PaintedPrints({ scenes, spots, still }: { scenes: number[]; spots: Spot[]; still?: boolean }) {
  return (
    <>
      {spots.map((p, i) => (
        <span
          key={i}
          aria-hidden
          className={still ? "print" : "print drop"}
          style={{ left: `${p.x}%`, top: `${p.y}%`, width: `${p.w}%`, aspectRatio: 0.84, transform: `rotate(${p.r}deg)`, animationDelay: `${i * 110}ms` }}
        >
          <span className="pic">
            <Scene n={scenes[i % scenes.length]!} />
          </span>
        </span>
      ))}
    </>
  );
}

/** A pile for a tall, roughly square space. */
export const PILE: Spot[] = [
  { x: 4, y: 5, w: 38, r: -9 },
  { x: 52, y: 1, w: 40, r: 7 },
  { x: 30, y: 27, w: 42, r: -3 },
  { x: 1, y: 50, w: 37, r: 6 },
  { x: 57, y: 48, w: 40, r: -7 },
];
