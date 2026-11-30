import { endpoints } from "../api/endpoints.ts";
import { request } from "../api/request.ts";
import { ISSUE_TYPES, SEVERITIES, STATUSES } from "../issues/constants.ts";
import type { Issue, IssueStatus, IssueTypeCode, Page, Severity } from "../issues/types.ts";

/**
 * Overview figures, built only from GET /api/v1/issues (open to every
 * signed-in user). Each count is the `total` of a one-row filtered page, so
 * the numbers are exact however many Issues exist. The analytics routes are
 * not used: they are privileged-only and not implemented on the server yet.
 */
export type OverviewData = {
  total: number;
  bySeverity: Record<Severity, number>;
  byStatus: Record<IssueStatus, number>;
  byType: Record<IssueTypeCode, number>;
  needsReview: number;
  /** Highest-severity, most recently seen Issues (the API's own ordering). */
  priority: Issue[];
};

export const PRIORITY_LIMIT = 6;

function issuesUrl(params: Record<string, string>): string {
  const url = new URL(endpoints.issues.url);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  return url.toString();
}

function fetchPage(params: Record<string, string>, signal?: AbortSignal) {
  return request<Page<Issue>>(issuesUrl(params), { signal, cache: "no-store" });
}

async function count(params: Record<string, string>, signal?: AbortSignal): Promise<number> {
  return (await fetchPage({ ...params, page_size: "1" }, signal)).total;
}

async function countEach<K extends string>(
  key: string,
  values: ReadonlyArray<K>,
  signal?: AbortSignal,
): Promise<Record<K, number>> {
  const totals = await Promise.all(values.map((value) => count({ [key]: value }, signal)));
  return Object.fromEntries(values.map((value, i) => [value, totals[i]])) as Record<K, number>;
}

export async function fetchOverview(signal?: AbortSignal): Promise<OverviewData> {
  const [first, bySeverity, byStatus, byType, needsReview] = await Promise.all([
    fetchPage({ page_size: String(PRIORITY_LIMIT) }, signal),
    countEach("severity", SEVERITIES.map((s) => s.value), signal),
    countEach("status", STATUSES.map((s) => s.value), signal),
    countEach("issue_type", ISSUE_TYPES.map((t) => t.code), signal),
    count({ review_required: "true" }, signal),
  ]);
  return {
    total: first.total,
    bySeverity,
    byStatus,
    byType,
    needsReview,
    priority: first.items,
  };
}

/** Share of `part` in `whole` as a whole-number percentage (0 when empty). */
export function percent(part: number, whole: number): number {
  return whole > 0 ? Math.round((part / whole) * 100) : 0;
}
