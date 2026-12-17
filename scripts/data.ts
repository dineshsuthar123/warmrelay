import { randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";
import {
  CreateTableCommand,
  ResourceInUseException,
} from "@aws-sdk/client-dynamodb";
import {
  QueryCommand,
  TransactWriteCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";
import {
  db,
  table,
  key,
  item,
  rows,
  org,
  type Member,
} from "../services/api/store";
import {
  active,
  collected,
  lot,
  need,
  row,
  asISO,
  checkBalance,
  checkLot,
} from "../packages/domain/index";

function verifyNamespace() {
  const local = process.env.DYNAMODB_ENDPOINT;
  if (
    org() !== "demo" ||
    !(/demo/i.test(table()) || (local && table().startsWith("WarmRelayTest")))
  )
    throw new Error("Expected ORG_ID=demo and a named demo table");
}

async function firstPage() {
  return (
    (
      await db().send(
        new QueryCommand({
          TableName: table(),
          KeyConditionExpression: "PK = :pk",
          ExpressionAttributeValues: { ":pk": key("").PK },
          ConsistentRead: true,
          Limit: 90,
          ProjectionExpression: "PK,SK",
        }),
      )
    ).Items ?? []
  );
}
export async function seed(subjects?: Record<string, string>) {
  verifyNamespace();
  if (process.env.DYNAMODB_ENDPOINT) {
    try {
      await db().send(
        new CreateTableCommand({
          TableName: table(),
          BillingMode: "PAY_PER_REQUEST",
          AttributeDefinitions: [
            { AttributeName: "PK", AttributeType: "S" },
            { AttributeName: "SK", AttributeType: "S" },
          ],
          KeySchema: [
            { AttributeName: "PK", KeyType: "HASH" },
            { AttributeName: "SK", KeyType: "RANGE" },
          ],
        }),
      );
    } catch (e) {
      if (!(e instanceof ResourceInUseException)) throw e;
    }
  } else if (!subjects)
    throw new Error("Supply provisioned Cognito subjects for cloud seeding.");
  if ((await firstPage()).length)
    throw new Error(
      "Demo namespace already populated. Existing data preserved.",
    );
  const t = Date.now(),
    now = asISO(t);
  const hours = (n: number) => asISO(t + n * 3600000);
  const records: Record<string, object> = {
    "CONFIG#winter": {
      ...row("winter", now),
      name: "WarmRelay Sample Drive",
      cityLabel: "Delhi — fictional sample locations",
      timeZone: "Asia/Kolkata",
      demo: true,
      status: "ACTIVE",
      generation: randomUUID(),
    },
  };
  function member(
    alias: string,
    name: string,
    role: Member["role"],
    siteIds: string[] = [],
  ) {
    const subject = subjects ? subjects[alias] : alias;
    if (!subject || !/^[\w-]+$/.test(subject) || records["MEMBER#" + subject])
      throw new Error("Expected distinct, valid subjects");
    records["MEMBER#" + subject] = {
      ...row(subject, now),
      subject,
      name,
      role,
      siteIds,
      active: true,
    };
  }
  member("coord", "Mira", "coordinator");
  member("volA", "Asha", "volunteer");
  member("volB", "Ravi", "volunteer");
  member("siteA", "Leela", "receiving", ["A"]);
  member("siteB", "Kabir", "receiving", ["B"]);
  for (const [id, name, instructions] of [
    [
      "north",
      "North Collection Point",
      "Meet the team at the blue gate. Count the blankets together.",
    ],
    [
      "west",
      "West Collection Point",
      "Use the courtyard entrance. Check the count with the desk.",
    ],
    ["A", "Site A", "Hand over at the main reception desk."],
    [
      "B",
      "Site B",
      "Use the east entrance. Ask the duty team to confirm receipt.",
    ],
    ["C", "Site C", "Leave the bundle with the receiving team at door 3."],
  ])
    records["LOCATION#" + id] = {
      ...row(id, now),
      kind: id.length === 1 ? "RECEIVING" : "COLLECTION",
      name,
      instructions,
      start: hours(-24),
      end: hours(720),
    };
  for (const [id, collectionPointId, receivedQty] of [
    ["L1", "north", 12],
    ["L2", "west", 8],
  ] as const) {
    records["LOT#" + id] = lot(id, now, {
      collectionPointId,
      receivedQty,
      start: hours(-0.5),
      end: hours(18),
      accepted: true,
      notes: "",
    });
  }
  for (const [id, targetQty, end] of [
    ["A", 12, 14],
    ["B", 12, 16],
    ["C", 8, 15],
  ] as const) {
    records["NEED#" + id] = need(id, now, {
      receivingSiteId: id,
      targetQty,
      status: "OPEN",
      urgency: id === "A" ? "HIGH" : "NORMAL",
      start: hours(-0.5),
      end: hours(end),
      validUntil: hours(end),
      instructions: (records["LOCATION#" + id] as { instructions: string })
        .instructions,
    });
  }
  await db().send(
    new TransactWriteCommand({
      TransactItems: Object.entries(records).map(([k, x]) => ({
        Put: {
          TableName: table(),
          Item: item(k, x),
          ConditionExpression: "attribute_not_exists(SK)",
        },
      })),
    }),
  );
  return { table: table(), organizationId: org(), seededAt: now };
}

// Fence all application commits while checking for active work and deleting this demo only.
export async function reset() {
  verifyNamespace();
  const config = { TableName: table(), Key: key("CONFIG#winter") };
  const lock = async (from: string, to: string) =>
    db().send(
      new UpdateCommand({
        ...config,
        UpdateExpression: "SET #s = :to ADD #v :one",
        ConditionExpression: "#s = :from AND demo = :true",
        ExpressionAttributeNames: { "#s": "status", "#v": "version" },
        ExpressionAttributeValues: {
          ":from": from,
          ":to": to,
          ":one": 1,
          ":true": true,
        },
      }),
    );
  await lock("ACTIVE", "RESETTING");
  if ((await rows("MISSION", Infinity)).some(active)) {
    await lock("RESETTING", "ACTIVE");
    throw new Error(
      "Refusing reset with active reservations or collected blankets.",
    );
  }
  for (;;) {
    const batch = (await firstPage()).filter((x) => x.SK !== "CONFIG#winter");
    if (!batch.length) break;
    await db().send(
      new TransactWriteCommand({
        TransactItems: batch.map((Key) => ({
          Delete: { TableName: table(), Key },
        })),
      }),
    );
  }
  await db().send(
    new TransactWriteCommand({
      TransactItems: [
        {
          Delete: {
            ...config,
            ConditionExpression: "#s = :reset AND demo = :true",
            ExpressionAttributeNames: { "#s": "status" },
            ExpressionAttributeValues: { ":reset": "RESETTING", ":true": true },
          },
        },
      ],
    }),
  );
  return { cleared: org(), table: table() };
}

// Run against a quiescent demo. Multiple strongly consistent queries are not a point-in-time snapshot.
export async function reconcile() {
  const [lots, needs, missions, members] = await Promise.all([
    rows("LOT", Infinity),
    rows("NEED", Infinity),
    rows("MISSION", Infinity),
    rows("MEMBER", Infinity),
  ]);
  const discrepancies: string[] = [];
  for (const group of [...lots, ...needs]) {
    const isLot = "receivedQty" in group;
    const related = missions.filter(
      (m) => (isLot ? m.lotId : m.currentNeedId) === group.id,
    );
    const sum = (f: (m: (typeof missions)[number]) => boolean) =>
      related.filter(f).reduce((a, m) => a + m.quantity, 0);
    try {
      if (isLot) checkLot(group);
      else checkBalance(group);
    } catch {
      discrepancies.push("Equation failed for " + group.id);
    }
    if (
      sum((m) => m.state === "RESERVED") !== group.reservedQty ||
      sum(collected) !== group.inTransitQty ||
      sum((m) => m.state === "DELIVERED") !==
        (isLot ? group.deliveredQty : group.fulfilledQty)
    )
      discrepancies.push("Mission mismatch for " + group.id);
  }
  for (const m of missions) {
    if (
      !lots.some((x) => x.id === m.lotId) ||
      !needs.some((x) => x.id === m.currentNeedId) ||
      !members.some(
        (x) =>
          x.subject === m.volunteerSubject &&
          (!active(m) || x.activeMissionId === m.id),
      )
    )
      discrepancies.push("Orphan mission " + m.id);
  }
  for (const member of members) {
    if (
      member.activeMissionId &&
      !missions.some(
        (m) =>
          active(m) &&
          m.id === member.activeMissionId &&
          m.volunteerSubject === member.subject,
      )
    )
      discrepancies.push("Stale slot " + member.activeMissionId);
  }
  return {
    table: table(),
    missions: missions.length,
    lots: lots.length,
    needs: needs.length,
    discrepancies,
  };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const [, , action, mode, confirmation] = process.argv;
  if (mode !== "--demo") throw new Error("Explicit --demo required");
  verifyNamespace();
  if (action === "seed") console.log(await seed());
  else if (action === "reset" && confirmation === "--confirm-empty")
    console.log(await reset());
  else if (action === "reconcile") {
    const report = await reconcile();
    console.log(JSON.stringify(report, null, 2));
    if (report.discrepancies.length) process.exitCode = 1;
  } else
    throw new Error(
      "Expected seed --demo, reset --demo --confirm-empty or reconcile --demo",
    );
}
