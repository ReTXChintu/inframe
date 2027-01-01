import { useEffect, useState } from "react";
import { Navigate, useSearchParams } from "react-router";
import { safeNext } from "@/App";
import { Button, ErrorNote, useTitle } from "@/components/ui";

/** What `/login?error=…` means, after the identity server sent someone back without a session. */
const SIGN_IN_ERRORS: Record<string, string> = {
  cancelled: "You stopped before signing in. Try again when you like.",
  expired: "That took too long, or was started in another tab. Try again.",
  email_unverified: "Confirm your email address with your account first, then sign in again.",
  email_taken: "This email already belongs to a different InFrame account.",
  sso_not_configured: "Signing in isn't set up on this server yet. Ask the person who runs it.",
  sso_unavailable: "The sign-in service can't be reached right now. Try again in a minute.",
};

/** Where the browser goes to sign in: the identity server, then back to `next`. */
export function signInUrl(next: string) {
  return `/api/auth/oidc/start${next !== "/" ? `?returnTo=${encodeURIComponent(next)}` : ""}`;
}

/** Old sign-up / forgot / reset links: there are no InFrame passwords any more, so they all lead to sign-in. */
export function ToLogin() {
  const [params] = useSearchParams();
  const next = params.get("next");
  return <Navigate to={next ? `/login?next=${encodeURIComponent(next)}` : "/login"} replace />;
}

export function LoginPage() {
  const [params] = useSearchParams();
  const next = safeNext(params.get("next"));
  const errorCode = params.get("error");
  const error = errorCode ? (SIGN_IN_ERRORS[errorCode] ?? "We couldn't sign you in. Try again.") : null;
  const [busy, setBusy] = useState(false);
  useTitle("Sign in");
  // Coming Back from the identity server restores this page from the back/forward cache, still "busy".
  useEffect(() => {
    const reset = () => setBusy(false);
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);

  return (
    <>
      {error && <ErrorNote>{error}</ErrorNote>}
      {next.startsWith("/join/") && <p style={{ fontWeight: 600 }}>Sign in first, and we'll take you straight to the event.</p>}
      <Button
        loading={busy}
        style={{ minHeight: 58, fontSize: 17 }}
        onClick={() => {
          setBusy(true);
          window.location.assign(signInUrl(next));
        }}
      >
        Sign in
      </Button>
      <p className="sub">New here? Signing in makes your account. It works for SpendLog and Trippin too.</p>
    </>
  );
}
