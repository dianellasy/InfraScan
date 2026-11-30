import { useCallback, useEffect, useState } from "react";
import { isAbortError } from "../api/request.ts";
import { isPrivileged, useAuth } from "../auth/AuthContext.ts";
import {
  ISSUE_TYPES,
  SEVERITIES,
  STATUSES,
  issueTypeInfo,
  reviewReasonLabel,
  statusLabel,
} from "../issues/constants.ts";
import { EvidenceImage } from "../issues/EvidenceImage.tsx";
import { issueHref, mapHref } from "../routing.ts";
import { fetchAnalyticsDashboard } from "./api.ts";
import { downloadAnalyticsCsv } from "./csvExport.ts";
import { HotspotMap } from "./HotspotMap.tsx";
import { TrendChart } from "./TrendChart.tsx";
import type {
  AnalyticsDashboard,
  AnalyticsFilters,
  AnalyticsKPIs,
  DamageMatrixEntry,
  PipelineTelemetry,
  ReviewReasonCount,
  SpatialHotspot,
  StatusCount,
  UrgentIssue,
} from "./types.ts";
import "./analytics.css";

type PresetKey = "7d" | "30d" | "all" | "custom";

function daysAgoIso(days: number): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

function dateRangeForPreset(preset: Exclude<PresetKey, "custom">): {
  fromDate: string;
  toDate: string;
} {
  if (preset === "7d") return { fromDate: daysAgoIso(7), toDate: daysAgoIso(0) };
  if (preset === "30d") return { fromDate: daysAgoIso(30), toDate: daysAgoIso(0) };
  return { fromDate: "", toDate: "" };
}

function toggleValue(list: string[], value: string): string[] {
  return list.includes(value) ? list.filter((entry) => entry !== value) : [...list, value];
}

function DamageTypeRows({
  matrix,
  selectedTypes,
  onToggleType,
}: {
  matrix: DamageMatrixEntry[];
  selectedTypes: string[];
  onToggleType: (code: string) => void;
}) {
  const byType = new Map<string, Record<string, number>>();
  for (const type of ISSUE_TYPES) {
    byType.set(type.code, { critical: 0, moderate: 0, minor: 0 });
  }
  for (const entry of matrix) {
    const counts = byType.get(entry.classification) ?? { critical: 0, moderate: 0, minor: 0 };
    counts[entry.severity] = (counts[entry.severity] ?? 0) + entry.detection_count;
    byType.set(entry.classification, counts);
  }

  // The matrix leaves out dismissed issues, so shares are of what it contains.
  const totalIssues = matrix.reduce((sum, entry) => sum + entry.detection_count, 0);

  return (
    <div className="bar-list">
      {Array.from(byType.entries()).map(([code, counts]) => {
        const typeTotal = (counts.critical ?? 0) + (counts.moderate ?? 0) + (counts.minor ?? 0);
        const typeInfo = issueTypeInfo(code);
        return (
          <button
            type="button"
            className="interactive-bar-row"
            key={code}
            aria-pressed={selectedTypes.includes(code)}
            onClick={() => onToggleType(code)}
          >
            <div className="bar-row-head">
              <strong>{typeInfo.label}</strong>
              <span>
                {typeTotal} {typeTotal === 1 ? "issue" : "issues"}
                {totalIssues > 0 ? ` (${Math.round((typeTotal / totalIssues) * 100)}%)` : ""}
              </span>
            </div>
            <div className="bar-track" aria-label={`${typeInfo.label} severity breakdown`}>
              {SEVERITIES.map((sev) => {
                const count = counts[sev.value] ?? 0;
                const widthPct = totalIssues > 0 ? (count / totalIssues) * 100 : 0;
                if (widthPct <= 0) return null;
                return (
                  <div
                    key={sev.value}
                    className="bar-fill"
                    style={{ width: `${widthPct}%`, backgroundColor: sev.color }}
                    title={`${sev.label}: ${count}`}
                  />
                );
              })}
            </div>
          </button>
        );
      })}
    </div>
  );
}

