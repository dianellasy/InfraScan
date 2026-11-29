import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";
import { resetFakeAuth } from "./authMock.ts";

// Every test uses the in-memory auth client; none may call the real auth API.
vi.mock("../auth/authClient.ts", () => import("./authMock.ts"));

beforeEach(() => {
  // jsdom implements neither; evidence images are shown from object URLs.
  let next = 0;
  URL.createObjectURL = vi.fn(() => `blob:infrascan-test/${++next}`);
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  cleanup();
  window.location.hash = "";
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  resetFakeAuth();
});
