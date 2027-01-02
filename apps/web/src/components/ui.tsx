import {
  forwardRef,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type AnchorHTMLAttributes,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { Link, type LinkProps } from "react-router";
import { firstName, initials } from "@/lib/format";
import type { EventKind, Face, Photo } from "@/lib/types";
import { ICONS, type IconName } from "./icons";

export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" ");

/** One of the design's icons. Decorative: the button or text beside it says what it means. */
export const Ic = ({ n, s = 22, className, style, w }: { n: IconName; s?: number; className?: string; style?: CSSProperties; w?: number }) => (
  <svg className={cx("ic", className)} viewBox="0 0 24 24" aria-hidden style={{ width: s, height: s, strokeWidth: w, ...style }}>
    <path d={ICONS[n]} />
  </svg>
);

export const KIND_ICON: Record<EventKind, IconName> = { trip: "palm", wedding: "ringic", party: "cake", other: "star" };

/** "The print": an instant photo with a smile in it. */
export const LogoMark = ({ size = 38 }: { size?: number }) => (
  <svg viewBox="0 0 48 48" width={size} height={size} className="flex-none" aria-hidden>
    <rect width="48" height="48" rx="14" fill="var(--p)" />
    <g transform="rotate(-8 24 24)">
      <rect x="12" y="9" width="24" height="30" rx="4" fill="#ffffff" />
      <rect x="15" y="12" width="18" height="18" rx="2.5" fill="var(--a)" />
      <circle cx="24" cy="21" r="6.6" fill="var(--at)" />
      <path d="M20.9 22.2q3.1 3.1 6.2 0" fill="none" stroke="var(--a)" strokeWidth="1.9" strokeLinecap="round" />
      <circle cx="21.9" cy="19.2" r="1.1" fill="var(--a)" />
      <circle cx="26.1" cy="19.2" r="1.1" fill="var(--a)" />
    </g>
  </svg>
);

export const Logo = ({ size = 38, text = 23 }: { size?: number; text?: number }) => (
  <span className="row h" style={{ fontSize: text }}>
    <LogoMark size={size} />
    <span>InFrame</span>
  </span>
);

// ─── Buttons ─────────────────────────────────────────────────────────────
/** p = the main one · soft · sky (on a sky card) · hero / heroSoft (on a poster) · danger = the last "Delete". */
export type Kind = "p" | "soft" | "sky" | "hero" | "heroSoft" | "danger";
const KINDS: Record<Kind, string> = { p: "btn", soft: "btn2", sky: "btna", hero: "btnh", heroSoft: "btnk", danger: "btnx" };

interface Look {
  kind?: Kind;
  /** sm = 44 high, tall = 56. */
  size?: "sm" | "md" | "tall";
  icon?: IconName;
}
const look = ({ kind = "p", size }: Look, className?: string) => cx(KINDS[kind], size === "sm" && "sm", size === "tall" && "tall", className);
const lead = ({ icon, size }: Look) => icon && <Ic n={icon} s={size === "sm" ? 18 : 20} style={icon === "play" ? { fill: "currentColor" } : undefined} />;

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, Look {
  loading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { kind, size, icon, loading, className, children, disabled, type = "button", ...rest },
  ref,
) {
  return (
    <button ref={ref} type={type} disabled={disabled || loading} aria-busy={loading || undefined} className={look({ kind, size }, className)} {...rest}>
      {loading ? <span className="spin" style={{ width: 18, height: 18 }} aria-hidden /> : lead({ icon, size })}
      {children}
    </button>
  );
});

/** A router link that looks like a Button (a button inside a link isn't valid). */
export function LinkButton({ kind, size, icon, className, children, ...rest }: Omit<LinkProps, "className"> & Look & { className?: string }) {
  return (
    <Link className={look({ kind, size }, className)} {...rest}>
      {lead({ icon, size })}
      {children}
    </Link>
  );
}