function KpiSummaryGrid({ kpis }: { kpis: AnalyticsKPIs }) {
  return (
    <div className="kpi-grid">
      <div className="panel kpi-card">
        <span className="eyebrow">DEDUPLICATED ISSUES</span>
        <span className="kpi-value">{kpis.total_issues}</span>
        <span className="kpi-label">Unique road problems</span>
        <span className="kpi-sub">Across {kpis.surveyed_cells} surveyed grid cells</span>
      </div>

      <div className={`panel kpi-card ${kpis.open_critical_issues > 0 ? "urgent" : ""}`}>
        <span className="eyebrow">PRIORITY BACKLOG</span>
        <span className="kpi-value">{kpis.open_critical_issues}</span>
        <span className="kpi-label">Open critical issues</span>
        <span className="kpi-sub">
          <a className="analytics-link" href="#/map">
            Inspect on map →
          </a>
        </span>
      </div>

      <div className="panel kpi-card">
        <span className="eyebrow">HUMAN TRIAGE</span>
        <span className="kpi-value">{kpis.pending_review_issues}</span>
        <span className="kpi-label">Pending review</span>
        <span className="kpi-sub">
          <a className="analytics-link" href="#/review">
            Open review queue →
          </a>
        </span>
      </div>

      <div className="panel kpi-card">
        <span className="eyebrow">REPAIR PROGRESS</span>
        <span className="kpi-value">{kpis.resolution_rate.toFixed(1)}%</span>
        <span className="kpi-label">Resolution rate</span>
        <span className="kpi-sub">
          {kpis.resolved_issues} resolved · {kpis.accepted_issues} accepted
        </span>
      </div>

      <div className="panel kpi-card">
        <span className="eyebrow">EVIDENCE & JOBS</span>
        <span className="kpi-value">{kpis.total_detections}</span>
        <span className="kpi-label">Raw detections</span>
        <span className="kpi-sub">
          {kpis.avg_detections_per_issue}x per issue · {kpis.completed_jobs}/{kpis.total_jobs} jobs
          ok
        </span>
      </div>
    </div>
  );
}

function LifecyclePanel({
  statusBreakdown,
  reviewReasons,
  selectedStatuses,
  onToggleStatus,
}: {
  statusBreakdown: StatusCount[];
  reviewReasons: ReviewReasonCount[];
  selectedStatuses: string[];
  onToggleStatus: (status: string) => void;
}) {
  return (
    <section className="panel analytics-panel">
      <div className="analytics-panel-head">
        <div>
          <p className="eyebrow">OPERATIONAL LIFECYCLE</p>
          <h2>Issue status & triage diagnostics</h2>
        </div>
        <a className="analytics-link" href="#/review">
          Review queue →
        </a>
      </div>

      <div className="bar-list">
        {statusBreakdown.map((entry) => (
          <button
            type="button"
            className="interactive-bar-row"
            key={entry.status}
            aria-pressed={selectedStatuses.includes(entry.status)}
            onClick={() => onToggleStatus(entry.status)}
          >
            <div className="bar-row-head">
              <span>{statusLabel(entry.status)}</span>
              <strong>
                {entry.count} ({entry.percentage.toFixed(1)}%)
              </strong>
            </div>
            <div className="bar-track">
              <div
                className={`bar-fill status-${entry.status}`}
                style={{ width: `${entry.percentage}%` }}
              />
            </div>
          </button>
        ))}
      </div>

      <div className="review-diagnostics">
        <h3>Why issues entered review</h3>
        {reviewReasons.length === 0 ? (
          <p className="kpi-sub">No issues currently flagged with a review reason.</p>
        ) : (
          reviewReasons.map((entry) => (
            <div className="reason-row" key={entry.reason}>
              <span>{reviewReasonLabel(entry.reason)}</span>
              <span className="reason-count">{entry.count}</span>
            </div>
          ))
        )}
      </div>
    </section>
  );
}

