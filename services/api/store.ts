import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  QueryCommand,
  TransactGetCommand,
  TransactWriteCommand,
  type TransactWriteCommandInput,
} from "@aws-sdk/lib-dynamodb";
import type {
  Activity,
  Session,
  Result,
  Location,
  Lot,
  Need,
  Mission,
} from "../../packages/contracts/index";
import { Problem } from "../../packages/domain/index";

export type Member = Session & {
  active: boolean;
  version: number;
  capacity?: number;
};
export type Assignment = Mission & {
  volunteerSubject: string;
  previousNeedIds?: string[];
  proposal?: Mission["proposal"] & { proposedBy: string; quantity: number };
};
export type Operation = {
  hash: string;
  result: Result;
  role: Session["role"] | "worker";
  siteId?: string;
  committedAt: string;
  retainUntil: string;
};
type Config = {
  name: string;
  status: string;
  demo: boolean;
  version: number;
  generation: string;
};
export type Records = {
  MEMBER: Member;
  LOT: Lot;
  LOCATION: Location;
  MISSION: Assignment;
  NEED: Need;
  EVENT: Activity & { needId?: string; siteId?: string };
  IDEMPOTENCY: Operation;
  CONFIG: Config;
  INCIDENT: Record<string, unknown>;
};
type Kind = keyof Records;
type Entry = Record<string, any>;
type Action = NonNullable<TransactWriteCommandInput["TransactItems"]>[number];
export type Options = {
  clock?: () => number;
  beforeCommit?: () => Promise<void>;
};

let client: DynamoDBDocumentClient;
let previousEndpoint: string | undefined;
export function db() {
  const endpoint = process.env.DYNAMODB_ENDPOINT;
  if (
    process.env.AWS_LAMBDA_FUNCTION_NAME &&
    (endpoint ||
      process.env.AWS_ENDPOINT_URL ||
      process.env.AWS_ENDPOINT_URL_DYNAMODB)
  )
    throw new Error("Endpoint overrides disabled for Lambda");
  if (!client || previousEndpoint !== endpoint) {
    if (
      endpoint &&
      !/^http:\/\/(127\.0\.0\.1|localhost):\d+\/?$/.test(endpoint)
    )
      throw new Error("Invalid local endpoint");
    previousEndpoint = endpoint;
    client = DynamoDBDocumentClient.from(
      new DynamoDBClient({
        maxAttempts: 2,
        ...(endpoint
          ? {
              endpoint,
              region: "ap-south-1",
              credentials: {
                accessKeyId: "warmrelay",
                secretAccessKey: "local",
              },
            }
          : {}),
      }),
      { marshallOptions: { removeUndefinedValues: true } },
    );
  }
  return client;
}
export function org() {
  const id = process.env.ORG_ID;
  if (!id || !/^[\w-]{1,80}$/.test(id))
    throw new Error("ORG_ID missing or invalid");
  return id;
}
export function table() {
  if (!process.env.TABLE_NAME) throw new Error("TABLE_NAME missing");
  return process.env.TABLE_NAME;
}
export const key = (SK: string) => ({ PK: "ORG#" + org(), SK });
export function item(SK: string, row: object) {
  return { ...row, ...key(SK), organizationId: org(), campaignId: "winter" };
}

export async function rows<K extends Kind>(kind: K, limit = 500) {
  const result: Records[K][] = [];
  let cursor: Entry | undefined;
  do {
    const page = await db().send(
      new QueryCommand({
        TableName: table(),
        KeyConditionExpression: "PK = :org AND begins_with(SK, :kind)",
        ExpressionAttributeValues: { ":org": key("").PK, ":kind": kind + "#" },
        ConsistentRead: true,
        // Read one extra row at the boundary. A LastEvaluatedKey alone
        // does not establish that another record exists.
        Limit: Math.min(100, limit + 1 - result.length),
        ExclusiveStartKey: cursor,
        ScanIndexForward: kind !== "EVENT",
      }),
    );
    for (const { PK, SK, organizationId, campaignId, ...row } of page.Items ??
      [])
      result.push(row as Records[K]);
    cursor = page.LastEvaluatedKey;
    // Never silently understate totals. Activity alone may be clipped to recent events.
    if (result.length > limit) {
      if (kind === "EVENT") return result.slice(0, limit);
      throw new Problem(
        503,
        "WORKSPACE_LIMIT",
        "This drive needs an administrator to archive older records.",
      );
    }
  } while (cursor);
  return result;
}

