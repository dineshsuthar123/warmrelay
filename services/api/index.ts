import { randomUUID, createHash } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { commands, type Command } from "../../packages/contracts/index";
import {
  Problem,
  requireThat as ensure,
  asISO,
} from "../../packages/domain/index";
import {
  Transaction,
  ReadConflict,
  org,
  type Operation,
  type Options,
} from "./store";
import { apply, siteAccess, type Intent, type Operator } from "./commands";
import { project, ProjectionChanged } from "./read";

type Request = {
  method: string;
  path: string;
  subject?: string;
  key?: string;
  body?: unknown;
  requestId?: string;
  query?: Record<string, string | undefined>;
};
type Response = { status: number; body: any };
type Stats = { replay: boolean; retries: number; command: string };
const opKey = /^[a-zA-Z0-9_.:-]{1,128}$/;
const missing = () => new Problem(404, "NOT_FOUND", "Record not found.");
const sign = (payload: unknown) =>
  createHash("sha256").update(JSON.stringify(payload)).digest("hex");
const missionCommands = [
  "cancel",
  "review-need",
  "pickup",
  "delivery-reports",
  "receipts",
  "returns",
  "reroute-proposals",
  "reroute-acceptances",
  "incidents",
];

function parse(method: string, route: string, body: unknown): Intent {
  const [kind, id, action, ...rest] = route.split("/");
  const validId = /^[\w-]{1,80}$/.test(id ?? "");
  let name: Command | undefined;
  if (rest.length) throw missing();
  if (method === "POST") {
    if (
      id === undefined &&
      (kind === "lots" || kind === "locations" || kind === "needs")
    )
      name = kind;
    if (kind === "missions") {
      if (id === undefined) name = "reserve";
      if (validId && missionCommands.includes(action)) name = action as Command;
    }
    if (kind === "lots" && validId && action === "adjustments")
      name = "adjustments";
    if (kind === "incidents" && validId && action === "dispositions")
      name = "dispositions";
  } else if (
    method === "PATCH" &&
    kind === "needs" &&
    validId &&
    action === undefined
  )
    name = "amend";
  if (!name) throw missing();
  const result = commands[name].safeParse(body);
  ensure(
    result.success,
    "INVALID_INPUT",
    "Check the fields, quantities and time windows before submitting.",
    422,
  );
  return { name, target: id ?? "", input: result.data } as Intent;
}
function member(tx: Transaction, subject: string) {
  const user = tx.get("MEMBER", subject);
  ensure(
    user?.active === true &&
      user.organizationId === org() &&
      user.subject === subject &&
      Array.isArray(user.siteIds) &&
      (user.role !== "coordinator" || user.siteIds.length === 0) &&
      ["coordinator", "volunteer", "receiving"].includes(user.role),
    "FORBIDDEN",
    "An active membership is required.",
    403,
  );
  return user;
}
function configured(tx: Transaction) {
  const c = tx.get("CONFIG", "winter");
  ensure(c?.status === "ACTIVE", "NOT_FOUND", "Drive unavailable.", 404);
  return c;
}
function replay(op: Operation, actor: Operator, hash?: string) {
  ensure(
    op.role === actor.role && (!op.siteId || siteAccess(actor, op.siteId)),
    "FORBIDDEN",
    "You no longer have access to this action.",
    403,
  );
  ensure(
    !hash || op.hash === hash,
    "IDEMPOTENCY_KEY_REUSED",
    "This operation key was used for a different action.",
  );
  return op.result;
}
async function read(route: string, req: Request, t: number, stats: Stats) {
  const tx = new Transaction();
  const publicDemo = route === "public/demo";
  const subject = req.subject!;
  const match = /^operations\/([\w-]+)\/([\w.:-]{1,128})$/.exec(route);
  const keys = ["CONFIG#winter"];
  if (!publicDemo) keys.push("MEMBER#" + subject);
  const oid = match ? subject + "#" + match[1] + "#" + match[2] : undefined;
  if (oid) keys.push("IDEMPOTENCY#" + oid);
  await tx.load(...keys);
  const config = configured(tx);
  if (publicDemo)
    ensure(config.demo === true, "NOT_FOUND", "Preview unavailable.", 404);
  const user = publicDemo ? undefined : member(tx, subject);
  if (oid) {
    const op = tx.get("IDEMPOTENCY", oid);
    if (!op) throw missing();
    return replay(op, user!);
  }
  stats.command =
    "GET " +
    (route.startsWith("missions/")
      ? "mission"
      : route.startsWith("incidents/")
        ? "incident"
        : [
              "session",
              "board",
              "public/demo",
              "lots",
              "needs",
              "locations",
              "activity",
              "incidents",
              "suggestions",
            ].includes(route)
          ? route
          : "unknown");
  const result = await project(route, t, req.query, user);
  if (route !== "session") {
    const guard = new Transaction();
    await guard.load(...keys);
    const current = user ? member(guard, subject) : undefined;
    if (
      configured(guard).generation !== config.generation ||
      current?.version !== user?.version ||
      current?.role !== user?.role ||
      JSON.stringify(current?.siteIds) !== JSON.stringify(user?.siteIds)
    )
      throw new ProjectionChanged();
  }
  return result;
}

