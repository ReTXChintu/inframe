import { Outlet } from "react-router";
import { AndroidAppLink } from "@/components/AndroidApp";
import { PaintedPrints } from "@/components/Painted";
import { Ic, Logo } from "@/components/ui";

const SPOTS = [
  { x: 3, y: 4, w: 36, r: -8 },
  { x: 42, y: 0, w: 34, r: 5 },
  { x: 66, y: 24, w: 33, r: -5 },
  { x: 20, y: 33, w: 38, r: 4 },
  { x: 0, y: 62, w: 31, r: -4 },
  { x: 52, y: 56, w: 39, r: 8 },
];

/** The way in: what InFrame is, beside a pile of (painted) prints. On a phone the prints come first. */
export function AuthLayout() {
  return (
    <div className="relative overflow-hidden" style={{ minHeight: "100dvh", background: "var(--hero)", color: "var(--ht)" }}>
      <div className="authg">
        <main className="col welc in1">
          <Logo size={48} text={27} />
          <h1 className="bigt" style={{ fontSize: "clamp(34px, 4vw, 58px)" }}>
            Everyone's photos. Yours, found for you.
          </h1>
          <ul className="col" style={{ gap: 11, fontSize: 16 }}>
            {(
              [
                ["prints", "One album for the whole group"],
                ["lock", "Your selfie is never shown to others"],
                ["cloud", "Full-size photos stay in your own Drive or MEGA"],
              ] as const
            ).map(([icon, words]) => (
              <li key={icon} className="row">
                <Ic n={icon} style={{ color: "var(--pk)" }} />
                {words}
              </li>
            ))}
          </ul>
          <Outlet />
          <AndroidAppLink />
        </main>
        <div className="authp" aria-hidden>
          <div className="sq">
            <PaintedPrints scenes={[0, 1, 4, 3, 2, 5]} spots={SPOTS} />
          </div>
        </div>
      </div>
    </div>
  );
}