// One check or conditional put per distinct key, even when assignee and actor coincide.
// Later reads can add references. The commit guards the union of all read sets.
export class Transaction {
  private read = new Map<string, Entry | undefined>();
  private writes = new Map<string, Entry>();
  async load(...keys: string[]) {
    const missing = [...new Set(keys)].filter((k) => !this.read.has(k));
    if (!missing.length) return;
    const data = await db().send(
      new TransactGetCommand({
        TransactItems: missing.map((k) => ({
          Get: { TableName: table(), Key: key(k) },
        })),
      }),
    );
    missing.forEach((k, i) => this.read.set(k, data.Responses?.[i].Item));
  }
  get<K extends Kind>(kind: K, id: string): Records[K] | undefined {
    const k = kind + "#" + id;
    if (!this.read.has(k)) throw new Error("Unloaded key");
    const row = this.read.get(k);
    return row && (structuredClone(row) as Records[K]);
  }
  must<K extends Kind>(kind: K, id: string): Records[K] {
    const row = this.get(kind, id);
    if (!row || (row as Entry).organizationId !== org())
      throw new Problem(404, "NOT_FOUND", "Record not found.");
    return row;
  }
  put<K extends Kind>(kind: K, id: string, row: Records[K]) {
    const k = kind + "#" + id;
    if (this.writes.has(k)) throw new Error("Duplicate write");
    this.writes.set(k, row);
  }
  async commit(now: string) {
    const actions: Action[] = [];
    const TableName = table();
    for (const k of new Set([...this.read.keys(), ...this.writes.keys()])) {
      const before = this.read.get(k),
        next = this.writes.get(k);
      if (!before) {
        if (next)
          actions.push({
            Put: {
              TableName,
              Item: item(k, next),
              ConditionExpression: "attribute_not_exists(SK)",
            },
          });
        continue;
      }
      const fields = ["version"];
      if (k.startsWith("MISSION#"))
        fields.push(
          "state",
          "currentNeedId",
          "volunteerSubject",
          "reservationExpiresAt",
        );
      if (k.startsWith("MEMBER#"))
        fields.push(
          "active",
          "activeMissionId",
          "role",
          "siteIds",
          "capacity",
          "organizationId",
        );
      if (k.startsWith("LOT#"))
        fields.push("availableQty", "reservedQty", "inTransitQty");
      if (k.startsWith("NEED#"))
        fields.push(
          "openBalance",
          "status",
          "requirementsRevision",
          "inTransitQty",
          "reservedQty",
        );
      if (k.startsWith("CONFIG#")) fields.push("status", "generation");
      const names: Record<string, string> = {},
        values: Entry = {};
      const conditions = fields.map((f, i) => {
        names["#f" + i] = f;
        if (before[f] === undefined) return "attribute_not_exists(#f" + i + ")";
        values[":v" + i] = before[f];
        return "#f" + i + " = :v" + i;
      });
      const guard = {
        TableName,
        ConditionExpression: conditions.join(" AND "),
        ExpressionAttributeNames: names,
        ExpressionAttributeValues: values,
      };
      if (next)
        actions.push({
          Put: {
            ...guard,
            Item: item(k, {
              ...next,
              updatedAt: now,
              version: before.version + 1,
            }),
          },
        });
      else actions.push({ ConditionCheck: { ...guard, Key: key(k) } });
    }
    await db().send(new TransactWriteCommand({ TransactItems: actions }));
  }
}
