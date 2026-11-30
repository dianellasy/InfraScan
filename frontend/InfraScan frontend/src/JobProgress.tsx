import { useEffect, useState } from "react";
import { Icon, type IconName } from "./components/Icon.tsx";
import { jobSteps, type JobPhaseInput } from "./jobSteps.ts";

/**
 * Live step tracker for an analysis job. Every step is driven by a signal the
 * app really has: the browser's upload stage, then the job status the server
 * reports (pending -> running -> completed / failed), then the results load.
 * The server reports no percentage, so nothing here invents one.
 */

function formatDuration(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(seconds / 60);
  return minutes > 0 ? `${minutes}m ${String(seconds % 60).padStart(2, "0")}s` : `${seconds}s`;
}

/** Seconds since `start` (or until `end`), refreshed every second while `live`. */
function useElapsed(start: string | undefined, end: string | undefined, live: boolean): number | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!live) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [live]);
  if (!start) return null;
  const startMs = Date.parse(start);
  const endMs = end ? Date.parse(end) : now;
  return Number.isFinite(startMs) && Number.isFinite(endMs) ? (endMs - startMs) / 1000 : null;
}

type JobProgressProps = JobPhaseInput & {
  kind?: "image" | "video" | "unknown";
  startedAt?: string | null;
  completedAt?: string | null;
  error?: string | null;
};

export function JobProgress({
  uploadStage,
  status,
  resultsLoading,
  kind,
  startedAt,
  completedAt,
  error,
}: JobProgressProps) {
  const steps = jobSteps({ uploadStage, status, resultsLoading });
  const analyzing = steps[2] === "active";
  const elapsed = useElapsed(startedAt ?? undefined, completedAt ?? undefined, analyzing);

  const analysisDetail = (() => {
    if (steps[2] === "failed") return error || "The analysis stopped with an error.";
    if (steps[2] === "done" && elapsed !== null) return `Finished in ${formatDuration(elapsed)}`;
    if (analyzing) {
      const timer = elapsed !== null ? `${formatDuration(elapsed)} elapsed` : "In progress";
      return kind === "video" ? `${timer} · videos usually take about 2 minutes` : timer;
    }
    return "Finds potholes and cracks, places them on the map, groups repeats";
  })();

  const STEPS: ReadonlyArray<{ icon: IconName; title: string; detail: string }> = [
    {
      icon: "upload",
      title: "Upload",
      detail:
        steps[0] === "active"
          ? uploadStage === "starting"
            ? "File received, starting the job…"
            : "Sending the file to secure storage…"
          : steps[0] === "done"
            ? "File received"
            : "Choose a file and submit",
    },
    {
      icon: "clock",
      title: "Queued",
      detail: steps[1] === "active" ? "Waiting for a free analysis worker…" : "Waits for a free worker",
    },
    { icon: "scan", title: "Analyzing", detail: analysisDetail },
    {
      icon: "check",
      title: "Results",
      detail:
        steps[3] === "active"
          ? "Loading detections and issues…"
          : steps[3] === "done"
            ? "Ready below"
            : "Detections and linked issues",
    },
  ];

  return (
    <ol className="job-steps" aria-label="Analysis progress">
      {STEPS.map((step, i) => (
        <li key={step.title} className={`job-step ${steps[i]}`}>
          <span className="job-step-marker" aria-hidden="true">
            <Icon
              name={steps[i] === "done" ? "check" : steps[i] === "failed" ? "alert" : step.icon}
              size={16}
            />
          </span>
          <span className="job-step-text">
            <strong>
              {step.title}
              <span className="visually-hidden">
                {" "}
                ({steps[i] === "active" ? "in progress" : steps[i]})
              </span>
            </strong>
            <span>{step.detail}</span>
          </span>
          {steps[i] === "active" && <span className="job-step-pulse" aria-hidden="true" />}
        </li>
      ))}
    </ol>
  );
}
