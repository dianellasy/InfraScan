import infrascanLogo from "../assets/infrascan.svg";
import { Icon, type IconName } from "../components/Icon.tsx";
import { PIPELINE } from "../content/pipeline.ts";
import { ISSUE_TYPES, SEVERITIES } from "../issues/constants.ts";
import { IssueSymbol } from "../issues/IssueSymbol.tsx";
import "./Landing.css";

/**
 * Where "Sign in" leads: an app route, so the sign-in form appears, and after
 * signing in the visitor lands on the Overview dashboard.
 */
const SIGN_IN_HREF = "#/overview";

/** The four workspace areas, in the order a new user meets them. */
const AREAS: ReadonlyArray<{ icon: IconName; title: string; text: string }> = [
  { icon: "upload", title: "Upload & analyze", text: "Dashcam video or photos in, detections out" },
  { icon: "map", title: "Issue map", text: "Every defect pinned where it was found" },
  { icon: "review", title: "Review queue", text: "Uncertain findings wait for a person" },
  { icon: "overview", title: "Overview", text: "Counts, severity mix and what to fix first" },
];

/** Facts about the running system; each one is checkable in the app. */
const FACTS: ReadonlyArray<{ icon: IconName; value: string; label: string }> = [
  { icon: "layers", value: `${ISSUE_TYPES.length} damage types`, label: "Potholes and three crack patterns" },
  { icon: "camera", value: "Image + video", label: "JPEG photos and MP4 dashcam clips" },
  { icon: "pin", value: "GPS-placed", label: "Location read from the footage" },
  { icon: "shield", value: "Human-reviewed", label: "No issue becomes work unchecked" },
];

const TYPE_TEXT: Record<string, string> = {
  pothole: "Bowl-shaped holes that damage tires and wheels",
  alligator_crack: "Interlocking cracks that signal a failing base",
  longitudinal_crack: "Cracks running along the direction of travel",
  transverse_crack: "Cracks running across the lane",
};

function scrollToSection(id: string) {
  // Section links scroll instead of changing the hash: the hash is the app's router.
  document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
}

/** Illustrative product shot: a stylised map with markers and an issue card. */
function HeroPreview() {
  const [critical, moderate, minor] = SEVERITIES;
  return (
    <div className="hero-preview" aria-hidden="true">
      <div className="hero-map">
        <span className="hero-road hero-road-a" />
        <span className="hero-road hero-road-b" />
        <span className="hero-road hero-road-c" />
        <span className="hero-pin" style={{ left: "22%", top: "30%", background: minor.color }} />
        <span className="hero-pin" style={{ left: "58%", top: "62%", background: moderate.color }} />
        <span className="hero-pin" style={{ left: "74%", top: "24%", background: minor.color }} />
        <span className="hero-pin hero-pin-live" style={{ left: "40%", top: "48%", background: critical.color }} />
        <span className="hero-cluster" style={{ left: "82%", top: "70%" }}>7</span>
      </div>

      <div className="hero-card">
        <span className="hero-card-tag">Selected issue</span>
        <div className="hero-card-row">
          <IssueSymbol issueType="pothole" fill={critical.color} textColor={critical.textColor} />
          <span>
            <strong>Pothole</strong>
            <span>6 detections · 3 drives</span>
          </span>
          <span className="severity critical">Critical</span>
        </div>
        <div className="hero-card-bar">
          <span style={{ width: "86%" }} />
        </div>
        <div className="hero-card-meta">
          <span>Model confidence</span>
          <span>86%</span>
        </div>
      </div>

      <div className="hero-chip">
        <Icon name="review" size={16} />
        <span>
          <strong>8</strong> awaiting review
        </span>
      </div>
      <p className="hero-caption">Illustrative preview, not live data</p>
    </div>
  );
}

