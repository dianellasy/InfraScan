import { describe, expect, it } from "vitest";
import { formatDateTime } from "./format.ts";

describe("formatDateTime", () => {
  it("shows road observation times in the workspace zone, labelled", () => {
    // A sunny morning drive at Cal State Fullerton: 15:48 UTC is 7:48 AM in
    // California, not 9:18 PM as a browser set to India time would show.
    const text = formatDateTime("2026-11-20T15:48:05.8Z");
    expect(text).toMatch(/7:48/);
    expect(text).toMatch(/am/i);
    expect(text).toMatch(/PST$/);
  });

  it("labels summer dates with daylight time", () => {
    expect(formatDateTime("2026-07-04T19:00:00Z")).toMatch(/12:00 pm PDT$/i);
  });
});
