import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { readdirSync } from "node:fs";
import { DeleteTableCommand } from "@aws-sdk/client-dynamodb";
import { base, button, sign, storedReports } from "./support";

test.use({ reducedMotion: "reduce" });

const controller = (page: Page) =>
  page.evaluate(() => navigator.serviceWorker.controller?.scriptURL);

const cached = (page: Page) =>
  page.evaluate(async () => {
    const paths = [];
    for (const key of await caches.keys()) {
      for (const request of await (await caches.open(key)).keys()) {
        const url = new URL(request.url);
        paths.push(url.pathname + url.search);
      }
    }
    return paths;
  });

test("First offline shell activates while optional artwork and fonts never finish", async ({
  context,
  page,
}) => {
  let release!: () => void;
  const wait = new Promise<void>((resolve) => (release = resolve));
  let blocked = 0;
  await context.route(/\.(webp|woff2|glb|svg)$/, async (route) => {
    blocked++;
    await wait;
    await route.abort();
  });
  try {
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect.poll(() => blocked).toBeGreaterThan(0);
    await expect.poll(() => controller(page)).toBe(base + "/sw.js");
    await expect(page.locator(".cloth-need").first()).toBeVisible();
    const shell = await cached(page);
    expect(shell).toContain("/");
    expect(shell.some((path) => path.endsWith(".css"))).toBe(true);
    expect(shell.some((path) => path.endsWith(".js"))).toBe(true);
    expect(
      shell.filter((path) => /RelayScene|\.(woff2|webp|glb|svg)$/.test(path)),
    ).toEqual([]);
    console.log(
      "Shell controlled a usable page with optional requests held",
      blocked,
    );
  } finally {
    release();
    await context.unrouteAll({ behavior: "wait" });
  }

  // Exercise the installed worker with real emitted names, including
  // responses that must never enter Cache Storage.
  const [privatePath, noStorePath, safePath] = readdirSync("dist/assets")
    .filter((name) => name.endsWith(".webp"))
    .map((name) => "/assets/" + name);
  for (const [path, policy] of [
    [privatePath, "private"],
    [noStorePath, "no-store"],
  ]) {
    await context.route(base + path, async (route) => {
      const response = await route.fetch();
      await route.fulfill({
        response,
        headers: { ...response.headers(), "cache-control": policy },
      });
    });
    expect(
      await page.evaluate(
        async (path) => (await fetch(path)).headers.get("cache-control"),
        path,
      ),
    ).toBe(policy);
  }
  const bypassed: string[] = [];
  page.on("response", (response) => {
    if (!response.fromServiceWorker()) {
      const url = new URL(response.url());
      bypassed.push(
        response.request().method() + " " + url.pathname + url.search,
      );
    }
  });
  await page.evaluate(async (path) => {
    await fetch(path + "?version=test");
    await fetch(path, { method: "POST" });
    await fetch("/auth.json");
    await fetch("/api/v1/public/demo");
    await fetch(path);
  }, safePath);
  expect(bypassed).toEqual(
    expect.arrayContaining([
      "POST " + safePath,
      "GET " + safePath + "?version=test",
      "GET /auth.json",
      "GET /api/v1/public/demo",
    ]),
  );
  await expect.poll(() => cached(page)).toContain(safePath);
  const paths = await cached(page);
  expect(paths).not.toContain(privatePath);
  expect(paths).not.toContain(noStorePath);
  expect(
    paths.filter(
      (path) =>
        path.includes("?") || path.startsWith("/api/") || path === "/auth.json",
    ),
  ).toEqual([]);
});