/** Public home page, shown to signed-out visitors at the bare site address. */
export function Landing() {
  return (
    <div className="landing">
      <header className="landing-header">
        <a className="landing-brand" href="#" aria-label="InfraScan home">
          <img src={infrascanLogo} alt="" />
          <span>
            <span>InfraScan</span>
            <small>Road condition intelligence</small>
          </span>
        </a>
        <nav className="landing-nav" aria-label="Home page sections">
          <button type="button" onClick={() => scrollToSection("how-it-works")}>
            How it works
          </button>
          <button type="button" onClick={() => scrollToSection("detects")}>
            What it detects
          </button>
          <button type="button" onClick={() => scrollToSection("about")}>
            About
          </button>
        </nav>
        <a className="primary-button landing-header-cta" href={SIGN_IN_HREF}>
          Sign in
          <Icon name="arrowRight" size={16} />
        </a>
      </header>

      <main>
        <section className="landing-hero" aria-labelledby="landing-title">
          <div className="landing-hero-copy">
            <span className="landing-pill">
              <span className="landing-pill-dot" />
              Computer-vision road inspection
            </span>
            <h1 id="landing-title">
              Every pothole on the map, <span>ranked by what to fix first.</span>
            </h1>
            <p>
              InfraScan turns ordinary dashcam footage into a mapped, prioritized list of road
              damage, so city crews spend their time repairing roads instead of searching for
              them.
            </p>
            <div className="landing-hero-actions">
              <a className="primary-button" href={SIGN_IN_HREF}>
                <Icon name="scan" size={16} />
                Open the workspace
              </a>
              <button
                type="button"
                className="secondary-button landing-secondary"
                onClick={() => scrollToSection("how-it-works")}
              >
                See how it works
              </button>
            </div>
          </div>
          <HeroPreview />
        </section>

        <section className="landing-areas" aria-label="Workspace areas">
          {AREAS.map((area) => (
            <div key={area.title} className="landing-area">
              <span className="landing-area-icon">
                <Icon name={area.icon} size={20} />
              </span>
              <span>
                <strong>{area.title}</strong>
                <span>{area.text}</span>
              </span>
            </div>
          ))}
        </section>

        <section className="landing-facts" aria-label="At a glance">
          {FACTS.map((fact) => (
            <div key={fact.value}>
              <Icon name={fact.icon} size={20} />
              <span>
                <strong>{fact.value}</strong>
                <span>{fact.label}</span>
              </span>
            </div>
          ))}
        </section>

        <section id="about" className="landing-section landing-about" aria-labelledby="about-title">
          <div>
            <p className="landing-eyebrow">About InfraScan</p>
            <h2 id="about-title">Built for the people who keep roads safe.</h2>
          </div>
          <div>
            <p>
              Cities already drive every street: sweepers, refuse trucks, inspectors. InfraScan
              puts that footage to work. Each detection is placed on the road it came from,
              repeat sightings of the same defect merge into a single issue, and the worst
              issues rise to the top.
            </p>
            <p className="landing-note">
              <Icon name="shield" size={18} />
              InfraScan supports inspectors; it does not replace engineering judgment. Every
              issue is confirmed by a person before it becomes work.
            </p>
          </div>
        </section>

        <section id="how-it-works" className="landing-pipeline" aria-labelledby="pipeline-title">
          <div className="landing-section-heading">
            <p className="landing-eyebrow">How it works</p>
            <h2 id="pipeline-title">From dashcam to work order</h2>
            <p>Five steps turn a routine drive into a list a crew can act on.</p>
          </div>
          <ol>
            {PIPELINE.map((step, i) => (
              <li key={step.title}>
                <span className="landing-step-icon">
                  <Icon name={step.icon} size={22} />
                </span>
                <span className="landing-step-number">{String(i + 1).padStart(2, "0")}</span>
                <strong>{step.title}</strong>
                <span>{step.text}</span>
              </li>
            ))}
          </ol>
        </section>

        <section id="detects" className="landing-section" aria-labelledby="detects-title">
          <div className="landing-section-heading">
            <p className="landing-eyebrow">What it detects</p>
            <h2 id="detects-title">Four kinds of pavement damage</h2>
            <p>Each type has its own marker shape, so the map reads at a glance.</p>
          </div>
          <div className="landing-types">
            {ISSUE_TYPES.map((type) => (
              <div key={type.code} className="landing-type">
                <IssueSymbol issueType={type.code} fill="#1e3a5f" />
                <strong>{type.label}</strong>
                <span>{TYPE_TEXT[type.code]}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="landing-cta" aria-labelledby="cta-title">
          <div>
            <h2 id="cta-title">Ready to see your roads?</h2>
            <p>Sign in to upload footage, explore the issue map and work the review queue.</p>
          </div>
          <a className="primary-button" href={SIGN_IN_HREF}>
            Sign in to InfraScan
            <Icon name="arrowRight" size={16} />
          </a>
        </section>
      </main>

      <footer className="landing-footer">
        <span>InfraScan · Road damage detection</span>
        <span>Fullerton, CA workspace</span>
      </footer>
    </div>
  );
}

export default Landing;
