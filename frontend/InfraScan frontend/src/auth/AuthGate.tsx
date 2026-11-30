import { Fragment, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Landing } from "../pages/Landing.tsx";
import { Login } from "../pages/Login.tsx";
import { useIsSiteHome } from "../routing.ts";
import { AuthContext, type AuthContextValue } from "./AuthContext.ts";
import { auth, authConfigError, type AuthError, type Session } from "./authClient.ts";
import { onUnauthorized } from "./session.ts";
import "./auth.css";

type GateState =
  | { status: "restoring" }
  | { status: "signed-out"; notice: string | null }
  | { status: "signed-in"; session: Session };

const SESSION_EXPIRED = "Your session has expired. Sign in again to continue.";
const UNREACHABLE = "Unable to reach InfraScan. Check your connection and try again.";

function authErrorMessage(error: AuthError, mode: "sign-in" | "sign-up"): string {
  if (error.code === "INVALID_CREDENTIALS") return "The email address or password is incorrect.";
  if (error.code === "RATE_LIMITED") return "Too many attempts. Wait a few minutes and try again.";
  if (error.code === "EMAIL_TAKEN") return "An account already uses this email. Sign in instead.";
  if (error.code === "SIGN_UP_DISABLED") return "Sign-up is closed. Ask an administrator for an account.";
  return error.message || (mode === "sign-up" ? "Unable to create the account." : "Unable to sign in.");
}

/** Renders `children` only for a signed-in user; otherwise the sign-in page. */
export function AuthGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<GateState>({ status: "restoring" });
  const [working, setWorking] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const atSiteHome = useIsSiteHome();

  useEffect(() => {
    let active = true;
    const apply = (session: Session | null) => {
      if (!active) return;
      setState((current) => {
        if (session) return { status: "signed-in", session };
        return current.status === "signed-out" ? current : { status: "signed-out", notice: null };
      });
    };

    void auth.getSession().then(({ data }) => apply(data.session));
    const { data } = auth.onAuthStateChange((_event, session) => apply(session));
    const stopListening = onUnauthorized(() => {
      if (!active) return;
      setState({ status: "signed-out", notice: SESSION_EXPIRED });
      void auth.signOut({ scope: "local" });
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
      stopListening();
    };
  }, []);

  const submit = useCallback(
    async (mode: "sign-in" | "sign-up", email: string, password: string) => {
      setWorking(true);
      setAuthError(null);
      try {
        const { data, error } =
          mode === "sign-up"
            ? await auth.signUp({ email, password })
            : await auth.signInWithPassword({ email, password });
        if (error) {
          setAuthError(authErrorMessage(error, mode));
        } else if (data.session) {
          setState({ status: "signed-in", session: data.session });
        }
      } catch {
        setAuthError(UNREACHABLE);
      } finally {
        setWorking(false);
      }
    },
    [],
  );

  const signIn = useCallback(
    (email: string, password: string) => void submit("sign-in", email, password),
    [submit],
  );
  const signUp = useCallback(
    (email: string, password: string) => void submit("sign-up", email, password),
    [submit],
  );

  const signOut = useCallback(async () => {
    // A job or Issue link from this session should not carry over to the next user.
    window.location.hash = "#/";
    setState({ status: "signed-out", notice: null });
    try {
      // A failed server-side revocation must still clear the stored session.
      const { error } = await auth.signOut();
      if (error) await auth.signOut({ scope: "local" });
    } catch {
      await auth.signOut({ scope: "local" });
    }
  }, []);

  const session = state.status === "signed-in" ? state.session : null;
  const context = useMemo<AuthContextValue | null>(
    () => (session ? { user: session.user, signOut } : null),
    [session, signOut],
  );

  if (authConfigError !== null) {
    return (
      <main className="auth-status" role="alert">
        <h1>Sign-in is not configured</h1>
        <p>{authConfigError}</p>
      </main>
    );
  }
  if (state.status === "restoring") {
    return (
      <main className="auth-status" aria-busy="true">
        <p role="status">Restoring your session…</p>
      </main>
    );
  }
  if (context === null) {
    const notice = state.status === "signed-out" ? state.notice : null;
    // The bare site address is the public home page. A session-expiry notice
    // always goes to sign-in, so the message is never hidden behind it.
    if (atSiteHome && notice === null) return <Landing />;
    return (
      <Login onSignIn={signIn} onSignUp={signUp} loading={working} error={authError ?? notice} />
    );
  }
  return (
    <AuthContext.Provider value={context}>
      {/* Keyed so switching accounts never shows the previous user's page state. */}
      <Fragment key={context.user.id}>{children}</Fragment>
    </AuthContext.Provider>
  );
}

export default AuthGate;
