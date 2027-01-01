import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Button, cx, Drawer, IconButton } from "./ui";

type Tone = "ok" | "error" | "info";
interface ToastItem {
  id: number;
  tone: Tone;
  message: string;
  action?: { label: string; run: () => void };
}

interface ConfirmOptions {
  title: string;
  body?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

interface Feedback {
  toast: (message: string, tone?: Tone, action?: ToastItem["action"]) => void;
  confirm: (opts: ConfirmOptions) => Promise<boolean>;
}

const FeedbackContext = createContext<Feedback | null>(null);

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(1);
  const [pending, setPending] = useState<(ConfirmOptions & { resolve: (v: boolean) => void }) | null>(null);

  const dismiss = (id: number) => setToasts((t) => t.filter((x) => x.id !== id));

  const toast = useCallback<Feedback["toast"]>((message, tone = "ok", action) => {
    const id = nextId.current++;
    setToasts((t) => [...t.slice(-2), { id, tone, message, action }]);
    setTimeout(() => dismiss(id), tone === "error" ? 8000 : action ? 7000 : 4500);
  }, []);

  const confirm = useCallback<Feedback["confirm"]>((opts) => new Promise<boolean>((resolve) => setPending({ ...opts, resolve })), []);

  const settle = (value: boolean) => {
    pending?.resolve(value);
    setPending(null);
  };

  const value = useMemo(() => ({ toast, confirm }), [toast, confirm]);

  // In the browser's top layer, so news is readable over the viewer and the drawers too.
  const layer = useRef<HTMLDivElement>(null);
  const newest = toasts.at(-1)?.id;
  useLayoutEffect(() => {
    const el = layer.current;
    if (!el?.showPopover) return;
    if (el.matches(":popover-open")) el.hidePopover();
    if (newest !== undefined) el.showPopover();
  }, [newest]);

  return (
    <FeedbackContext.Provider value={value}>
      {children}
      <div ref={layer} popover="manual" className="news">
        <div className="tsw" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} role={t.tone === "error" ? "alert" : "status"} className={cx("toast", t.tone === "error" && "bad")}>
              <span className="grow" style={{ padding: "8px 6px 8px 0" }}>
                {t.message}
              </span>
              {t.action && (
                <button
                  type="button"
                  style={{ minHeight: 44, padding: "0 16px", borderRadius: 13, background: "color-mix(in srgb, currentColor 16%, transparent)", fontWeight: 800 }}
                  onClick={() => {
                    t.action!.run();
                    dismiss(t.id);
                  }}
                >
                  {t.action.label}
                </button>
              )}
              <IconButton label="Dismiss" icon="x" s={18} onClick={() => dismiss(t.id)} />
            </div>
          ))}
        </div>
      </div>
      <Drawer
        small
        open={Boolean(pending)}
        onClose={() => settle(false)}
        title={pending?.title ?? ""}
        footer={
          <>
            <Button kind="soft" onClick={() => settle(false)}>
              {pending?.cancelLabel ?? "Cancel"}
            </Button>
            <Button kind={pending?.danger ? "danger" : "p"} onClick={() => settle(true)} data-first>
              {pending?.confirmLabel ?? "Yes"}
            </Button>
          </>
        }
      >
        {pending?.body && <div style={{ fontSize: 15.5, lineHeight: 1.5 }}>{pending.body}</div>}
      </Drawer>
    </FeedbackContext.Provider>
  );
}

export function useFeedback() {
  const ctx = useContext(FeedbackContext);
  if (!ctx) throw new Error("useFeedback outside FeedbackProvider");
  return ctx;
}

/** Message for any thrown value. */
export const errorMessage = (err: unknown) => (err instanceof Error ? err.message : "Something went wrong. Try again.");
