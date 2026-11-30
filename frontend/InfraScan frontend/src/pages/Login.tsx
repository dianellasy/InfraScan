import { useId, useState, type FormEvent } from "react";
import infrascanLogo from "../assets/infrascan.svg";
import "./Login.css";

export type LoginProps = {
  onSignIn: (email: string, password: string) => void;
  /** Offers "Create an account" when provided. */
  onSignUp?: (email: string, password: string) => void;
  loading?: boolean;
  error?: string | null;
};

const MIN_PASSWORD_LENGTH = 8;

export function Login({ onSignIn, onSignUp, loading = false, error }: LoginProps) {
  const [mode, setMode] = useState<"sign-in" | "sign-up">("sign-in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const id = useId();
  const headingId = `${id}-heading`;
  const emailId = `${id}-email`;
  const passwordId = `${id}-password`;
  const errorId = `${id}-error`;
  const signingUp = mode === "sign-up" && onSignUp !== undefined;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (signingUp) onSignUp(email, password);
    else onSignIn(email, password);
  }

  return (
    <main className="login-page">
      <section className="login-card" aria-labelledby={headingId}>
        <div className="login-brand">
          <img src={infrascanLogo} alt="" />
          <span>InfraScan</span>
        </div>

        <div className="login-heading">
          <h1 id={headingId}>{signingUp ? "Create your account" : "Welcome back!"}</h1>
          <p>
            {signingUp
              ? "Report road damage and follow what happens to it."
              : "Sign in to access your InfraScan account."}
          </p>
        </div>

        <form
          className="login-form"
          onSubmit={handleSubmit}
          aria-busy={loading}
          aria-labelledby={headingId}
          aria-describedby={error ? errorId : undefined}
        >
          <div className="login-field">
            <label htmlFor={emailId}>Email address</label>
            <input
              id={emailId}
              type="email"
              placeholder="name@example.com"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              disabled={loading}
              required
            />
          </div>

          <div className="login-field">
            <label htmlFor={passwordId}>Password</label>
            <input
              id={passwordId}
              type="password"
              placeholder={signingUp ? `At least ${MIN_PASSWORD_LENGTH} characters` : "Enter your password"}
              autoComplete={signingUp ? "new-password" : "current-password"}
              minLength={signingUp ? MIN_PASSWORD_LENGTH : undefined}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              disabled={loading}
              required
            />
          </div>

          {error && (
            <p className="login-error" id={errorId} role="alert">
              {error}
            </p>
          )}

          <button className="login-submit" type="submit" disabled={loading}>
            {signingUp
              ? loading
                ? "Creating account…"
                : "Create account"
              : loading
                ? "Signing in…"
                : "Sign in"}
          </button>
        </form>

        {onSignUp && (
          <p className="login-switch">
            {signingUp ? "Already have an account?" : "New to InfraScan?"}{" "}
            <button
              type="button"
              className="login-switch-button"
              onClick={() => setMode(signingUp ? "sign-in" : "sign-up")}
              disabled={loading}
            >
              {signingUp ? "Sign in" : "Create an account"}
            </button>
          </p>
        )}
      </section>
    </main>
  );
}

export default Login;