export function AnchorButton({ kind, size, icon, className, children, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & Look) {
  return (
    <a className={look({ kind, size }, className)} {...rest}>
      {lead({ icon, size })}
      {children}
    </a>
  );
}

export function IconButton({
  label,
  icon,
  s = 22,
  soft,
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; icon?: IconName; s?: number; soft?: boolean }) {
  return (
    <button type="button" aria-label={label} title={label} className={cx("ib", soft && "soft", className)} {...rest}>
      {icon ? <Ic n={icon} s={s} /> : children}
    </button>
  );
}

export function Chip({ on, icon, children, className, dashed, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { on?: boolean; icon?: IconName; dashed?: boolean }) {
  return (
    <button type="button" className={cx("chip", on && "on", dashed && "dash", className)} {...rest}>
      {icon && <Ic n={icon} s={18} />}
      {children}
    </button>
  );
}

/** One of a few, chosen with a tap (or the arrow keys). */
export function Choices<T extends string>({
  label,
  value,
  onChange,
  options,
  className,
}: {
  label: string;
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: ReactNode; icon?: IconName }[];
  className?: string;
}) {
  const move = (e: React.KeyboardEvent, i: number) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = (i + step + options.length) % options.length;
    onChange(options[next]!.value);
    ((e.currentTarget as HTMLElement).parentElement?.children[next] as HTMLElement | undefined)?.focus();
  };
  return (
    <div role="radiogroup" aria-label={label} className={cx("row wrap", className)} style={{ gap: 8 }}>
      {options.map((o, i) => (
        <Chip
          key={o.value}
          role="radio"
          aria-checked={o.value === value}
          tabIndex={o.value === value ? 0 : -1}
          on={o.value === value}
          icon={o.icon}
          onClick={() => onChange(o.value)}
          onKeyDown={(e) => move(e, i)}
        >
          {o.label}
        </Chip>
      ))}
    </div>
  );
}

// ─── Typing ──────────────────────────────────────────────────────────────
interface FieldProps {
  label: ReactNode;
  hint?: ReactNode;
  error?: string | null;
}

export function Field({
  label,
  hint,
  error,
  children,
}: FieldProps & { children: (a: { id: string; "aria-invalid": boolean | undefined; "aria-describedby": string | undefined }) => ReactNode }) {
  const id = useId();
  const note = error ?? hint;
  return (
    <div className="col" style={{ gap: 6 }}>
      <label htmlFor={id} style={{ fontWeight: 700, alignSelf: "flex-start" }}>
        {label}
      </label>
      {children({ id, "aria-invalid": error ? true : undefined, "aria-describedby": note ? `${id}-note` : undefined })}
      {note && (
        <p id={`${id}-note`} role={error ? "alert" : undefined} className="sub" style={error ? { color: "var(--bad)", fontWeight: 600 } : undefined}>
          {note}
        </p>
      )}
    </div>
  );
}

export const TextField = forwardRef<HTMLInputElement, Omit<InputHTMLAttributes<HTMLInputElement>, "id"> & FieldProps>(function TextField(
  { label, hint, error, className, ...rest },
  ref,
) {
  return (
    <Field label={label} hint={hint} error={error}>
      {(a) => <input ref={ref} className={cx("inp", className)} {...a} {...rest} />}
    </Field>
  );
});

export function TextArea({ label, hint, error, className, ...rest }: Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "id"> & FieldProps) {
  return (
    <Field label={label} hint={hint} error={error}>
      {(a) => <textarea className={cx("inp", className)} {...a} {...rest} />}
    </Field>
  );
}