test("An open tab keeps its worker through an offline handoff, then the next worker replays the original report", async ({
  context,
  page,
}) => {
  // Reserve, collect and replay against a real private DynamoDB Local table.
  // Reuse the cookie session but leave the serial drive tests' table untouched.
  const table = "WarmRelayTestWorker" + randomUUID();
  const fixture = {
    TABLE_NAME: table,
    ORG_ID: "demo",
    DYNAMODB_ENDPOINT: "http://127.0.0.1:8000",
  };
  const prior = Object.keys(fixture).map((k) => [k, process.env[k]] as const);
  const { seed, reconcile } = await import("../../scripts/data");
  const { db } = await import("../../services/api/store");
  const { handle } = await import("../../services/api/index");
  Object.assign(process.env, fixture);
  try {
    await seed();
    let offline = false;
    const reports: unknown[] = [];
    await context.route("**/api/v1/**", async (route) => {
      if (offline) return route.abort("internetdisconnected");
      const req = route.request(),
        path = new URL(req.url()).pathname;
      const session = await context.request.get(base + "/api/v1/session");
      expect(session.status()).toBe(200);
      const { subject } = await session.json();
      const key = req.headers()["idempotency-key"],
        body = req.postDataJSON();
      if (path.endsWith("/delivery-reports"))
        reports.push({ path, key, body, subject });
      const response = await handle({
        method: req.method(),
        path,
        subject,
        key,
        body,
      });
      await route.fulfill({
        status: response.status,
        json: response.body,
        headers: { "Cache-Control": "private, no-store" },
      });
    });
    await context.route(/\.(webp|woff2|glb|svg)$/, (route) => route.abort());

    // Use the same generated worker at two script URLs to drive an actual
    // browser update without changing the server or faking worker events.
    const old = await context.newPage();
    await old.goto("/__local");
    await old.evaluate(async () => {
      await navigator.serviceWorker.register("/sw.js?previous");
    });
    await expect.poll(() => controller(old)).toBe(base + "/sw.js?previous");
    await old.evaluate(async () => {
      await caches.open("warmrelay-000000000000");
      await caches.open("warmrelay-unrelated");
    });
    await sign(page, "volA");
    await expect
      .poll(() =>
        page.evaluate(
          async () => (await navigator.serviceWorker.ready).waiting?.scriptURL,
        ),
      )
      .toBe(base + "/sw.js");
    await page.locator('[data-slot="Bundle"]').click();
    await button(page, "Claim pickup").click();
    await button(page, "Confirm collection").click();
    await expect(button(page, "Report delivery")).toBeEnabled();
    await button(page, "Experience settings").click();
    await expect(button(page, "Replay intro")).toBeDisabled();
    await expect(page.getByRole("dialog")).toContainText(
      "Finish your current handoff first",
    );
    await page.keyboard.press("Escape");
    await expect(button(page, "Report delivery")).toBeEnabled();
    offline = true;
    await context.setOffline(true);
    await button(page, "Report delivery").click();
    await expect(page.getByText(/Pending sync/)).toBeVisible();
    await expect
      .poll(async () => (await storedReports(page))[0]?.sync?.state)
      .toBe("retry");
    const [saved] = await storedReports(page);
    await page.reload();
    await expect(page.getByText("Saved on this device")).toBeVisible();
    await expect(page.locator(".thread .status")).toHaveText("Sync pending");
    expect(await storedReports(page)).toEqual([saved]);
    expect(reports).toEqual([]);
    expect(await controller(page)).toBe(base + "/sw.js?previous");
    expect(await controller(old)).toBe(base + "/sw.js?previous");
    await page.close();
    await old.close();
    offline = false;
    await context.setOffline(false);
    const next = await context.newPage();
    await next.goto("/");
    await expect.poll(() => controller(next)).toBe(base + "/sw.js");
    await expect(next.getByText(/Report received/).first()).toBeVisible();
    expect(reports).toEqual([
      {
        path: "/api/v1/" + saved.path,
        key: saved.key,
        body: saved.body,
        subject: "volA",
      },
    ]);
    await expect.poll(() => storedReports(next)).toEqual([]);
    const names = await next.evaluate(() => caches.keys());
    expect(names).toContain("warmrelay-unrelated");
    expect(names).not.toContain("warmrelay-000000000000");
    const results = await reconcile();
    console.log("Worker update and original report replay", results);
    expect(results.discrepancies).toEqual([]);
  } finally {
    try {
      await Promise.all(context.pages().map((tab) => tab.close()));
      await context.unrouteAll({ behavior: "wait" });
      await db().send(new DeleteTableCommand({ TableName: table }));
    } finally {
      for (const [key, value] of prior) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  }
});