function TelemetryPanel({ telemetry }: { telemetry: PipelineTelemetry }) {
  return (
    <section className="panel analytics-panel">
      <div className="analytics-panel-head">
        <div>
          <p className="eyebrow">MODEL & PIPELINE TELEMETRY</p>
          <h2>Confidence, GPS accuracy & job throughput</h2>
        </div>
        <div className="version-pills">
          {telemetry.model_versions.map((mv) => (
            <span className="version-pill" key={mv.model_version}>
              Model <strong>{mv.model_version}</strong>: {mv.job_count}{" "}
              {mv.job_count === 1 ? "job" : "jobs"}
            </span>
          ))}
        </div>
      </div>

      <div className="telemetry-grid">
        <div className="telemetry-stat">
          <strong>
            {telemetry.avg_confidence != null
              ? `${(telemetry.avg_confidence * 100).toFixed(1)}%`
              : "—"}
          </strong>
          <span>Avg detection confidence</span>
        </div>
        <div className="telemetry-stat">
          <strong>
            {telemetry.low_confidence_detections} ({telemetry.low_confidence_rate.toFixed(1)}%)
          </strong>
          <span>Low-confidence (&lt;50%)</span>
        </div>
        <div className="telemetry-stat">
          <strong>
            {telemetry.avg_location_accuracy_m != null
              ? `±${telemetry.avg_location_accuracy_m} m`
              : "—"}
          </strong>
          <span>
            Avg GPS accuracy ({telemetry.located_issues} located / {telemetry.unlocated_issues}{" "}
            unlocated)
          </span>
        </div>
        <div className="telemetry-stat">
          <strong>
            {telemetry.image_jobs} JPEG / {telemetry.video_jobs} MP4
          </strong>
          <span>Survey media breakdown</span>
        </div>
        <div className="telemetry-stat">
          <strong>
            {telemetry.avg_job_duration_seconds != null
              ? `${telemetry.avg_job_duration_seconds.toFixed(1)} s`
              : "—"}
          </strong>
          <span>Avg worker job turnaround</span>
        </div>
      </div>
    </section>
  );
}

function UrgentIssuesPanel({ urgentIssues }: { urgentIssues: UrgentIssue[] }) {
  return (
    <section className="panel analytics-panel">
      <div className="analytics-panel-head">
        <div>
          <p className="eyebrow">IMMEDIATE ACTION</p>
          <h2>Top open priority issues</h2>
        </div>
        <a className="analytics-link" href="#/map">
          Explore all on map →
        </a>
      </div>

      {urgentIssues.length === 0 ? (
        <p className="empty-state">No open issues matching the active filters.</p>
      ) : (
        <div className="urgent-grid">
          {urgentIssues.map((issue) => (
            <a key={issue.issue_id} href={issueHref(issue.issue_id)} className="urgent-card">
              {issue.evidence_thumbnail_url ? (
                <EvidenceImage
                  path={issue.evidence_thumbnail_url}
                  alt={issueTypeInfo(issue.issue_type_code).label}
                  className="urgent-thumb"
                />
              ) : (
                <div className="evidence-placeholder">No evidence thumbnail</div>
              )}
              <div className="urgent-card-body">
                <div className="urgent-card-top">
                  <strong>{issueTypeInfo(issue.issue_type_code).label}</strong>
                  <span className={`sev-badge ${issue.severity}`}>{issue.severity}</span>
                </div>
                <span className="urgent-card-meta">
                  {statusLabel(issue.status)} · {issue.detection_count}{" "}
                  {issue.detection_count === 1 ? "detection" : "detections"}
                </span>
                <span className="urgent-card-meta">
                  {new Date(issue.last_seen_at).toLocaleDateString()}
                </span>
              </div>
            </a>
          ))}
        </div>
      )}
    </section>
  );
}