/** Any secret: hidden until the eye is pressed. */
export function PasswordField({ label, hint, error, className, ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, "id" | "type"> & FieldProps) {
  const [shown, setShown] = useState(false);
  return (
    <Field label={label} hint={hint} error={error}>
      {(a) => (
        <span className="relative block">
          <input type={shown ? "text" : "password"} spellCheck={false} autoCapitalize="none" className={cx("inp", className)} style={{ paddingRight: 52 }} {...a} {...rest} />
          <IconButton
            label={shown ? "Hide password" : "Show password"}
            aria-pressed={shown}
            icon={shown ? "eyeoff" : "eye"}
            s={20}
            onClick={() => setShown((v) => !v)}
            style={{ position: "absolute", right: 4, top: 3, color: "var(--sub)" }}
          />
        </span>
      )}
    </Field>
  );
}

export function SelectField({ label, hint, error, children, className, ...rest }: Omit<SelectHTMLAttributes<HTMLSelectElement>, "id"> & FieldProps) {
  return (
    <Field label={label} hint={hint} error={error}>
      {(a) => (
        <span className="relative block">
          <select className={cx("inp", className)} {...a} {...rest}>
            {children}
          </select>
          <Ic n="down" s={18} style={{ position: "absolute", right: 14, top: 16, pointerEvents: "none" }} />
        </span>
      )}
    </Field>
  );
}

export const Switch = ({ on, label, ...rest }: { on: boolean; label: string } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children">) => (
  <button type="button" role="switch" aria-checked={on} aria-label={label} className={cx("sw", on && "on")} {...rest}>
    <i />
  </button>
);

/** A line with a switch at its end: the whole line can be pressed. */
export function SwitchLine({
  label,
  sub,
  icon,
  on,
  onChange,
  disabled,
  children,
}: {
  label: ReactNode;
  sub?: ReactNode;
  icon?: IconName;
  on: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  children?: ReactNode;
}) {
  const id = useId();
  return (
    <div className="line" style={{ opacity: disabled ? 0.6 : 1 }}>
      {icon && <Ic n={icon} s={20} />}
      <label htmlFor={id} className="grow" style={{ padding: "6px 0" }}>
        <b style={{ fontWeight: 600 }} className="block">
          {label}
        </b>
        {sub && <span className="sub block">{sub}</span>}
      </label>
      {children}
      <button id={id} type="button" role="switch" aria-checked={on} disabled={disabled} onClick={() => onChange(!on)} className={cx("sw", on && "on")}>
        <i />
      </button>
    </div>
  );
}

// ─── Small pieces ────────────────────────────────────────────────────────
export const Spinner = ({ size = 28, className }: { size?: number; className?: string }) => (
  <span role="img" aria-label="Loading" className={cx("spin", className)} style={{ width: size, height: size }} />
);

/** What a list shows while it's on its way: quiet blocks the size of what's coming. */
export function Waiting({ heights = [180, 120], className, label = "Loading" }: { heights?: number[]; className?: string; label?: string }) {
  return (
    <div role="status" aria-label={label} className={cx("col", className)} style={{ gap: 18 }}>
      {heights.map((h, i) => (
        <div key={i} className="ghost" style={{ height: h }} />
      ))}
    </div>
  );
}

export const Tag = ({ children, quiet, icon, style }: { children: ReactNode; quiet?: boolean; icon?: IconName; style?: CSSProperties }) => (
  <span className={cx("tag num", quiet && "quiet")} style={style}>
    {icon && <Ic n={icon} s={14} />}
    {children}
  </span>
);

/** A few words in a quiet box, maybe with something to press. */
export function Note({
  icon,
  title,
  children,
  action,
  tone,
  role,
}: {
  icon?: IconName;
  title?: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  /** sky = worth doing · bad = went wrong */
  tone?: "sky" | "bad";
  role?: "alert" | "status";
}) {
  const style: CSSProperties =
    tone === "sky" ? { background: "var(--a)", color: "var(--at)" } : tone === "bad" ? { background: "color-mix(in srgb, var(--bad) 12%, var(--card))", color: "var(--ink)" } : {};
  return (
    <div role={role} className="note row wrap in1" style={{ gap: "10px 14px", ...style }}>
      {icon && <Ic n={icon} s={20} style={tone === "bad" ? { color: "var(--bad)" } : undefined} />}
      <div className="grow" style={{ flexBasis: 220 }}>
        {title && <b className="block">{title}</b>}
        {children}
      </div>
      {action}
    </div>
  );
}

export const ErrorNote = ({ children, action }: { children: ReactNode; action?: ReactNode }) => (
  <Note tone="bad" icon="alert" role="alert" action={action}>
    {children}
  </Note>
);

/** Nothing here yet: one line, one thing to do. One of the few centred things. */
export function Empty({ icon, title, children, action }: { icon: IconName; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="in1 flex flex-col items-center text-center" style={{ padding: "54px 12px", gap: 12 }}>
      <span className="ib pop" style={{ width: 84, height: 84, background: "var(--a)", color: "var(--at)" }}>
        <Ic n={icon} s={38} />
      </span>
      <h2 className="h1" style={{ fontSize: "clamp(28px, 3vw, 40px)" }}>
        {title}
      </h2>
      {children && <p style={{ maxWidth: "44ch", color: "var(--sub)", fontSize: 15.5 }}>{children}</p>}
      {action && (
        <div className="row wrap" style={{ justifyContent: "center", marginTop: 6 }}>
          {action}
        </div>
      )}
    </div>
  );
}

/** The page's own heading, with what you can do beside it. */
export function PageHead({ title, sub, back, actions }: { title: ReactNode; sub?: ReactNode; back?: { to: string; label: string }; actions?: ReactNode }) {
  return (
    <header className="row sb wrap" style={{ gap: "12px 24px", alignItems: "flex-end" }}>
      <div className="col grow" style={{ gap: 6, flexBasis: 280 }}>
        {back && <BackLink {...back} />}
        <h1 className="bigt page">{title}</h1>
        {sub && <p style={{ color: "var(--sub)", fontSize: 15.5 }}>{sub}</p>}
      </div>
      {actions && <div className="row wrap">{actions}</div>}
    </header>
  );
}

export const BackLink = ({ to, label }: { to: string; label: string }) => (
  <Link to={to} className="lk" style={{ alignSelf: "flex-start", marginLeft: -4 }}>
    <Ic n="back" s={18} />
    {label}
  </Link>
);

// ─── People and pictures ─────────────────────────────────────────────────
/** A face if there's a picture of it, else initials. */
export function Avatar({ name, src, size = 40, style, className }: { name: string; src?: string | null; size?: number; style?: CSSProperties; className?: string }) {
  const [broken, setBroken] = useState<string | null>(null);
  return (
    <span className={cx("av", className)} aria-hidden style={{ width: size, height: size, fontSize: Math.max(11, Math.round(size * 0.38)), ...style }}>
      {src && broken !== src ? <img src={src} alt="" onError={() => setBroken(src)} /> : initials(name)}
    </span>
  );
}

/** Overlapping faces. Only your own photo is shown; everyone else is their initials. */
export const Avs = ({ faces, selfie, size = 36, more = 0 }: { faces: Face[]; selfie?: string | null; size?: number; more?: number }) => (
  <span className="avs">
    {faces.map((f) => (
      <Avatar key={f.userId} name={firstName(f.name)} src={f.isYou ? selfie : null} size={size} />
    ))}
    {more > 0 && (
      <span className="av num" style={{ width: size, height: size, fontSize: Math.round(size * 0.34), background: "var(--soft)", color: "var(--ink)" }}>
        +{more}
      </span>
    )}
  </span>
);

/** What a photo is called when read aloud: no one else's name, just the file's own facts. */
export function photoAlt(p: Photo) {
  const you = p.people.filter((x) => x.kind === "self").length > 0;
  const family = p.people.filter((x) => x.kind === "family").map((x) => x.name);
  const who = [you && "you", ...family].filter(Boolean);
  return `${p.mediaType === "video" ? "Video" : "Photo"}${who.length ? ` with ${who.join(" and ")}` : ""}${p.uploaderName ? `, added by ${p.uploaderName}` : ""}`;
}

/** The right size for where it's shown; while it's still being made, the smaller one. */
export const photoSrc = (p: Photo, size: "tile" | "large" | "thumb" = "tile") =>
  size === "large" ? (p.previewUrl ?? p.tileUrl ?? p.thumbUrl) : size === "thumb" ? (p.thumbUrl ?? p.tileUrl) : (p.tileUrl ?? p.previewUrl ?? p.thumbUrl);

export function Pic({ src, alt = "", className, style, dev, delay, blank }: { src: string | null | undefined; alt?: string; className?: string; style?: CSSProperties; dev?: boolean; delay?: string; blank?: ReactNode }) {
  const [broken, setBroken] = useState<string | null>(null);
  return (
    <span className={cx("pic", className)} style={style}>
      {src && broken !== src ? (
        <img src={src} alt={alt} loading="lazy" decoding="async" className={dev ? "dev" : undefined} style={delay ? { animationDelay: delay } : undefined} onError={() => setBroken(src)} />
      ) : (
        <span className="blankpic">{blank}</span>
      )}
    </span>
  );
}

/** Where a print lies: percentages of the box it's in. */
export interface Spot {
  x: number;
  y: number;
  w: number;
  r: number;
}

/** An instant print lying on a card. */
export function Print({
  src,
  alt,
  at,
  onClick,
  to,
  label,
  i = 0,
  still,
  blank,
}: {
  src: string | null | undefined;
  alt?: string;
  at: Spot;
  onClick?: () => void;
  to?: string;
  label?: string;
  i?: number;
  still?: boolean;
  blank?: ReactNode;
}) {
  const style: CSSProperties = { left: `${at.x}%`, top: `${at.y}%`, width: `${at.w}%`, aspectRatio: 0.84, transform: `rotate(${at.r}deg)`, animationDelay: `${i * 90}ms` };
  const inner = <Pic src={src} alt={alt} dev={!still} delay={`${i * 90 + 260}ms`} blank={blank} />;
  const cls = cx("print", !still && "drop");
  if (to)
    return (
      <Link to={to} className={cls} style={style} aria-label={label}>
        {inner}
      </Link>
    );
  if (onClick)
    return (
      <button type="button" className={cls} style={style} onClick={onClick} aria-label={label}>
        {inner}
      </button>
    );
  return (
    <span className={cls} style={style}>
      {inner}
    </span>
  );
}

/** Two or three tiny prints beside a line of text. */
export function MiniPrints({ photos, w = 104, h = 78 }: { photos: Photo[]; w?: number; h?: number }) {
  const list = photos.slice(0, 3);
  const spots = list.length === 1 ? [{ x: 24, r: -4 }] : list.length === 2 ? [{ x: 4, r: -8 }, { x: 44, r: 6 }] : [{ x: 0, r: -10 }, { x: 24, r: 3 }, { x: 48, r: 11 }];
  return (
    <span className="relative block flex-none" style={{ width: w, height: h }} aria-hidden>
      {list.map((p, i) => (
        <span key={p.id} className="print mini" style={{ width: "54%", height: "85%", left: `${(spots[i]!.x / 104) * 100}%`, top: i === 1 ? "2%" : "9%", transform: `rotate(${spots[i]!.r}deg)` }}>
          <Pic src={photoSrc(p, "thumb")} />
        </span>
      ))}
    </span>
  );
}

/** The corners of a viewfinder, around a face. */
export const Corners = ({ color }: { color?: string }) => (
  <svg className="co" viewBox="0 0 100 100" aria-hidden preserveAspectRatio="none" style={{ color }}>
    <path d="M4 26V14A10 10 0 0 1 14 4h12M74 4h12a10 10 0 0 1 10 10v12M96 74v12a10 10 0 0 1-10 10H74M26 96H14A10 10 0 0 1 4 86V74" vectorEffect="non-scaling-stroke" />
  </svg>
);

// ─── Things that open over the page ──────────────────────────────────────
/** A modal <dialog>: it keeps focus inside, closes with Esc, and hands focus back. */
function useDialog(open: boolean, onClose: () => void, leave: number) {
  const ref = useRef<HTMLDialogElement>(null);
  const [mounted, setMounted] = useState(open);
  const [out, setOut] = useState(false);
  if (open && !mounted) setMounted(true);
  if (open && out) setOut(false);
  useEffect(() => {
    if (open || !mounted) return;
    setOut(true);
    const t = window.setTimeout(() => {
      setMounted(false);
      setOut(false);
    }, leave);
    return () => window.clearTimeout(t);
  }, [open, mounted, leave]);
  useLayoutEffect(() => {
    const d = ref.current;
    if (!mounted || !d) return;
    d.showModal();
    d.querySelector<HTMLElement>("[data-first]")?.focus();
    return () => d.close();
  }, [mounted]);
  return {
    mounted,
    out,
    props: {
      ref,
      onCancel: (e: React.SyntheticEvent) => {
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        onClose();
      },
      // The browser may close it by itself on a second Esc.
      onClose: (e: React.SyntheticEvent) => {
        if (e.target === e.currentTarget && open && !ref.current?.open) onClose();
      },
    },
  };
}

/** From the right on a computer, from below on a phone. `small` is a question in the middle. */
export function Drawer({
  open,
  onClose,
  title,
  children,
  footer,
  small,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  small?: boolean;
}) {
  const { mounted, out, props } = useDialog(open, onClose, 170);
  const id = useId();
  // What it said stays readable while it slides away.
  const kept = useRef({ title, children, footer });
  if (open) kept.current = { title, children, footer };
  if (!mounted) return null;
  const k = kept.current;
  return (
    <dialog {...props} aria-labelledby={id} className={cx("shw", out && "out")} onMouseDown={(e) => e.target === props.ref.current && onClose()}>
      <div className={small ? "dlg" : "drw"}>
        <div className="row sb" style={{ padding: "16px 14px 8px 18px", flex: "none", alignItems: "flex-start" }}>
          <h2 id={id} className="h grow" style={{ fontSize: 27, paddingTop: 6, minWidth: 0, overflowWrap: "anywhere" }}>
            {k.title}
          </h2>
          <IconButton label="Close" icon="x" onClick={onClose} />
        </div>
        {k.children && <div className="scr">{k.children}</div>}
        {k.footer && (
          <div className="row wrap" style={{ padding: "6px 18px 18px", justifyContent: "flex-end", flex: "none" }}>
            {k.footer}
          </div>
        )}
      </div>
    </dialog>
  );
}

/** The whole screen: the photo viewer, the recap, the selfie. */
export function FullScreen({ open, onClose, label, className, style, children, onKeyDown }: {
  open: boolean;
  onClose: () => void;
  label: string;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
  onKeyDown?: (e: React.KeyboardEvent) => void;
}) {
  const { mounted, props } = useDialog(open, onClose, 0);
  if (!mounted) return null;
  return (
    <dialog {...props} aria-label={label} className={cx("full", className)} style={style} onKeyDown={onKeyDown} tabIndex={-1}>
      {children}
    </dialog>
  );
}

/** The tab's own title. */
export function useTitle(title: string | null | undefined) {
  useEffect(() => {
    document.title = title ? `${title} · InFrame` : "InFrame";
  }, [title]);
}
