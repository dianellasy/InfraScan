import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { AuthContext } from "../auth/AuthContext.ts";
import { imageResponse, jsonResponse, stubFetch } from "../test/fixtures.ts";
import { AnalyticsPage } from "./AnalyticsPage.tsx";
import { buildAnalyticsCsv } from "./csvExport.ts";
import type { AnalyticsDashboard } from "./types.ts";

vi.mock("react-leaflet", () => import("../test/reactLeafletMock.tsx"));

const SAMPLE_DASHBOARD: AnalyticsDashboard = {
  kpis: {
    total_issues: 14,
    open_critical_issues: 3,
    pending_review_issues: 2,
    accepted_issues: 8,
    resolved_issues: 4,
    dismissed_issues: 0,
    resolution_rate: 28.57,
    total_detections: 42,
    avg_detections_per_issue: 3.0,
    total_jobs: 5,
    completed_jobs: 4,
    failed_jobs: 1,
    surveyed_cells: 6,
  },
  status_breakdown: [
    { status: "pending_review", count: 2, percentage: 14.29 },
    { status: "accepted", count: 8, percentage: 57.14 },
    { status: "resolved", count: 4, percentage: 28.57 },
    { status: "dismissed", count: 0, percentage: 0 },
  ],
  review_reasons: [
    { reason: "type_conflict", count: 1 },
    { reason: "low_confidence", count: 1 },
  ],
  damage_matrix: [
    { classification: "pothole", severity: "critical", detection_count: 3, percentage: 21.43 },
    { classification: "pothole", severity: "moderate", detection_count: 5, percentage: 35.71 },
    { classification: "alligator_crack", severity: "minor", detection_count: 6, percentage: 42.86 },
  ],
  daily_trend: [
    { date: "2026-11-18", issues_discovered: 6, issues_resolved: 1, detections: 18 },
    { date: "2026-11-19", issues_discovered: 8, issues_resolved: 3, detections: 24 },
  ],
  hotspots: [
    {
      latitude: 33.803,
      longitude: -117.993,
      south: 33.801,
      west: -117.995,
      north: 33.805,
      east: -117.991,
      issue_count: 5,
      critical_count: 3,
      moderate_count: 2,
      minor_count: 0,
      severity_score: 13,
      dominant_type: "pothole",
    },
  ],
  pipeline_telemetry: {
    avg_confidence: 0.785,
    low_confidence_detections: 4,
    low_confidence_rate: 9.52,
    located_issues: 13,
    unlocated_issues: 1,
    avg_location_accuracy_m: 4.2,
    image_jobs: 4,
    video_jobs: 1,
    avg_job_duration_seconds: 2.4,
    model_versions: [{ model_version: "v1", job_count: 5 }],
    confidence_by_type: [
      { classification: "pothole", avg_confidence: 0.81, detection_count: 24 },
    ],
  },
  urgent_issues: [
    {
      issue_id: "issue-urgent-1",
      issue_type_code: "pothole",
      severity: "critical",
      status: "accepted",
      latitude: 33.803,
      longitude: -117.993,
      detection_count: 4,
      last_seen_at: "2026-11-19T12:00:00Z",
      evidence_thumbnail_url: "/api/v1/evidence/ev-1",
    },
  ],
};

function stubAnalyticsServer() {
  return stubFetch((url) => {
    if (url.pathname === "/api/v1/evidence/ev-1") {
      return imageResponse();
    }
    return jsonResponse(SAMPLE_DASHBOARD);
  });
}

