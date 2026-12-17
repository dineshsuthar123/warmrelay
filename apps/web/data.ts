import { openDB } from "idb";
import {
  UserManager,
  WebStorageStateStore,
  InMemoryWebStorage,
} from "oidc-client-ts";
import type { Board, Command, Result } from "../../packages/contracts";
export type Intent = {
  command: Command;
  path: string;
  body: Record<string, unknown>;
  key: string;
  actor: string;
  created: number;
};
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
  ) {
    super(message);
  }
}
export function login() {
  if (localLogin) location.assign(localLogin);
  else if (manager) void manager.signinRedirect();
  else location.reload();
}
export async function logout() {
  sessionStorage.removeItem("active");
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
    return;
  }
  if (!authority || !clientId || !domain) throw Error();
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
    stateStore: new WebStorageStateStore({ store: sessionStorage }),
    automaticSilentRenew: false,
  });
  if (location.search.includes("code=") || location.search.includes("error=")) {
    try {
      const user = await manager.signinRedirectCallback();
      access = user.access_token;
      privateView = true;
    } catch {
      throw new Failure(401, "LOGIN", "Sign in again to continue.");
    } finally {
      history.replaceState(null, "", "/");
    }
  } else if (sessionStorage.getItem("active")) privateView = true;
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
  const result = await r.json();
  if (!r.ok)
    throw new Failure(
      r.status,
      result.code,
      result.detail || "Unable to confirm this action.",
    );
  return result;
}
export const storage = openDB("warmrelay", 1, {
  upgrade(d) {
    d.createObjectStore("reports");
    d.createObjectStore("instructions");
  },
});
// Multiple tabs may have different versions of the same mission. Only the
// matching report can remove an outbox entry. A second intent cannot replace it.
export async function updateOutbox(
  op: Intent,
  remove = false,
): Promise<Intent | undefined> {
  const tx = (await storage).transaction("reports", "readwrite");
  const current: Intent | undefined = await tx.store.get(op.actor);
  if (current && current.key !== op.key) {
    await tx.done;
    return current;
  }
  if (remove) await tx.store.delete(op.actor);
  else if (!current) await tx.store.add(op, op.actor);
  await tx.done;
  return remove ? undefined : op;
}
export function actor(b: Board) {
  return b.session.organizationId + "/" + b.session.subject;
}
export async function snapshot(): Promise<Board | undefined> {
  const who = sessionStorage.getItem("active");
  return who ? (await storage).get("instructions", who) : undefined;
}
export async function board(): Promise<Board> {
  const b: Board = await request("");
  if (b.session.role === "public") sessionStorage.removeItem("active");
  else sessionStorage.setItem("active", actor(b));
  if (b.session.role === "volunteer") {
    const m = b.missions.find(
      (x) =>
        x.id === b.session.activeMissionId &&
        ["IN_TRANSIT", "DELIVERY_REPORTED"].includes(x.state),
    );
    const db = await storage;
    if (m) {
      const n = b.needs.find((x) => x.id === m.currentNeedId)!,
        l = b.lots.find((x) => x.id === m.lotId)!;
      await db.put(
        "instructions",
        {
          session: b.session,
          now: b.now,
          missions: [{ ...m, proposal: undefined }],
          needs: [n],
          lots: [l],
          locations: b.locations.filter((x) =>
            [n.receivingSiteId, l.collectionPointId].includes(x.id),
          ),
          activity: [],
          suggestions: [],
        },
        actor(b),
      );
    } else await db.delete("instructions", actor(b));
  }
  return b;
}
export async function send(op: Intent): Promise<Result> {
  // Recheck cookie-backed sessions after another tab switches accounts.
  if (location.hostname === "127.0.0.1") {
    const s = await request("session");
    if (s.organizationId + "/" + s.subject !== op.actor)
      throw new Failure(401, "LOGIN", "Sign in with the original account.");
  }
  return request(op.path, op);
}
export function savePending(op: Intent) {
  sessionStorage.setItem("pending/" + op.actor, JSON.stringify(op));
}
export const pending = (who: string): Intent | null =>
  JSON.parse(sessionStorage.getItem("pending/" + who) || "null");
export const clearPending = (who: string) =>
  sessionStorage.removeItem("pending/" + who);