async function write(
  subject: string,
  key: string,
  intent: Intent,
  t: number,
  stats: Stats,
  options: Options,
) {
  const { name, target } = intent;
  const worker = name === "expire";
  const tx = new Transaction();
  const oid = subject + "#" + name + "#" + key;
  // Command uniquely identifies the method and route template. Strict schemas
  // reconstruct fields in canonical order before hashing.
  const hash = sign([name, target, intent.input]);
  const uid = sign([org(), oid]).slice(0, 32);
  const keys = ["CONFIG#winter", "IDEMPOTENCY#" + oid];
  if (!worker) keys.push("MEMBER#" + subject);
  if (name === "reserve")
    keys.push("LOT#" + intent.input.lotId, "NEED#" + intent.input.needId);
  if (missionCommands.includes(name) || worker) keys.push("MISSION#" + target);
  if (name === "dispositions") keys.push("INCIDENT#" + target);
  await tx.load(...keys);
  configured(tx);
  const actor: Operator = worker
    ? { role: "worker", name: "Scheduler", subject, siteIds: [] }
    : member(tx, subject);
  const prior = tx.get("IDEMPOTENCY", oid);
  if (prior) {
    stats.replay = true;
    return replay(prior, actor, hash);
  }
  const change = await apply(tx, actor, intent, uid, t);
  const now = asISO(t);
  tx.put("EVENT", now + "#" + uid, change.event);
  tx.put("IDEMPOTENCY", oid, {
    hash,
    result: change.result,
    role: actor.role,
    siteId: change.siteId,
    committedAt: now,
    retainUntil: asISO(t + 30 * 86400000),
  });
  await options.beforeCommit?.();
  await tx.commit(now);
  return change.result;
}
async function retry<T>(fn: () => Promise<T>, stats: Stats) {
  for (;;) {
    try {
      return await fn();
    } catch (e) {
      if (e instanceof ProjectionChanged && stats.retries < 3) {
        stats.retries++;
        continue;
      }
      if (
        !(e instanceof Error) ||
        (!(e instanceof ReadConflict) &&
          ![
            "TransactionCanceledException",
            "TransactionConflictException",
          ].includes(e.name)) ||
        stats.retries >= 10
      )
        throw e;
      stats.retries++;
      await delay(Math.random() * Math.min(400, 12 * 2 ** stats.retries));
    }
  }
}

export async function expire(id: string, options: Options = {}) {
  const stats = { retries: 0, command: "expire", replay: false };
  try {
    await retry(
      () =>
        write(
          "scheduler",
          id,
          { name: "expire", target: id, input: {} },
          (options.clock ?? Date.now)(),
          stats,
          options,
        ),
      stats,
    );
    return !stats.replay;
  } catch (e) {
    if (e instanceof Problem && e.code === "STALE_EXPIRY") return false;
    throw e;
  }
}

export function metrics(
  values: Record<string, number>,
  fields: Record<string, unknown> = {},
) {
  if (!process.env.AWS_LAMBDA_FUNCTION_NAME) return;
  process.stdout.write(
    JSON.stringify({
      _aws: {
        Timestamp: Date.now(),
        CloudWatchMetrics: [
          {
            Namespace: "WarmRelay",
            Dimensions: [["Table"]],
            Metrics: Object.keys(values).map((Name) => ({
              Name,
              Unit:
                Name === "Latency"
                  ? "Milliseconds"
                  : Name === "ExpiryLag"
                    ? "Seconds"
                    : "Count",
            })),
          },
        ],
      },
      Table: process.env.TABLE_NAME,
      ...values,
      ...fields,
    }) + "\n",
  );
}
export async function handle(
  req: Request,
  options: Options = {},
): Promise<Response> {
  const requestId = req.requestId ?? randomUUID(),
    started = Date.now();
  const stats: Stats = { replay: false, retries: 0, command: "unknown" };
  const mutating = req.method !== "GET";
  let status = 200,
    outcome = "OK",
    resourceId: string | undefined;
  try {
    if (!req.path.startsWith("/api/v1/")) throw missing();
    const route = req.path.slice("/api/v1/".length);
    const clock = options.clock ?? Date.now;
    if (mutating || route !== "public/demo")
      ensure(
        req.subject && /^[\w-]{1,128}$/.test(req.subject),
        "UNAUTHORIZED",
        "Sign in to continue.",
        401,
      );
    if (!mutating)
      return {
        status,
        body: await retry(() => read(route, req, clock(), stats), stats),
      };
    ensure(
      req.key && opKey.test(req.key),
      "INVALID_KEY",
      "A valid Idempotency-Key is required.",
      400,
    );
    const intent = parse(req.method, route, req.body);
    stats.command = intent.name;
    const result = await retry(
      () => write(req.subject!, req.key!, intent, clock(), stats, options),
      stats,
    );
    resourceId = result.id;
    outcome = result.outcome;
    return { status, body: result };
  } catch (e) {
    const p =
      e instanceof Problem
        ? e
        : new Problem(
            503,
            "SERVICE_TEMPORARILY_UNAVAILABLE",
            "Unable to confirm this action. Check the result or retry the same action.",
          );
    status = p.status;
    outcome = p.code;
    if (!(e instanceof Problem) && e instanceof Error)
      console.warn(JSON.stringify({ requestId, error: e.name }));
    return {
      status,
      body: {
        code: p.code,
        detail: p.message,
        requestId,
        retryable:
          (status === 503 && p.code !== "WORKSPACE_LIMIT") || status === 429,
      },
    };
  } finally {
    metrics(
      {
        Latency: Date.now() - started,
        TransactionConflict: stats.retries,
        Replay: Number(stats.replay),
        ...(mutating
          ? {
              CommandSuccess: Number(status === 200),
              CommandFailure: Number(status !== 200),
            }
          : {}),
      },
      {
        requestId,
        command: stats.command,
        outcome,
        resourceId,
        status,
        retries: stats.retries,
      },
    );
  }
}
