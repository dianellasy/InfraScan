import { vi } from "vitest";
import type { AuthChangeEvent, Session } from "../auth/authClient.ts";

/**
 * In-memory stand-in for `src/auth/authClient.ts` (mocked in `setup.ts`), so no
 * test calls the auth API. `setStoredSession` simulates a session restored from storage.
 */
type Listener = (event: AuthChangeEvent, session: Session | null) => void;

let storedSession: Session | null = null;
const listeners = new Set<Listener>();

export const VALID_PASSWORD = "correct-horse-battery";

export function fakeSession({
  id = "user-a",
  email = "citizen.a@example.test",
  accessToken = `access-token-${id}`,
  role,
}: { id?: string; email?: string; accessToken?: string; role?: string } = {}): Session {
  return {
    access_token: accessToken,
    refresh_token: `refresh-${id}`,
    expires_at: Math.floor(Date.now() / 1000) + 900,
    user: { id, email, role: role ?? "citizen", municipality_id: null },
  };
}

function emit(event: AuthChangeEvent, session: Session | null) {
  storedSession = session;
  for (const listener of listeners) listener(event, session);
}

const invalidCredentials = {
  data: { session: null },
  error: { message: "The email address or password is incorrect.", code: "INVALID_CREDENTIALS", status: 401 },
};

const defaults = {
  getSession: async () => ({ data: { session: storedSession }, error: null }),
  onAuthStateChange: (listener: Listener) => {
    listeners.add(listener);
    return { data: { subscription: { unsubscribe: () => listeners.delete(listener) } } };
  },
  signInWithPassword: async ({ email, password }: { email: string; password: string }) => {
    if (password !== VALID_PASSWORD) return invalidCredentials;
    const session = fakeSession({ email });
    emit("SIGNED_IN", session);
    return { data: { session }, error: null };
  },
  signUp: async ({ email }: { email: string; password: string }) => {
    const session = fakeSession({ id: "new-user", email });
    emit("SIGNED_IN", session);
    return { data: { session }, error: null };
  },
  signOut: async (options?: { scope?: "local" | "global" }) => {
    void options;
    emit("SIGNED_OUT", null);
    return { error: null };
  },
};

export const fakeAuth = {
  getSession: vi.fn(defaults.getSession),
  onAuthStateChange: vi.fn(defaults.onAuthStateChange),
  signInWithPassword: vi.fn(defaults.signInWithPassword),
  signUp: vi.fn(defaults.signUp),
  signOut: vi.fn(defaults.signOut),
};

export const auth = fakeAuth;
export const authConfigError: string | null = null;

export function setStoredSession(session: Session | null) {
  storedSession = session;
}

/** Simulates the client replacing the session, e.g. after a token refresh. */
export function emitAuthChange(event: AuthChangeEvent, session: Session | null) {
  emit(event, session);
}

export function resetFakeAuth() {
  storedSession = null;
  listeners.clear();
  for (const [name, implementation] of Object.entries(defaults)) {
    const mock = fakeAuth[name as keyof typeof fakeAuth] as ReturnType<typeof vi.fn>;
    mock.mockReset();
    mock.mockImplementation(implementation);
  }
}
