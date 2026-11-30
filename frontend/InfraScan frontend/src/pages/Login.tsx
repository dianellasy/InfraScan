import { useId, useState, type FormEvent } from "react";
import infrascanLogo from "../assets/infrascan.svg";
import { Icon, type IconName } from "../components/Icon.tsx";
import { IssueSymbol } from "../issues/IssueSymbol.tsx";
import { SEVERITIES } from "../issues/constants.ts";
import "./Login.css";

/** Facts shown beside the form: each one is true of the running system. */
const FACTS: ReadonlyArray<{ icon: IconName; title: string; text: string }> = [
  { icon: "camera", title: "Dashcam footage", text: "Images or MP4 video from routine drives" },
  { icon: "pin", title: "GPS-placed", text: "Every finding pinned to the road it came from" },
  { icon: "shield", title: "Human-reviewed", text: "People confirm issues before crews act" },
];

const CRITICAL = SEVERITIES[0];

/** The product story for the sign-in page; purely presentational. */
function LoginShowcase() {
  return (
    <section className="login-showcase" aria-label="About InfraScan">
      <a className="login-showcase-brand" href="#">
        <img src={infrascanLogo} alt="" />
        <span>InfraScan</span>
      </a>

      <div className="login-showcase-copy">
        <p className="login-showcase-eyebrow">Road condition intelligence</p>
        <h2>Find road damage from the footage your fleet already records.</h2>
        <p>
          InfraScan turns dashcam video into a ranked, mapped list of potholes and cracks, so
          repair crews start with the roads that need them most.
        </p>
      </div>

      <div className="login-sample" aria-hidden="true">
        <span className="login-sample-tag">Example issue</span>
        <div className="login-sample-row">
          <IssueSymbol issueType="pothole" fill={CRITICAL.color} textColor={CRITICAL.textColor} />
          <div>
            <strong>Pothole</strong>
            <span>6 detections · 3 drives</span>
          </div>
          <span className="severity critical">Critical</span>
        </div>
        <div className="login-sample-bar">
          <span style={{ width: "86%" }} />
        </div>
        <div className="login-sample-meta">
          <span>Model confidence</span>
          <span>86%</span>
        </div>
      </div>

      <ul className="login-facts">
        {FACTS.map((fact) => (
          <li key={fact.title}>
            <span className="login-fact-icon">
              <Icon name={fact.icon} size={18} />
            </span>
            <span>
              <strong>{fact.title}</strong>
              <span>{fact.text}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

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
      <LoginShowcase />
      <div className="login-panel">
      <a className="login-home-link" href="#">
        <Icon name="arrowRight" size={15} className="icon-flip" />
        Back to home
      </a>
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
      </div>
    </main>
  );
}

export default Login;
