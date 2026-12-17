import { writeFileSync } from "node:fs";
import { z } from "zod";
import { commands, incidentSchema } from "../packages/contracts/index.ts";
const paths: Record<string, any> = {};
const iso = z.iso.datetime(),
  str = z.string(),
  int = z.int(),
  count = int.nonnegative(),
  row = { id: str, version: count, createdAt: iso, updatedAt: iso };
const schema = (s: z.ZodType) => {
  const { $schema, ...json } = z.toJSONSchema(s);
  return json;
};
const counters = {
  reservedQty: count,
  inTransitQty: count,
  skuId: str,
  unit: str,
};
const types = {
  Incident: incidentSchema,
  Session: z.object({
    organizationId: str,
    subject: str,
    name: str,
    role: z.enum(["public", "coordinator", "receiving", "volunteer"]),
    siteIds: z.array(str),
    activeMissionId: str.optional(),
  }),
  Location: commands.locations.extend(row),
  Lot: commands.lots.partial({ notes: true }).extend({
    ...row,
    ...counters,
    availableQty: count,
    deliveredQty: count,
    writtenOffQty: count,
  }),
  Need: commands.needs.extend({
    ...row,
    ...counters,
    confirmedAt: iso,
    requirementsRevision: count,
    fulfilledQty: count,
    openBalance: int,
  }),
  Mission: z.object({
    ...row,
    lotId: str,
    currentNeedId: str,
    quantity: count,
    skuId: str,
    volunteerName: str,
    acknowledgedRequirementsRevision: count,
    reviewedTargetQty: count.optional(),
    reviewedEnd: iso.optional(),
    reservationExpiresAt: iso,
    state: z.enum([
      "RESERVED",
      "IN_TRANSIT",
      "DELIVERY_REPORTED",
      "DELIVERED",
      "RETURNED",
      "EXPIRED",
      "CANCELLED",
    ]),
    pickupConfirmedAt: iso.optional(),
    deliveryReportedAt: iso.optional(),
    receiptConfirmedAt: iso.optional(),
    returnConfirmedAt: iso.optional(),
    confirmedBy: str.optional(),
    attentionReason: str.optional(),
    proposal: z
      .object({
        id: str,
        originalNeedId: str,
        needId: str,
        quantity: count,
        requirementsRevision: count,
        proposedBy: str,
        proposedAt: iso,
        expiresAt: iso,
        reason: str,
      })
      .optional(),
  }),
  Activity: z.object({
    id: str,
    at: iso,
    actor: str,
    command: str,
    message: str,
    missionId: str.optional(),
    reason: str.optional(),
  }),
  Suggestion: z.object({ lotId: str, needId: str, quantity: count }),
};
const ref = (name: string) => ({ $ref: "#/components/schemas/" + name });
const lists: Record<string, string> = {
  locations: "Location",
  lots: "Lot",
  needs: "Need",
  missions: "Mission",
  suggestions: "Suggestion",
  activity: "Activity",
  incidents: "Incident",
};
const arrays = Object.fromEntries(
  Object.entries(lists).map(([k, v]) => [k, { type: "array", items: ref(v) }]),
);
const Board = {
  type: "object",
  required: ["session", "now", ...Object.keys(arrays)],
  properties: { session: ref("Session"), now: schema(iso), ...arrays },
};
function response(path: string) {
  if (path === "board" || path === "public/demo") return ref("Board");
  if (path === "session") return ref("Session");
  if (path.startsWith("missions/")) return ref("Mission");
  if (path.startsWith("incidents/")) return ref("Incident");
  if (path.startsWith("operations/")) return ref("Result");
  return {
    type: "object",
    required: ["items"],
    properties: { items: arrays[path], nextCursor: { type: "string" } },
  };
}
function route(path: string, method: string, name: string, schema?: z.ZodType) {
  const parameters: any[] = Array.from(path.matchAll(/\{(\w+)\}/g), (m) => ({
    name: m[1],
    in: "path",
    required: true,
    schema: { type: "string" },
  }));
  if (schema)
    parameters.push({
      name: "Idempotency-Key",
      in: "header",
      required: true,
      schema: { type: "string", pattern: "^[a-zA-Z0-9_.:-]{1,128}$" },
    });
  if (
    [
      "locations",
      "lots",
      "needs",
      "suggestions",
      "activity",
      "incidents",
    ].includes(path) &&
    !schema
  )
    parameters.push(
      ...["limit", "cursor", "q"].map((name) => ({
        name,
        in: "query",
        schema: { type: name === "limit" ? "integer" : "string" },
      })),
    );
  const json = (schema: object) => ({ "application/json": { schema } });
  (paths["/" + path] ??= {})[method] = {
    operationId: name,
    ...(path.startsWith("incidents")
      ? {
          description:
            method === "post"
              ? "Organization-wide coordinator only. The assignee cannot review this incident. Reference the full receipt or return for this handoff. Only the incident, audit event and replay outcome change."
              : "Organization-wide coordinator only. Includes the original statement and any matching full receipt or return evidence.",
        }
      : {}),
    parameters,
    ...(path === "public/demo" ? { security: [] } : {}),
    ...(schema
      ? {
          requestBody: {
            required: true,
            content: json(z.toJSONSchema(schema)),
          },
        }
      : {}),
    responses: {
      200: {
        description: schema ? "Committed or replayed" : "Authorized projection",
        content: json(schema ? ref("Result") : response(path)),
      },
      default: {
        description:
          "Invalid, unauthorized, conflict or retryable service failure",
        content: json({ $ref: "#/components/schemas/Problem" }),
      },
    },
  };
}
for (const path of [
  "session",
  "board",
  "locations",
  "lots",
  "needs",
  "suggestions",
  "missions/{id}",
  "incidents",
  "incidents/{id}",
  "activity",
  "operations/{command}/{key}",
  "public/demo",
])
  route(
    path,
    "get",
    path === "incidents/{id}" ? "read_incident" : "read_" + path.split("/")[0],
  );
for (const [name, schema] of Object.entries(commands))
  route(
    (
      {
        reserve: "missions",
        amend: "needs/{id}",
        adjustments: "lots/{id}/adjustments",
        dispositions: "incidents/{id}/dispositions",
      } as Record<string, string>
    )[name] ??
      (["locations", "lots", "needs"].includes(name)
        ? name
        : "missions/{id}/" + name),
    name === "amend" ? "patch" : "post",
    name,
    schema,
  );
function fields(...keys: string[]) {
  return {
    type: "object",
    properties: Object.fromEntries(keys.map((k) => [k, { type: "string" }])),
    required: keys,
  };
}
writeFileSync(
  "packages/contracts/openapi.json",
  JSON.stringify(
    {
      openapi: "3.1.0",
      info: { title: "WarmRelay", version: "1.0.0" },
      servers: [{ url: "/api/v1" }],
      security: [{ accessToken: [] }],
      paths,
      components: {
        securitySchemes: {
          accessToken: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
        },
        schemas: {
          ...Object.fromEntries(
            Object.entries(types).map(([name, value]) => [name, schema(value)]),
          ),
          Board,
          Result: fields("command", "id", "outcome"),
          Problem: schema(
            z.object({
              code: str,
              detail: str,
              requestId: str,
              retryable: z.boolean().optional(),
            }),
          ),
        },
      },
    },
    null,
    2,
  ) + "\n",
);
