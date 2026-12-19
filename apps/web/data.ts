import type { UserManager } from "oidc-client-ts";
import type { Board, Result } from "../../packages/contracts";
import {
  activeActor,
  availableSession,
  cacheInstructions,
  decode,
  instructionVersion,
  type Intent,
} from "./persistence";
export { snapshot, type Intent } from "./persistence";

let manager: UserManager | undefined;
let localLogin = "",
  logoutUrl = "",
  access = "",
  privateView = false;
export class Failure extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly requestId?: string,
  ) {
    super(message);
  }
}

// A return location is a locator inside the app, never a redirect URL.
export function allowedHash(value: unknown) {
  return typeof value === "string" &&
    /^#\/(?:(?:mission|need|incident|location)\/[a-zA-Z0-9_-]{1,80}|board|handoffs|needs|inventory|exceptions|map|activity)$/.test(
      value,
    )
    ? value
    : "";
}
function restoreHash(value: unknown) {
  const hash = allowedHash(value);
  history.replaceState(null, "", "/" + hash);
  if (hash) window.dispatchEvent(new HashChangeEvent("hashchange"));
}
function forgetActor() {
  try {
    sessionStorage.removeItem("active");
    sessionStorage.removeItem("wr-instructions");
  } catch {
    // Inaccessible storage must not block login or logout.
  }
}
export function login() {
  const route = allowedHash(location.hash);
  if (localLogin) {
    forgetActor();
    try {
      sessionStorage.setItem("wr-route", route);
    } catch {
      /* Local session login can continue. */
    }
    location.assign(localLogin);
  } else if (manager) {
    if (!availableSession()) {
      window.alert("Allow session storage to complete sign-in.");
      return;
    }
    void manager
      .signinRedirect({ state: route })
      .catch(() =>
        window.alert(
          "Could not start sign-in. Check your connection and browser storage permissions.",
        ),
      );
  } else location.reload();
}
export async function logout() {
  forgetActor();
  try {
    sessionStorage.removeItem("wr-route");
  } catch {
    /* Still sign out when browser storage is restricted. */
  }
  access = "";
  await manager?.removeUser();
  if (localLogin) {
    const form = document.createElement("form");
    form.action = localLogin;
    form.method = "post";
    document.body.append(form);
    form.submit();
  } else location.assign(logoutUrl || "/");
}
let init: Promise<void> | undefined;
async function authenticate() {
  const res = await fetch("/auth.json", {
    cache: "no-store",
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) throw Error();
  const { authority, domain, clientId, login, session } = await res.json();
  if (login && location.hostname === "127.0.0.1") {
    localLogin = login;
    privateView = session;
    if (!session) forgetActor();
    try {
      const route = sessionStorage.getItem("wr-route");
      sessionStorage.removeItem("wr-route");
      if (session && route && !location.hash) restoreHash(route);
    } catch {
      /* The live session is independent of local storage. */
    }
    return;
  }
  if (!authority || !clientId || !domain) throw Error();
  const { UserManager, WebStorageStateStore, InMemoryWebStorage } =
    await import("oidc-client-ts");
  logoutUrl =
    domain +
    "/logout?client_id=" +
    encodeURIComponent(clientId) +
    "&logout_uri=" +
    encodeURIComponent(location.origin + "/");
  manager = new UserManager({
    authority,
    client_id: clientId,
    redirect_uri: location.origin + "/",
    response_type: "code",
    scope: "openid warmrelay/access",
    loadUserInfo: false,
    userStore: new WebStorageStateStore({ store: new InMemoryWebStorage() }),
    stateStore: new WebStorageStateStore({
      store: availableSession() ?? new InMemoryWebStorage(),
    }),
    automaticSilentRenew: false,
  });
  if (location.search.includes("code=") || location.search.includes("error=")) {
    // The callback may belong to another account. Never fall back to
    // instructions from the previous account if its board cannot be fetched.
    forgetActor();
    let route: unknown;
    try {
      const user = await manager.signinRedirectCallback();
      access = user.access_token;
      privateView = true;
      route = user.state;
    } catch {
      throw new Failure(401, "LOGIN", "Sign in again to continue.");
    } finally {
      restoreHash(route);
    }
  } else if (activeActor()) privateView = true;
}
async function request(path: string, op?: Intent) {
  await (init ??= authenticate().catch((e) => {
    init = undefined;
    throw e;
  }));
  if (privateView && !localLogin && !access)
    throw new Failure(401, "LOGIN", "Sign in again to continue.");
  const headers: Record<string, string> = {};
  if (access) headers.Authorization = "Bearer " + access;
  if (op) {
    headers["Content-Type"] = "application/json";
    headers["Idempotency-Key"] = op.key;
    if (localLogin) headers["X-Expected-Actor"] = op.actor;
  }
  const r = await fetch(
    "/api/v1/" + (path || (privateView ? "board" : "public/demo")),
    {
      method: op ? (op.command === "amend" ? "PATCH" : "POST") : "GET",
      cache: "no-store",
      headers,
      body: op && JSON.stringify(op.body),
      signal: AbortSignal.timeout(10000),
    },
  );
  if (!r.ok) {
    // A proxy or an expired login can yield plain text or an empty 401.
    // Keep the status even when the service problem envelope is missing.
    const problem = await r.json().catch(() => undefined);
    throw new Failure(
      r.status,
      typeof problem?.code === "string" &&
        /^[A-Z0-9_]{1,100}$/.test(problem.code)
        ? problem.code
        : "UNAVAILABLE",
      typeof problem?.detail === "string"
        ? problem.detail
        : "Unable to confirm this action.",
      typeof problem?.requestId === "string" &&
        /^[a-zA-Z0-9_-]{1,100}$/.test(problem.requestId)
        ? problem.requestId
        : undefined,
    );
  }
  const result = await r.json();
  if (
    op &&
    (!result ||
      result.command !== op.command ||
      typeof result.id !== "string" ||
      typeof result.outcome !== "string")
  )
    throw Error("Missing server acknowledgement.");
  return result;
}
export function actor(b: Board) {
  return b.session.organizationId + "/" + b.session.subject;
}

// Cache work is optional. Read callers never have to wait on IndexedDB to
// display a healthy authenticated response, even if upgrades are blocked.
const cacheWrites = new Map<string, Promise<boolean>>();
export const cacheReady = (who: string) =>
  cacheWrites.get(who) ?? Promise.resolve(true);
export async function board(): Promise<Board> {
  const b: Board = await request("").catch((error) => {
    // A denial supersedes the tab's permission to reopen offline instructions.
    // Pending commands and report records remain keyed to their original actor.
    if (error instanceof Failure && [401, 403].includes(error.status))
      forgetActor();
    throw error;
  });
  const who = actor(b);
  if (b.session.role === "public" || activeActor() !== who) forgetActor();
  try {
    if (b.session.role !== "public") {
      // If the optional snapshot write fails after a reroute or receipt,
      // an older destination must not reappear on the next offline reload.
      sessionStorage.setItem("wr-instructions", instructionVersion(b));
      sessionStorage.setItem("active", who);
    }
  } catch {
    forgetActor();
    /* useSync checks the session slot before enabling commands. */
  }
  if (b.session.role === "volunteer") {
    cacheWrites.set(
      who,
      cacheInstructions(who, b).then(
        () => activeActor() === who,
        () => false,
      ),
    );
  }
  return b;
}
export async function send(op: Intent): Promise<Result> {
  if (decode(op, op.actor, op.command === "delivery-reports").state !== "ready")
    throw new Failure(400, "INVALID_INPUT", "Check your saved action.");
  // Recheck the server session on every attempt. The local command adapter
  // also checks the expected actor in case a cookie changes mid-request.
  const s = await request("session");
  if (s.organizationId + "/" + s.subject !== op.actor)
    throw new Failure(401, "LOGIN", "Sign in with the original account.");
  return request(op.path, op);
}
