import { useCallback, useEffect, useState } from "react";
import { isAbortError } from "../api/request.ts";
import { Icon, type IconName } from "../components/Icon.tsx";
import { PIPELINE } from "../content/pipeline.ts";
import {
  ISSUE_TYPES,
  SEVERITIES,
  issueTypeInfo,
  severityInfo,
  statusLabel,
} from "../issues/constants.ts";
import { formatDateTime } from "../issues/format.ts";
import { IssueSymbol } from "../issues/IssueSymbol.tsx";
import { issueHref } from "../routing.ts";
import { fetchOverview, percent, type OverviewData } from "./overviewApi.ts";
import "../App.css";
import "./Overview.css";

type LoadState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; data: OverviewData };


function KpiCard({
  icon,
  label,
  value,
  caption,
  tone,
}: {
  icon: IconName;
  label: string;
  value: number;
  caption: string;
  tone: "brand" | "critical" | "review" | "resolved";
}) {
  return (
    <div className={`kpi-card kpi-${tone}`}>
      <span className="kpi-icon">
        <Icon name={icon} size={18} />
      </span>
      <p className="kpi-label">{label}</p>
      <p className="kpi-value tabular">{value.toLocaleString()}</p>
      <p className="kpi-caption">{caption}</p>
    </div>
  );
}

