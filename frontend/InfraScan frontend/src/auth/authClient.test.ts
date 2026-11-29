import { beforeEach, describe, expect, it, vi } from "vitest";
import { jsonResponse, stubFetch } from "../test/fixtures.ts";
import type * as AuthClient from "./authClient.ts";

// setup.ts replaces authClient with the in-memory mock; these tests need the real one.
const { auth } = await vi.importActual<typeof AuthClient>("./authClient.ts");

const STORAGE_KEY = "infrascan.auth.session";
const user = { id: "user-1", email: "ada@example.test", role: "developer", municipality_id: null };

function sessionPayload(access: string, refresh: string, expiresIn = 900) {
  return { access_token: access, refresh_token: refresh, token_type: "bearer", expires_in: expiresIn, user };
}

function stored() {
  return JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "null");
}

function storeSession(expiresInSeconds: number, refresh = "refresh-1") {
  window.localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      access_token: "access-1",
      refresh_token: refresh,
      expires_at: Math.floor(Date.now() / 1000) + expiresInSeconds,
      user,
    }),
  );
}

describe("auth client", () => {
  beforeEach(() => window.localStorage.clear());

  it("signs in, stores the session and tells listeners", async () => {
    const fetchMock = stubFetch(() => jsonResponse(sessionPayload("access-1", "refresh-1")));
    const events: string[] = [];
    const { data: sub } = auth.onAuthStateChange((event) => events.push(event));

    const { data, error } = await auth.signInWithPassword({ email: "ada@example.test", password: "pw" });

    expect(error).toBeNull();
    expect(data.session?.user.role).toBe("developer");
    expect(stored().refresh_token).toBe("refresh-1");
    expect(events).toEqual(["SIGNED_IN"]);
    const [url, init] = fetchMock.mock.calls[0];
    expect(new URL(String(url)).pathname).toBe("/api/v1/auth/login");
    expect(JSON.parse(String(init!.body))).toEqual({ email: "ada@example.test", password: "pw" });
    sub.subscription.unsubscribe();
  });

  it("returns the API error for a failed sign-in or sign-up", async () => {
    stubFetch(() =>
      jsonResponse({ error: { code: "EMAIL_TAKEN", message: "An account already uses this email." } }, 409),
    );
    const { data, error } = await auth.signUp({ email: "ada@example.test", password: "long enough" });
    expect(data.session).toBeNull();
    expect(error).toMatchObject({ code: "EMAIL_TAKEN", status: 409 });
    expect(stored()).toBeNull();
  });

  it("returns a fresh stored session without calling the API", async () => {
    storeSession(600);
    const fetchMock = stubFetch(() => {
      throw new Error("no request expected");
    });
    expect((await auth.getSession()).data.session?.access_token).toBe("access-1");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refreshes once, even for concurrent callers, when the token is about to expire", async () => {
    storeSession(30);
    const fetchMock = stubFetch(() => jsonResponse(sessionPayload("access-2", "refresh-2")));

    const [a, b] = await Promise.all([auth.getSession(), auth.getSession()]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]!.body))).toEqual({ refresh_token: "refresh-1" });
    expect(a.data.session?.access_token).toBe("access-2");
    expect(b.data.session?.access_token).toBe("access-2");
    expect(stored().refresh_token).toBe("refresh-2");
  });

  it("signs out when the refresh token is rejected", async () => {
    storeSession(-10);
    stubFetch(() => jsonResponse({ error: { code: "INVALID_REFRESH_TOKEN" } }, 401));
    expect((await auth.getSession()).data.session).toBeNull();
    expect(stored()).toBeNull();
  });

  it("keeps the session when the server is unreachable", async () => {
    storeSession(-10);
    stubFetch(() => Promise.reject(new TypeError("Failed to fetch")));
    expect((await auth.getSession()).data.session?.refresh_token).toBe("refresh-1");
  });

  it("revokes the session on the server, or only locally when asked", async () => {
    storeSession(600);
    const fetchMock = stubFetch(() => new Response(null, { status: 204 }));
    expect(await auth.signOut()).toEqual({ error: null });
    expect(new URL(String(fetchMock.mock.calls[0][0])).pathname).toBe("/api/v1/auth/logout");
    expect(stored()).toBeNull();

    storeSession(600);
    fetchMock.mockClear();
    await auth.signOut({ scope: "local" });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(stored()).toBeNull();
  });
});
