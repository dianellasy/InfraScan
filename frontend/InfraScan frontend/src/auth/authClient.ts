import { apiBaseUrl } from "../api/endpoints.ts";

/**
 * Sign-in against the InfraScan API (/api/v1/auth/*). It keeps the calling
 * shape of the Supabase client it replaced (getSession, onAuthStateChange,
 * signInWithPassword, signOut), plus signUp.
 *
 * The session is stored in localStorage. Access tokens live 15 minutes; the
 * refresh token is single use and is exchanged for a new pair shortly before
 * the access token expires.
 */

export type AuthUser = {
  id: string;
  email: string;
  role: string;
  municipality_id?: string | null;
};

export type Session = {
  access_token: string;
  refresh_token: string;
  /** Unix seconds when the access token expires. */
  expires_at: number;
  user: AuthUser;
};

export type AuthChangeEvent = "SIGNED_IN" | "SIGNED_OUT" | "TOKEN_REFRESHED";
export type AuthError = { message: string; code?: string; status?: number };
type Listener = (event: AuthChangeEvent, session: Session | null) => void;
type SessionResult = { data: { session: Session | null }; error: AuthError | null };

const STORAGE_KEY = "infrascan.auth.session";
// Refresh this long before expiry so a request never starts with a dying token.
const REFRESH_MARGIN_SECONDS = 60;

const listeners = new Set<Listener>();
let inFlightRefresh: Promise<Session | null> | null = null;

function readStored(): Session | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Session;
    return parsed?.access_token && parsed?.refresh_token && parsed?.user?.id ? parsed : null;
  } catch {
    return null;
  }
}

function store(session: Session | null) {
  try {
    if (session) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Private browsing or blocked storage: the session lasts for this page only.
  }
}

function emit(event: AuthChangeEvent, session: Session | null) {
  store(session);
  for (const listener of listeners) listener(event, session);
}

type SessionPayload = {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  user: AuthUser;
};

function toSession(payload: SessionPayload): Session {
  return {
    access_token: payload.access_token,
    refresh_token: payload.refresh_token,
    expires_at: Math.floor(Date.now() / 1000) + payload.expires_in,
    user: payload.user,
  };
}

async function post(path: string, body: unknown): Promise<Response> {
  return fetch(new URL(`/api/v1/auth/${path}`, apiBaseUrl).toString(), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function errorFrom(response: Response): Promise<AuthError> {
  try {
    const body = (await response.json()) as { error?: { code?: string; message?: string } };
    return {
      message: body.error?.message ?? `Request failed (${response.status}).`,
      code: body.error?.code,
      status: response.status,
    };
  } catch {
    return { message: `Request failed (${response.status}).`, status: response.status };
  }
}

async function credentialsRequest(
  path: "login" | "register",
  email: string,
  password: string,
): Promise<SessionResult> {
  const response = await post(path, { email, password });
  if (!response.ok) return { data: { session: null }, error: await errorFrom(response) };
  const session = toSession((await response.json()) as SessionPayload);
  emit("SIGNED_IN", session);
  return { data: { session }, error: null };
}

async function refresh(current: Session): Promise<Session | null> {
  try {
    const response = await post("refresh", { refresh_token: current.refresh_token });
    if (response.status === 401) {
      // The refresh token was revoked or expired: this session is over.
      emit("SIGNED_OUT", null);
      return null;
    }
    if (!response.ok) return current; // server trouble: keep the session, try again later
    const session = toSession((await response.json()) as SessionPayload);
    emit("TOKEN_REFRESHED", session);
    return session;
  } catch {
    return current; // offline: keep the session
  }
}

export const auth = {
  /** The stored session, refreshed first when its access token is about to expire. */
  async getSession(): Promise<SessionResult> {
    const current = readStored();
    if (!current) return { data: { session: null }, error: null };
    if (current.expires_at - Date.now() / 1000 > REFRESH_MARGIN_SECONDS) {
      return { data: { session: current }, error: null };
    }
    // One refresh at a time: the refresh token is single use.
    inFlightRefresh ??= refresh(current).finally(() => {
      inFlightRefresh = null;
    });
    return { data: { session: await inFlightRefresh }, error: null };
  },

  onAuthStateChange(listener: Listener) {
    listeners.add(listener);
    return { data: { subscription: { unsubscribe: () => listeners.delete(listener) } } };
  },

  signInWithPassword({ email, password }: { email: string; password: string }) {
    return credentialsRequest("login", email, password);
  },

  signUp({ email, password }: { email: string; password: string }) {
    return credentialsRequest("register", email, password);
  },

  /** Ends the session on the server too, unless `scope` is "local". */
  async signOut(options: { scope?: "local" | "global" } = {}): Promise<{ error: AuthError | null }> {
    const current = readStored();
    emit("SIGNED_OUT", null);
    if (!current || options.scope === "local") return { error: null };
    try {
      const response = await post("logout", { refresh_token: current.refresh_token });
      return { error: response.ok ? null : await errorFrom(response) };
    } catch {
      return { error: { message: "Could not reach the server to end the session." } };
    }
  },
};

/** Sign-in needs only the API address, which always has a default. */
export const authConfigError: string | null = null;
