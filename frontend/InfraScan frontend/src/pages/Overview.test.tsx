import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { issue, jsonResponse, requestedUrls, stubFetch } from "../test/fixtures.ts";
import Overview from "./Overview.tsx";

const COUNTS: Record<string, number> = {
  "severity=critical": 3,
  "severity=moderate": 5,
  "severity=minor": 12,
  "status=resolved": 4,
  "review_required=true": 7,
  "issue_type=pothole": 9,
};

function page(total: number, items = [] as ReturnType<typeof issue>[]) {
  return jsonResponse({ items, total, page: 1, page_size: items.length || 1 });
}

describe("Overview", () => {
  it("shows exact counts from the issues endpoint and the highest-priority issues", async () => {
    const top = issue({ issue_id: "top-1", severity: "critical", detection_count: 6 });
    const fetchMock = stubFetch((url) => {
      const filter = [...url.searchParams].find(([key]) => key !== "page_size");
      if (!filter) return page(20, [top]);
      return page(COUNTS[`${filter[0]}=${filter[1]}`] ?? 0);
    });

    render(<Overview />);

    expect(await screen.findByText("Road issues")).toBeInTheDocument();
    const value = (label: string) =>
      screen
        .getByText(label, { selector: ".kpi-label" })
        .parentElement!.querySelector(".kpi-value")!.textContent;
    expect(value("Road issues")).toBe("20");
    expect(value("Critical")).toBe("3");
    expect(value("Awaiting review")).toBe("7");
    expect(value("Resolved")).toBe("4");

    const priority = screen.getByRole("region", { name: "Highest-priority issues" });
    const link = within(priority).getByRole("link", { name: /Pothole/ });
    expect(link).toHaveAttribute("href", "#/issues/top-1");
    expect(link).toHaveTextContent("6 detections");

    // Only the issues list is used: the analytics routes are privileged and unimplemented.
    for (const url of requestedUrls(fetchMock)) {
      expect(url.pathname).toBe("/api/v1/issues");
    }
  });

  it("offers a retry when the API cannot be reached", async () => {
    let fail = true;
    stubFetch(() => (fail ? jsonResponse({ detail: "down" }, 503) : page(0)));

    render(<Overview />);

    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn’t load the overview");
    fail = false;
    await userEvent.setup().click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText(/No issues yet/)).toBeInTheDocument();
  });
});
