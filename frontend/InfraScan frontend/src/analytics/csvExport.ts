import type { AnalyticsDashboard } from "./types.ts";

type CsvValue = string | number | null | undefined;

function csvCell(value: CsvValue): string {
  const str = value == null ? "" : String(value);
  return /[",\n\r]/.test(str) ? `"${str.replaceAll('"', '""')}"` : str;
}

function formatRow(cells: CsvValue[]): string {
  return cells.map(csvCell).join(",");
}

export function buildAnalyticsCsv(dashboard: AnalyticsDashboard): string {
  const lines: string[] = [];

  lines.push("SECTION,METRIC,VALUE");
  lines.push(formatRow(["KPIs", "Total Unique Issues", dashboard.kpis.total_issues]));
  lines.push(formatRow(["KPIs", "Open Critical Issues", dashboard.kpis.open_critical_issues]));
  lines.push(formatRow(["KPIs", "Pending Review Issues", dashboard.kpis.pending_review_issues]));
  lines.push(formatRow(["KPIs", "Resolution Rate (%)", dashboard.kpis.resolution_rate]));
  lines.push(formatRow(["KPIs", "Total Raw Detections", dashboard.kpis.total_detections]));
  lines.push(formatRow(["KPIs", "Surveyed Cells", dashboard.kpis.surveyed_cells]));
  lines.push(
    formatRow([
      "Telemetry",
      "Average Confidence (%)",
      dashboard.pipeline_telemetry.avg_confidence != null
        ? (dashboard.pipeline_telemetry.avg_confidence * 100).toFixed(1)
        : "N/A",
    ]),
  );
  lines.push(
    formatRow([
      "Telemetry",
      "Avg Location Accuracy (m)",
      dashboard.pipeline_telemetry.avg_location_accuracy_m ?? "N/A",
    ]),
  );

  lines.push("");
  lines.push("DAMAGE_TYPE,SEVERITY,ISSUE_COUNT,PERCENTAGE");
  for (const entry of dashboard.damage_matrix) {
    lines.push(
      formatRow([entry.classification, entry.severity, entry.detection_count, entry.percentage]),
    );
  }

  lines.push("");
  lines.push(
    "HOTSPOT_RANK,DOMINANT_TYPE,LATITUDE,LONGITUDE,ISSUE_COUNT,CRITICAL,MODERATE,MINOR,PRIORITY_SCORE",
  );
  dashboard.hotspots.forEach((spot, index) => {
    lines.push(
      formatRow([
        index + 1,
        spot.dominant_type,
        spot.latitude,
        spot.longitude,
        spot.issue_count,
        spot.critical_count,
        spot.moderate_count,
        spot.minor_count,
        spot.severity_score,
      ]),
    );
  });

  lines.push("");
  lines.push("DATE,ISSUES_DISCOVERED,ISSUES_RESOLVED,RAW_DETECTIONS");
  for (const point of dashboard.daily_trend) {
    lines.push(
      formatRow([
        point.date,
        point.issues_discovered,
        point.issues_resolved,
        point.detections,
      ]),
    );
  }

  return lines.join("\n");
}

export function downloadAnalyticsCsv(dashboard: AnalyticsDashboard): void {
  const csv = buildAnalyticsCsv(dashboard);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `infrascan-analytics-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