describe("AnalyticsPage", () => {
  it("renders KPIs, telemetry, urgent issues, embedded hotspot map, and deep-links", async () => {
    stubAnalyticsServer();
    render(<AnalyticsPage />);

    expect(await screen.findByText("14")).toBeInTheDocument();
    expect(screen.getByText("42")).toBeInTheDocument();
    expect(screen.getByText("28.6%")).toBeInTheDocument();
    expect(screen.getByText("78.5%")).toBeInTheDocument();
    expect(screen.getByText("4 JPEG / 1 MP4")).toBeInTheDocument();
    expect(screen.getByText("2.4 s")).toBeInTheDocument();
    expect(screen.getByText("Detections disagree on issue type")).toBeInTheDocument();

    expect(screen.getByTestId("hotspot-circle")).toHaveAttribute("data-lat", "33.803");

    const urgentLink = screen.getByRole("link", { name: /Accepted · 4 detections/i });
    expect(urgentLink).toHaveAttribute("href", "#/issues/issue-urgent-1");

    const mapLink = screen.getByRole("link", { name: "View on map →" });
    expect(mapLink).toHaveAttribute(
      "href",
      "#/map?bounds=33.801%2C-117.995%2C33.805%2C-117.991",
    );
  });

  it("refetches with cross-filter query parameters when chips or date presets change", async () => {
    const fetchMock = stubAnalyticsServer();
    const user = userEvent.setup();
    render(<AnalyticsPage />);

    await screen.findByText("14");
    await user.click(screen.getByRole("button", { name: "7 days" }));
    await user.click(screen.getByRole("button", { name: "Critical" }));

    await waitFor(() => {
      const dashboardCalls = fetchMock.mock.calls.filter((call) =>
        String(call[0]).includes("/api/v1/analytics/dashboard"),
      );
      expect(dashboardCalls.length).toBeGreaterThanOrEqual(3);
      const lastUrl = new URL(String(dashboardCalls.at(-1)![0]));
      expect(lastUrl.searchParams.get("from_date")).not.toBeNull();
      expect(lastUrl.searchParams.getAll("severity")).toEqual(["critical"]);
    });
  });

  it("shares damage percentages across the issues in the matrix, not dismissed ones", async () => {
    stubFetch((url) =>
      url.pathname === "/api/v1/evidence/ev-1"
        ? imageResponse()
        : jsonResponse({
            ...SAMPLE_DASHBOARD,
            kpis: { ...SAMPLE_DASHBOARD.kpis, total_issues: 20, dismissed_issues: 6 },
          }),
    );
    render(<AnalyticsPage />);

    // 8 of the 14 issues in the matrix are potholes.
    expect(await screen.findByText("8 issues (57%)")).toBeInTheDocument();
  });

  it("toggles between Daily and Weekly trend chart granularity", async () => {
    stubAnalyticsServer();
    const user = userEvent.setup();
    render(<AnalyticsPage />);

    await screen.findByText("Daily issue discovery & resolution (last 14 active days)");
    await user.click(screen.getByRole("button", { name: "Weekly" }));
    expect(
      await screen.findByText("Weekly issue discovery & resolution"),
    ).toBeInTheDocument();
  });

  it("builds valid CSV export rows from dashboard data", () => {
    const csv = buildAnalyticsCsv(SAMPLE_DASHBOARD);
    expect(csv).toContain("KPIs,Total Unique Issues,14");
    expect(csv).toContain("pothole,critical,3,21.43");
    expect(csv).toContain("1,pothole,33.803,-117.993,5,3,2,0,13");
  });

  it("shows an error alert if the analytics request fails", async () => {
    stubFetch(() =>
      jsonResponse({ error: { code: "FORBIDDEN", message: "Access denied" } }, 403),
    );
    render(<AnalyticsPage />);

    expect(await screen.findByRole("alert")).toHaveTextContent("Access denied");
  });

  it("hides analytics and skips fetching for non-privileged roles", () => {
    const fetchMock = stubAnalyticsServer();
    render(
      <AuthContext.Provider
        value={{
          user: { id: "user-1", email: "citizen@example.test", role: "citizen", municipality_id: null },
          signOut: async () => {},
        }}
      >
        <AnalyticsPage />
      </AuthContext.Provider>,
    );

    expect(screen.getByRole("status")).toHaveTextContent(
      "Analytics are available to municipal administrators and developers.",
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
