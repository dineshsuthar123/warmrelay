import { test, expect, type Page } from "@playwright/test";
import { buildSync } from "esbuild";
import { storedReports } from "./support";
import type { Change, Intent } from "../../apps/web/persistence";

// A blank, isolated origin page runs the real module with native IndexedDB.
// No component polling, mock storage, backend mutation or app test hook.
declare const reports: typeof import("../../apps/web/persistence");
const who = "demo/volA";
const now = Date.now();
const report: Intent = {
  actor: who,
  format: 1,
  key: crypto.randomUUID(),
  path: "missions/bundle/delivery-reports",
  command: "delivery-reports",
  created: now - 600_000,
  body: {
    version: 3,
    needId: "A",
    reportedAt: new Date(now - 600_000).toISOString(),
  },
};
const url = "/outbox-test";
let bundle: string;
test.beforeAll(async () => {
  bundle = buildSync({
    entryPoints: ["apps/web/persistence.ts"],
    bundle: true,
    write: false,
    format: "iife",
    globalName: "reports",
  }).outputFiles[0].text;
});
test.beforeEach(async ({ context, page }) => {
  await context.route("**/persistence-test.js", (r) =>
    r.fulfill({ contentType: "application/javascript", body: bundle }),
  );
  await context.route("**/outbox-test", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: '<!doctype html><script src="/persistence-test.js"></script>',
    }),
  );
  await page.clock.setFixedTime(now);
  await page.goto(url);
  expect((await outbox(page)).entry.state).toBe("ready");
});
function outbox(
  page: Page,
  change: Change = "read",
  op?: Intent,
  signedInAt = 0,
) {
  return page.evaluate(
    ({ who, change, op, signedInAt }) =>
      reports.outbox(who, change, op, signedInAt),
    { who, change, op, signedInAt },
  );
}

for (const [attempt, elapsed, state] of [
  [7, 20_000, "retry"],
  [8, 10_000, "auth"],
  [25, 15_000, "rejected"],
] as const) {
  test(
    "Capped attempt " +
      attempt +
      " survives " +
      state +
      " write and a fresh page",
    async ({ page, context }) => {
      await storedReports(page, {
        ...report,
        sync: {
          attempts: attempt - 1,
          state: "retry",
          lastAttempt: now - 120_000,
          nextAttempt: now,
        },
      });
      const { send } = await outbox(page, "automatic", report);
      expect(send).toEqual({
        ...report,
        sync: {
          attempts: attempt,
          state: "sending",
          lastAttempt: now,
          nextAttempt: now + 30_000,
        },
      });
      const failure = now + elapsed;
      await page.clock.setFixedTime(failure);
      const write = await page.evaluate(
        async ({ op, state }) => {
          Math.random = () => 0.99;
          const failed = reports.failedAttempt(op, state);
          return reports.outbox(op.actor, "failed", failed);
        },
        { op: send!, state },
      );
      expect(write.entry.state).toBe("ready");
      const other = await context.newPage();
      await other.goto(url);
      const read = await outbox(other);
      console.log(
        "IDB",
        attempt,
        state,
        "elapsed",
        elapsed,
        "write",
        write.entry.state,
        "fresh read",
        read.entry.state,
      );
      expect(read.entry.state).toBe("ready");
      expect(read).toEqual(write);
      const due = failure + 119_700;
      expect((await storedReports(other))[0]).toEqual({
        ...report,
        sync: {
          attempts: attempt,
          state,
          lastAttempt: failure,
          nextAttempt: due,
        },
      });
      if (state === "retry") {
        await other.clock.setFixedTime(due - 1);
        expect((await outbox(other, "automatic", report)).send).toBeUndefined();
        await other.clock.setFixedTime(due);
      } else if (state === "auth") {
        for (const mode of ["automatic", "manual"] as const)
          expect(
            (await outbox(other, mode, report, failure - 1)).send,
          ).toBeUndefined();
        await other.clock.setFixedTime(failure + 1);
      } else {
        await other.clock.setFixedTime(due + 1);
        expect(
          (await outbox(other, "automatic", report, due + 1)).send,
        ).toBeUndefined();
      }
      const claimed = await outbox(
        other,
        state === "rejected" ? "manual" : "automatic",
        report,
        failure + 1,
      );
      expect(claimed.send).toMatchObject({
        ...report,
        sync: { attempts: attempt + 1, state: "sending" },
      });
      // A stale response from the first page must not replace the new lease.
      await outbox(page, "complete", send);
      if (write.entry.state === "ready")
        await outbox(page, "failed", write.entry.value);
      expect(await storedReports(other)).toEqual([claimed.send]);
    },
  );
}

test("A failed write leaves the active lease intact until another tab can claim it", async ({
  page,
  context,
}) => {
  const { send } = await outbox(page, "capture", report);
  const other = await context.newPage();
  await other.goto(url);
  const invalid: Intent = {
    ...report,
    sync: {
      attempts: 1,
      state: "retry",
      lastAttempt: now,
      nextAttempt: now + 120_001,
    },
  };
  expect((await outbox(page, "failed", invalid)).entry.state).toBe("degraded");
  expect(await storedReports(other)).toEqual([send]);
  await other.clock.setFixedTime(now + 29_999);
  expect((await outbox(other, "manual", report)).send).toBeUndefined();
  await other.clock.setFixedTime(now + 30_000);
  const takeover = await outbox(other, "automatic", report);
  expect(takeover.send).toMatchObject({
    ...report,
    sync: { state: "sending", attempts: 2 },
  });
  await outbox(page, "complete", send);
  expect(await storedReports(other)).toEqual([takeover.send]);
});

test("Old overlong failures recover once without bypassing age, auth or rejection", async ({
  page,
}) => {
  for (const state of ["retry", "auth", "rejected"] as const) {
    const original = {
      ...report,
      created: state === "retry" ? now - 86_400_000 : report.created,
    };
    const sync = {
      state,
      attempts: 7,
      lastAttempt: now - 20_000,
      nextAttempt: now + 119_700,
    };
    await storedReports(page, { ...original, sync });
    await page.reload();
    const recovered = await outbox(page);
    expect(recovered.entry).toEqual({
      state: "ready",
      value: { ...original, sync: { ...sync, lastAttempt: now } },
    });
    await page.clock.setFixedTime(sync.nextAttempt + 1);
    expect(
      (await outbox(page, "automatic", original, now - 1)).send,
    ).toBeUndefined();
    expect(await outbox(page)).toEqual(recovered);
    if (state === "auth")
      expect(
        (await outbox(page, "manual", original, now)).send,
      ).toBeUndefined();
    const { send } = await outbox(
      page,
      state === "auth" ? "automatic" : "manual",
      original,
      now + 1,
    );
    expect(send).toMatchObject({
      ...original,
      sync: { state: "sending", attempts: 8 },
    });
    await outbox(page, "complete", send);
    expect(await storedReports(page)).toEqual([]);
    await page.clock.setFixedTime(now);
  }
});