function HotspotsPanel({ hotspots }: { hotspots: SpatialHotspot[] }) {
  return (
    <section className="panel analytics-panel">
      <div className="analytics-panel-head">
        <div>
          <p className="eyebrow">SPATIAL PRIORITY</p>
          <h2>Top damage hotspots (~220 m cells)</h2>
        </div>
        <a className="analytics-link" href="#/map">
          Open full map →
        </a>
      </div>

      {hotspots.length === 0 ? (
        <p className="empty-state">No geolocated hotspots match the active filters.</p>
      ) : (
        <div className="hotspot-split">
          <HotspotMap hotspots={hotspots} />

          <div className="hotspot-table-wrap">
            <table className="hotspot-table">
              <thead>
                <tr>
                  <th>Rank</th>
                  <th>Dominant Type</th>
                  <th>Issues</th>
                  <th>Severity Mix</th>
                  <th>Score</th>
                  <th>Map</th>
                </tr>
              </thead>
              <tbody>
                {hotspots.map((spot, idx) => (
                  <tr key={`${spot.latitude}_${spot.longitude}`}>
                    <td>#{idx + 1}</td>
                    <td>
                      <strong>{issueTypeInfo(spot.dominant_type).label}</strong>
                    </td>
                    <td>{spot.issue_count}</td>
                    <td>
                      <div className="sev-badges">
                        {spot.critical_count > 0 && (
                          <span className="sev-badge critical">{spot.critical_count} critical</span>
                        )}
                        {spot.moderate_count > 0 && (
                          <span className="sev-badge moderate">{spot.moderate_count} moderate</span>
                        )}
                        {spot.minor_count > 0 && (
                          <span className="sev-badge minor">{spot.minor_count} minor</span>
                        )}
                      </div>
                    </td>
                    <td>{spot.severity_score}</td>
                    <td>
                      <a
                        className="map-jump-btn"
                        href={mapHref({
                          south: spot.south,
                          west: spot.west,
                          north: spot.north,
                          east: spot.east,
                        })}
                      >
                        View on map →
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}

export function AnalyticsPage() {
  const auth = useAuth();
  const allowed = !auth || isPrivileged(auth.user);
  const [preset, setPreset] = useState<PresetKey>("all");
  const [filters, setFilters] = useState<AnalyticsFilters>({
    fromDate: "",
    toDate: "",
    issueTypes: [],
    severities: [],
    statuses: [],
  });
  const [dashboard, setDashboard] = useState<AnalyticsDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!allowed) return;
    const controller = new AbortController();
    fetchAnalyticsDashboard(filters, controller.signal)
      .then((payload) => {
        if (controller.signal.aborted) return;
        setDashboard(payload);
        setError("");
      })
      .catch((loadError: unknown) => {
        if (controller.signal.aborted || isAbortError(loadError)) return;
        setError(loadError instanceof Error ? loadError.message : "Failed to load analytics.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => {
      controller.abort();
    };
  }, [allowed, filters]);

  const applyFilters = useCallback(
    (updater: (current: AnalyticsFilters) => AnalyticsFilters) => {
      setLoading(true);
      setFilters(updater);
    },
    [],
  );

  const selectPreset = (next: Exclude<PresetKey, "custom">) => {
    setPreset(next);
    const range = dateRangeForPreset(next);
    applyFilters((curr) => ({ ...curr, ...range }));
  };

  const hasCrossFilters =
    filters.issueTypes.length > 0 ||
    filters.severities.length > 0 ||
    filters.statuses.length > 0 ||
    filters.fromDate !== "" ||
    filters.toDate !== "";

  const clearAllFilters = () => {
    setPreset("all");
    applyFilters(() => ({
      fromDate: "",
      toDate: "",
      issueTypes: [],
      severities: [],
      statuses: [],
    }));
  };

  if (!allowed) {
    return (
      <p className="empty-state" role="status">
        Analytics are available to municipal administrators and developers.
      </p>
    );
  }

  return (
    <section className="analytics-page" aria-label="Infrastructure analytics">
      <div className="analytics-header">
        <div>
          <p className="eyebrow">INFRASTRUCTURE INTELLIGENCE</p>
          <h1>Road condition analytics</h1>
          <p>
            Deduplicated road issues, model telemetry, spatial hotspots, and triage diagnostics.
          </p>
        </div>

        <div className="analytics-actions">
          <div className="preset-group" role="group" aria-label="Date range presets">
            {(
              [
                ["7d", "7 days"],
                ["30d", "30 days"],
                ["all", "All time"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className="preset-btn"
                aria-pressed={preset === key}
                onClick={() => selectPreset(key)}
              >
                {label}
              </button>
            ))}
          </div>

          <label className="date-field">
            From
            <input
              type="date"
              value={filters.fromDate}
              onChange={(e) => {
                setPreset("custom");
                const dateValue = e.target.value;
                applyFilters((curr) => ({ ...curr, fromDate: dateValue }));
              }}
            />
          </label>
          <label className="date-field">
            To
            <input
              type="date"
              value={filters.toDate}
              onChange={(e) => {
                setPreset("custom");
                const dateValue = e.target.value;
                applyFilters((curr) => ({ ...curr, toDate: dateValue }));
              }}
            />
          </label>
          <button
            type="button"
            className="export-btn"
            disabled={!dashboard}
            onClick={() => dashboard && downloadAnalyticsCsv(dashboard)}
          >
            Download CSV
          </button>
        </div>
      </div>

      <div className="panel cross-filter-bar" role="region" aria-label="Cross filters">
        <div className="filter-cluster">
          <span className="filter-cluster-label">Type</span>
          {ISSUE_TYPES.map((type) => (
            <button
              key={type.code}
              type="button"
              className="filter-chip"
              aria-pressed={filters.issueTypes.includes(type.code)}
              onClick={() =>
                applyFilters((curr) => ({
                  ...curr,
                  issueTypes: toggleValue(curr.issueTypes, type.code),
                }))
              }
            >
              {type.label}
            </button>
          ))}
        </div>

        <div className="filter-cluster">
          <span className="filter-cluster-label">Severity</span>
          {SEVERITIES.map((sev) => (
            <button
              key={sev.value}
              type="button"
              className="filter-chip"
              aria-pressed={filters.severities.includes(sev.value)}
              onClick={() =>
                applyFilters((curr) => ({
                  ...curr,
                  severities: toggleValue(curr.severities, sev.value),
                }))
              }
            >
              {sev.label}
            </button>
          ))}
        </div>

        <div className="filter-cluster">
          <span className="filter-cluster-label">Status</span>
          {STATUSES.map((st) => (
            <button
              key={st.value}
              type="button"
              className="filter-chip"
              aria-pressed={filters.statuses.includes(st.value)}
              onClick={() =>
                applyFilters((curr) => ({
                  ...curr,
                  statuses: toggleValue(curr.statuses, st.value),
                }))
              }
            >
              {st.label}
            </button>
          ))}
        </div>

        {hasCrossFilters && (
          <button type="button" className="clear-filters-btn" onClick={clearAllFilters}>
            Clear filters
          </button>
        )}
      </div>

      {error && (
        <div className="error-banner" role="alert">
          <strong>Analytics error:</strong> {error}
        </div>
      )}

      {loading && !dashboard ? (
        <div className="panel analytics-panel">
          <p className="empty-state">Loading analytics…</p>
        </div>
      ) : dashboard ? (
        <>
          <KpiSummaryGrid kpis={dashboard.kpis} />

          <div className="analytics-two-col">
            <LifecyclePanel
              statusBreakdown={dashboard.status_breakdown}
              reviewReasons={dashboard.review_reasons}
              selectedStatuses={filters.statuses}
              onToggleStatus={(statusCode) =>
                applyFilters((curr) => ({
                  ...curr,
                  statuses: toggleValue(curr.statuses, statusCode),
                }))
              }
            />

            <section className="panel analytics-panel">
              <div className="analytics-panel-head">
                <div>
                  <p className="eyebrow">DAMAGE COMPOSITION</p>
                  <h2>Issues by type & severity (click to filter)</h2>
                </div>
                <div className="matrix-legend">
                  {SEVERITIES.map((sev) => (
                    <span className="legend-item" key={sev.value}>
                      <span className="legend-dot" style={{ backgroundColor: sev.color }} />
                      {sev.label}
                    </span>
                  ))}
                </div>
              </div>

              <DamageTypeRows
                matrix={dashboard.damage_matrix}
                selectedTypes={filters.issueTypes}
                onToggleType={(typeCode) =>
                  applyFilters((curr) => ({
                    ...curr,
                    issueTypes: toggleValue(curr.issueTypes, typeCode),
                  }))
                }
              />
            </section>
          </div>

          <TelemetryPanel telemetry={dashboard.pipeline_telemetry} />
          <UrgentIssuesPanel urgentIssues={dashboard.urgent_issues} />
          <TrendChart points={dashboard.daily_trend} />
          <HotspotsPanel hotspots={dashboard.hotspots} />
        </>
      ) : null}
    </section>
  );
}
