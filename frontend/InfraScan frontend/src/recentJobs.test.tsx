import { render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import App from "./App.tsx";
import {
  readRecentJobs,
  recentJobLabel,
  recordRecentJob,
  rememberOpenedJob,
  type RecentJob,
} from "./recentJobs.ts";
import { jsonResponse, stubFetch } from "./test/fixtures.ts";

const job = (jobId: string, fileName = `${jobId}.mp4`): RecentJob => ({
  jobId,
  submittedAt: "2026-11-30T09:58:25Z",
  fileName,
  kind: "video",
});

afterEach(() => window.localStorage.clear());

describe("recent jobs", () => {
  it("keeps the newest first, without duplicates, per user", () => {
    recordRecentJob("u1", job("a"));
    recordRecentJob("u1", job("b"));
    recordRecentJob("u1", job("a"));
    recordRecentJob("u2", job("c"));

    expect(readRecentJobs("u1").map((j) => j.jobId)).toEqual(["a", "b"]);
    expect(readRecentJobs("u2").map((j) => j.jobId)).toEqual(["c"]);
  });

  it("adds jobs opened from a link, in date order, without replacing submitted ones", () => {
    recordRecentJob("u1", job("a", "drive.mp4"));
    rememberOpenedJob("u1", { ...job("a"), fileName: "", kind: "unknown" });
    rememberOpenedJob("u1", {
      jobId: "older",
      submittedAt: "2026-11-29T08:00:00+00:00",
      fileName: "",
      kind: "unknown",
    });

    const jobs = readRecentJobs("u1");
    expect(jobs.map((j) => j.jobId)).toEqual(["a", "older"]);
    expect(jobs[0].fileName).toBe("drive.mp4");
    expect(recentJobLabel(jobs[1])).toBe("Inspection older");
  });

  it("remembers a job when its results page is opened", async () => {
    stubFetch((url) =>
      url.pathname === "/api/v1/jobs/job-linked"
        ? jsonResponse({ job_id: "job-linked", status: "running", submitted_at: "2026-11-30T09:58:25Z" })
        : jsonResponse({ items: [], total: 0, page: 1, page_size: 100 }),
    );

    render(<App jobId="job-linked" />);

    await waitFor(() =>
      expect(readRecentJobs("anonymous").map((j) => j.jobId)).toEqual(["job-linked"]),
    );
  });

  it("ignores corrupt storage", () => {
    window.localStorage.setItem("infrascan.recentJobs.u1", "{not json");
    expect(readRecentJobs("u1")).toEqual([]);
  });

  it("links back to earlier results from a fresh Upload page", () => {
    recordRecentJob("anonymous", job("job-old", "drive-1.mp4"));
    recordRecentJob("anonymous", job("job-new", "drive-2.mp4"));

    render(<App />);

    const recent = screen.getByRole("region", { name: "Recent inspections" });
    const links = within(recent).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "#/jobs/job-new",
      "#/jobs/job-old",
    ]);
    expect(links[0]).toHaveTextContent("drive-2.mp4");
    expect(screen.getByRole("link", { name: "Open your last inspection" })).toHaveAttribute(
      "href",
      "#/jobs/job-new",
    );
  });

  it("shows no recent list when there are none", () => {
    render(<App />);
    expect(screen.queryByRole("region", { name: "Recent inspections" })).not.toBeInTheDocument();
  });
});
