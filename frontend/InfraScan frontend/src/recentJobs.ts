/**
 * The signed-in user's recent submissions, remembered in this browser so the
 * Upload page can link back to their results.
 *
 * Browser-only on purpose: GET /api/v1/jobs is not implemented on the server
 * yet. When it is, this list should come from the API instead. Keyed by user
 * so one person never sees another's jobs on a shared machine.
 */
export type RecentJob = {
  jobId: string;
  submittedAt: string;
  /** "" when the job was opened from a link rather than submitted here. */
  fileName: string;
  kind: "image" | "video" | "unknown";
};

/** What to call a job in the list: its file name, or a short ID. */
export function recentJobLabel(job: RecentJob): string {
  return job.fileName || `Inspection ${job.jobId.slice(0, 8)}`;
}

const MAX_RECENT = 6;

function storageKey(userId: string): string {
  return `infrascan.recentJobs.${userId}`;
}

function isRecentJob(value: unknown): value is RecentJob {
  if (typeof value !== "object" || value === null) return false;
  const job = value as Record<string, unknown>;
  return (
    typeof job.jobId === "string" &&
    typeof job.submittedAt === "string" &&
    typeof job.fileName === "string" &&
    (job.kind === "image" || job.kind === "video" || job.kind === "unknown")
  );
}

export function readRecentJobs(userId: string): RecentJob[] {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(storageKey(userId)) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter(isRecentJob).slice(0, MAX_RECENT) : [];
  } catch {
    return [];
  }
}

/**
 * Add a job opened from its link, unless it is already listed (a submitted
 * entry knows the file name, so it is never replaced). Kept newest first.
 */
export function rememberOpenedJob(userId: string, job: RecentJob): void {
  const current = readRecentJobs(userId);
  if (current.some((j) => j.jobId === job.jobId)) return;
  const next = [...current, job]
    .sort((a, b) => Date.parse(b.submittedAt) - Date.parse(a.submittedAt))
    .slice(0, MAX_RECENT);
  try {
    window.localStorage.setItem(storageKey(userId), JSON.stringify(next));
  } catch {
    // Storage unavailable: nothing to remember.
  }
}

/** Newest first; resubmitting a job ID moves it to the top instead of duplicating it. */
export function recordRecentJob(userId: string, job: RecentJob): void {
  const next = [job, ...readRecentJobs(userId).filter((j) => j.jobId !== job.jobId)].slice(
    0,
    MAX_RECENT,
  );
  try {
    window.localStorage.setItem(storageKey(userId), JSON.stringify(next));
  } catch {
    // Private browsing or full storage: the job link in the address bar still works.
  }
}