function SeverityMix({ data }: { data: OverviewData }) {
  const ranked = SEVERITIES.reduce((sum, s) => sum + data.bySeverity[s.value], 0);
  return (
    <section className="panel overview-card" aria-labelledby="severity-heading">
      <header className="overview-card-heading">
        <h2 id="severity-heading">Severity mix</h2>
        <span className="overview-card-meta tabular">{ranked.toLocaleString()} issues</span>
      </header>
      <div className="severity-bar" role="img" aria-label={SEVERITIES.map(
        (s) => `${s.label}: ${data.bySeverity[s.value]}`,
      ).join(", ")}>
        {ranked === 0 ? (
          <span className="severity-bar-empty" />
        ) : (
          SEVERITIES.map((s) =>
            data.bySeverity[s.value] > 0 ? (
              <span
                key={s.value}
                style={{ flexGrow: data.bySeverity[s.value], background: s.color }}
              />
            ) : null,
          )
        )}
      </div>
      <ul className="severity-legend">
        {SEVERITIES.map((s) => (
          <li key={s.value}>
            <span className="legend-dot" style={{ background: s.color }} />
            <span className="legend-label">{s.label}</span>
            <span className="legend-value tabular">{data.bySeverity[s.value].toLocaleString()}</span>
            <span className="legend-share tabular">{percent(data.bySeverity[s.value], ranked)}%</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function DamageTypes({ data }: { data: OverviewData }) {
  const max = Math.max(1, ...ISSUE_TYPES.map((t) => data.byType[t.code]));
  const rows = [...ISSUE_TYPES].sort((a, b) => data.byType[b.code] - data.byType[a.code]);
  return (
    <section className="panel overview-card" aria-labelledby="types-heading">
      <header className="overview-card-heading">
        <h2 id="types-heading">Damage types</h2>
        <span className="overview-card-meta">By issue</span>
      </header>
      <ul className="type-bars">
        {rows.map((type) => (
          <li key={type.code}>
            <span className="type-bar-label">
              <IssueSymbol issueType={type.code} fill="#334155" />
              {type.label}
            </span>
            <span className="type-bar-track">
              <span
                className="type-bar-fill"
                style={{ width: `${(data.byType[type.code] / max) * 100}%` }}
              />
            </span>
            <span className="type-bar-value tabular">{data.byType[type.code].toLocaleString()}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function PriorityList({ data }: { data: OverviewData }) {
  return (
    <section className="panel overview-card priority-card" aria-labelledby="priority-heading">
      <header className="overview-card-heading">
        <h2 id="priority-heading">Highest-priority issues</h2>
        <a className="overview-card-link" href="#/map">
          Open map <Icon name="arrowRight" size={14} />
        </a>
      </header>
      {data.priority.length === 0 ? (
        <div className="overview-empty">
          <Icon name="upload" size={22} />
          <p>No issues yet. Upload dashcam footage to start building the picture.</p>
        </div>
      ) : (
        <ul className="priority-list">
          {data.priority.map((issue) => {
            const severity = severityInfo(issue.severity);
            return (
              <li key={issue.issue_id}>
                <a href={issueHref(issue.issue_id)}>
                  <IssueSymbol
                    issueType={issue.issue_type_code}
                    fill={severity.color}
                    textColor={severity.textColor}
                  />
                  <span className="priority-main">
                    <strong>{issueTypeInfo(issue.issue_type_code).label}</strong>
                    <span>
                      {issue.detection_count} detection{issue.detection_count === 1 ? "" : "s"} ·
                      last seen {formatDateTime(issue.last_seen_at)}
                    </span>
                  </span>
                  <span className={`severity ${issue.severity}`}>{severity.label}</span>
                  <span className={`status-pill ${issue.status}`}>{statusLabel(issue.status)}</span>
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function OverviewSkeleton() {
  return (
    <div aria-busy="true">
      <p className="visually-hidden" role="status">Loading overview…</p>
      <div className="kpi-grid">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="kpi-card">
            <span className="skeleton" style={{ width: 36, height: 36, borderRadius: 10 }} />
            <span className="skeleton" style={{ width: "50%", height: 12, marginTop: 16 }} />
            <span className="skeleton" style={{ width: "40%", height: 30, marginTop: 10 }} />
          </div>
        ))}
      </div>
      <div className="overview-grid">
        <div className="panel overview-card">
          <span className="skeleton" style={{ height: 180 }} />
        </div>
        <div className="panel overview-card">
          <span className="skeleton" style={{ height: 180 }} />
        </div>
      </div>
    </div>
  );
}

/** Landing page after sign-in: the state of the road network, and where to start. */
function Overview() {
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetchOverview(controller.signal).then(
      (data) => setState({ status: "ready", data }),
      (error: unknown) => {
        if (!isAbortError(error)) setState({ status: "error" });
      },
    );
    return () => controller.abort();
  }, [attempt]);

  const retry = useCallback(() => {
    setState({ status: "loading" });
    setAttempt((n) => n + 1);
  }, []);

  return (
    <div className="overview-page">
      <section className="intro overview-intro">
        <div>
          <p className="eyebrow">Fullerton, CA · Road network</p>
          <h1>Road condition overview</h1>
          <p>
            Every pothole and crack InfraScan has found, grouped into issues and ranked by
            severity, so crews fix the worst roads first.
          </p>
        </div>
        <div className="overview-actions">
          <a href="#/" className="primary-button">
            <Icon name="upload" size={16} />
            New inspection
          </a>
          <a href="#/review" className="secondary-button">
            <Icon name="review" size={16} />
            Review queue
          </a>
        </div>
      </section>

      {state.status === "loading" && <OverviewSkeleton />}

      {state.status === "error" && (
        <div className="error-banner overview-error" role="alert">
          <Icon name="alert" size={18} />
          <span>Couldn’t load the overview. Check that the InfraScan API is running.</span>
          <button type="button" className="secondary-button" onClick={retry}>
            Try again
          </button>
        </div>
      )}

      {state.status === "ready" && (
        <>
          <div className="kpi-grid">
            <KpiCard
              icon="layers"
              label="Road issues"
              value={state.data.total}
              caption="Unique defects on record"
              tone="brand"
            />
            <KpiCard
              icon="alert"
              label="Critical"
              value={state.data.bySeverity.critical}
              caption="Highest repair priority"
              tone="critical"
            />
            <KpiCard
              icon="review"
              label="Awaiting review"
              value={state.data.needsReview}
              caption="Need a human decision"
              tone="review"
            />
            <KpiCard
              icon="check"
              label="Resolved"
              value={state.data.byStatus.resolved}
              caption="Repaired and closed"
              tone="resolved"
            />
          </div>

          <div className="overview-grid">
            <PriorityList data={state.data} />
            <div className="overview-stack">
              <SeverityMix data={state.data} />
              <DamageTypes data={state.data} />
            </div>
          </div>
        </>
      )}

      <section className="panel pipeline" aria-labelledby="pipeline-heading">
        <header className="overview-card-heading">
          <h2 id="pipeline-heading">How InfraScan works</h2>
          <span className="overview-card-meta">From dashcam to work order</span>
        </header>
        <ol className="pipeline-steps">
          {PIPELINE.map((step, i) => (
            <li key={step.title}>
              <span className="pipeline-icon">
                <Icon name={step.icon} size={20} />
              </span>
              <span className="pipeline-number tabular">{String(i + 1).padStart(2, "0")}</span>
              <strong>{step.title}</strong>
              <span>{step.text}</span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

export default Overview;
