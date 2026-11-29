import { endpoints } from "../api/endpoints.ts";
import { request } from "../api/request.ts";
import type { AnalyticsDashboard, AnalyticsFilters } from "./types.ts";

function toIsoBoundary(dateString: string, endOfDay: boolean): string | null {
  if (!dateString) return null;
  const suffix = endOfDay ? "T23:59:59.999Z" : "T00:00:00.000Z";
  const parsed = new Date(`${dateString}${suffix}`);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

export async function fetchAnalyticsDashboard(
  filters: AnalyticsFilters,
  signal?: AbortSignal,
): Promise<AnalyticsDashboard> {
  const url = new URL(endpoints.analyticsDashboard.url);
  const fromIso = toIsoBoundary(filters.fromDate, false);
  const toIso = toIsoBoundary(filters.toDate, true);
  if (fromIso) url.searchParams.set("from_date", fromIso);
  if (toIso) url.searchParams.set("to_date", toIso);
  for (const issueType of filters.issueTypes) url.searchParams.append("issue_type", issueType);
  for (const severity of filters.severities) url.searchParams.append("severity", severity);
  for (const status of filters.statuses) url.searchParams.append("status", status);
  return request<AnalyticsDashboard>(url.toString(), { signal });
}
