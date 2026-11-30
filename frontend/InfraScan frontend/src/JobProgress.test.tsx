import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { JobProgress } from "./JobProgress.tsx";
import { jobSteps } from "./jobSteps.ts";

describe("jobSteps", () => {
  it("follows the real job signals from upload to results", () => {
    const at = (uploadStage: "uploading" | "starting" | null, status: string | null, resultsLoading = false) =>
      jobSteps({ uploadStage, status, resultsLoading });

    expect(at(null, null)).toEqual(["waiting", "waiting", "waiting", "waiting"]);
    expect(at("uploading", null)).toEqual(["active", "waiting", "waiting", "waiting"]);
    expect(at(null, "pending")).toEqual(["done", "active", "waiting", "waiting"]);
    expect(at(null, "running")).toEqual(["done", "done", "active", "waiting"]);
    expect(at(null, "completed", true)).toEqual(["done", "done", "done", "active"]);
    expect(at(null, "completed")).toEqual(["done", "done", "done", "done"]);
    expect(at(null, "failed")).toEqual(["done", "done", "failed", "waiting"]);
  });
});

describe("JobProgress", () => {
  it("shows elapsed time and the video hint while analyzing", () => {
    const startedAt = new Date(Date.now() - 75_000).toISOString();
    render(
      <JobProgress uploadStage={null} status="running" resultsLoading={false} kind="video" startedAt={startedAt} />,
    );

    const steps = within(screen.getByRole("list", { name: "Analysis progress" })).getAllByRole("listitem");
    expect(steps[2]).toHaveClass("active");
    expect(steps[2]).toHaveTextContent(/1m 1[5-6]s elapsed · videos usually take about 2 minutes/);
  });

  it("reports how long a finished analysis took", () => {
    render(
      <JobProgress
        uploadStage={null}
        status="completed"
        resultsLoading={false}
        startedAt="2026-11-30T09:58:30Z"
        completedAt="2026-11-30T10:00:12Z"
      />,
    );
    expect(screen.getByText("Finished in 1m 42s")).toBeInTheDocument();
    expect(screen.getByText("Ready below")).toBeInTheDocument();
  });

  it("shows the server error on a failed job", () => {
    render(<JobProgress uploadStage={null} status="failed" resultsLoading={false} error="GPS track missing" />);
    expect(screen.getByText("GPS track missing")).toBeInTheDocument();
  });
});
