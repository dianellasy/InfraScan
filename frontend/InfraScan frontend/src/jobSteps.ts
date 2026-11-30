/**
 * Which step of an analysis job is done, active or waiting, from the signals
 * the app really has: the browser upload stage, then the server job status
 * (pending -> running -> completed / failed), then the results load.
 */
export type StepState = "waiting" | "active" | "done" | "failed";

export type JobPhaseInput = {
  /** Browser-side stage while the file is being sent, or null. */
  uploadStage: "uploading" | "starting" | null;
  /** Server status, lower case, or null before the job exists. */
  status: string | null;
  /** True after completion while detections and issues are still loading. */
  resultsLoading: boolean;
};

const DONE = new Set(["completed", "complete", "succeeded", "success", "done"]);
const FAILED = new Set(["failed", "error", "cancelled"]);

/** The state of each of the four steps, in order: upload, queue, analysis, results. */
export function jobSteps({ uploadStage, status, resultsLoading }: JobPhaseInput): StepState[] {
  if (status === null) {
    return uploadStage ? ["active", "waiting", "waiting", "waiting"] : ["waiting", "waiting", "waiting", "waiting"];
  }
  if (DONE.has(status)) return ["done", "done", "done", resultsLoading ? "active" : "done"];
  if (FAILED.has(status)) return ["done", "done", "failed", "waiting"];
  if (status === "running" || status === "processing") return ["done", "done", "active", "waiting"];
  return ["done", "active", "waiting", "waiting"]; // pending, queued, or anything unknown
}
