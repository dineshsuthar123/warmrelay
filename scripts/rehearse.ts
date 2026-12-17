// Optional local evidence reel. Always uses a fresh, loopback-only test drive.
import { chromium, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { DeleteTableCommand } from "@aws-sdk/client-dynamodb";
import "../tests/e2e/server";
const { db } = await import("../services/api/store");
const url = "http://127.0.0.1:5174";
const size = { width: 1280, height: 800 };
const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: size,
  recordVideo: { dir: ".local/capture", size },
});
const other = await browser.newPage({ viewport: size });
const p = await ctx.newPage(),
  start = Date.now();
const captions: { t: number; text: string }[] = [];
const pause = (n = 600) => new Promise((resolve) => setTimeout(resolve, n));
function caption(text: string) {
  captions.push({ t: (Date.now() - start) / 1000, text });
  console.log(text);
}
async function sign(alias: string, page = p) {
  const response = await page.request.post(url + "/__local", {
    form: { actor: alias },
    headers: { Origin: url },
  });
  expect(response.ok()).toBeTruthy();
  await page.goto(url);
  await page.locator("h1").waitFor();
}
async function click(name: string) {
  await p.getByRole("button", { name, exact: true }).first().click();
  await pause();
}
async function record() {
  caption(
    "Delhi sample drive    /    Three sites request 32 blankets. Six matches share 20 blankets.",
  );
  await sign("coord");
  await sign("volB", other);
  await other
    .locator(".match")
    .filter({ hasText: "North" })
    .filter({ hasText: "Site A" })
    .first()
    .click();
  await pause(3800);
  caption(
    "Volunteer    /    Two people review the same 12 blankets for Site A.",
  );
  await sign("volA");
  await pause(1400);
  await p
    .locator(".match")
    .filter({ hasText: "North" })
    .filter({ hasText: "Site A" })
    .first()
    .click();
  await pause(3000);
  const outcomes = await Promise.all(
    [p, other].map(async (page) => {
      const r = page.waitForResponse((r) => r.url().endsWith("/missions"));
      await page.getByRole("button", { name: "Claim pickup" }).click();
      return (await r).status();
    }),
  );
  expect([...outcomes].sort()).toEqual([200, 409]);
  const winner = outcomes[0] === 200 ? "volA" : "volB";
  caption(
    "One claim succeeds. The server rejects the other and protects both counts.",
  );
  await pause(4200);
  if (winner === "volA") {
    await sign("volB");
    await expect(p.locator(".match").first()).toContainText("West");
    caption("The other volunteer can still collect from West.");
    await pause(3500);
  }
  await sign(winner);
  await pause(1300);
  caption(
    "Pickup    /    This demonstration drops the response after the server commits.",
  );
  await p.route(
    "**/pickup",
    async (route) => {
      expect((await route.fetch()).ok()).toBeTruthy();
      await route.abort();
    },
    { times: 1 },
  );
  await click("Confirm collection");
  await pause(3700);
  caption(
    "Retrying the same operation recovers the result. All 12 are in transit.",
  );
  await click("Check and retry safely");
  await expect(
    p.getByRole("button", { name: "Report delivery" }),
  ).toBeVisible();
  await pause(3400);
  caption(
    "Site A    /    The receiving room closes after collection. The target falls to zero.",
  );
  await sign("siteA");
  await click("Needs");
  await click("Amend need");
  await p.getByLabel("Target quantity").fill("0");
  await p.getByLabel("Reason").fill("Receiving room closed");
  await pause(1000);
  await click("Review changes");
  await pause(2000);
  await click("Confirm changes");
  await pause(1800);
  caption(
    "Coordinator    /    The 12 stay in transit. A different site can take all 12.",
  );
  await sign("coord");
  await pause(2200);
  await p
    .locator(".decision")
    .filter({ hasText: "Review destination" })
    .first()
    .click();
  await pause(1600);
  await click("Propose destination");
  await p.getByRole("radio", { name: /Site B/ }).check();
  await p.getByLabel("Reason").fill("Site A has closed its receiving room.");
  await pause(1600);
  await click("Review proposal");
  await p
    .getByRole("button", { name: "Send proposal" })
    .scrollIntoViewIfNeeded();
  caption(
    "Review    /    Site C can take only eight. Proposing Site B holds no capacity.",
  );
  await pause(3700);
  await click("Send proposal");
  await pause(1300);
  caption(
    "Volunteer    /    Only accepting the proposal moves the commitment to Site B.",
  );
  await sign(winner);
  await p
    .getByRole("button", { name: "Accept destination" })
    .scrollIntoViewIfNeeded();
  await pause(3800);
  await click("Accept destination");
  await pause(2000);
  caption(
    "Offline    /    The device stores the delivery report and its original destination.",
  );
  await ctx.setOffline(true);
  await click("Report delivery");
  await pause(2400);
  await p.reload();
  await expect(p.getByText("Saved on this device")).toBeVisible();
  await pause(3000);
  caption(
    "Reconnected    /    The server has the report. Receipt still needs confirmation.",
  );
  await ctx.setOffline(false);
  await expect(p.getByText(/Report received/).first()).toBeVisible();
  await pause(3400);
  caption(
    "Site B    /    Receiving staff inspect the delivery report and count the blankets.",
  );
  await sign("siteB");
  await pause(2000);
  await p.locator(".mission-card").first().click();
  await pause(2000);
  caption(
    "An extra count    /    Staff record a discrepancy. All 12 stay pending while they check.",
  );
  await click("Report a mismatch");
  await p.getByLabel("Actual quantity, if known").fill("11");
  await p
    .getByLabel("Reason")
    .fill("Counted eleven at the desk. Checking the sealed bundle.");
  await pause(1800);
  await click("Record incident");
  await expect(p.getByRole("dialog")).toHaveCount(0);
  await pause(1700);
  await p.locator(".mission-card").first().click();
  await click("Confirm receipt");
  caption(
    "Recount    /    Staff find the last blanket in the bundle and confirm all 12 in person.",
  );
  await p.getByRole("checkbox").check();
  await pause(2400);
  await click("Confirm receipt");
  await pause(1300);
  caption(
    "Coordinator    /    8 available, 12 confirmed received and every handoff recorded.",
  );
  await sign("coord");
  await pause(3600);
  caption(
    "Review    /    The coordinator checks the original statement against the receipt.",
  );
  await p.locator(".decision").first().click();
  await pause(2500);
  await p
    .getByLabel("Review explanation")
    .fill(
      "The team found one blanket folded inside another and recounted all twelve.",
    );
  await p
    .getByRole("button", { name: "Resolve with evidence" })
    .scrollIntoViewIfNeeded();
  await pause(2500);
  await click("Resolve with evidence");
  await expect(p.getByRole("dialog")).toHaveCount(0);
  const response = await p.request.get(url + "/api/v1/board");
  const b = await response.json();
  expect(b.incidents[0].status).toBe("RESOLVED");
  expect(b.lots[0].deliveredQty).toBe(12);
  expect(b.lots[1].availableQty).toBe(8);
  await pause(2400);
  caption(
    "The review leaves counts unchanged. This is a local rehearsal. AWS checks are pending.",
  );
  await click("Activity");
  await pause(4500);
}
try {
  p.setDefaultTimeout(10000);
  await record();
  await ctx.close();
  const path = await p.video()!.path();
  const filters = ["pad=1280:902:0:0:color=0x17251F"];
  function line(
    text: string,
    y: number,
    sz: number,
    color: string,
    enabled: string,
  ) {
    const filename = ".local/capture/line" + filters.length + ".txt";
    writeFileSync(filename, text);
    filters.push(
      "drawtext=fontfile='C\\:/Windows/Fonts/arial.ttf':textfile=" +
        filename +
        ":fontcolor=" +
        color +
        ":fontsize=" +
        sz +
        ":x=30:y=" +
        y +
        ":enable='" +
        enabled +
        "'",
    );
  }
  line(
    "W A R M R E L A Y      /      LOCAL WALKTHROUGH     +     FICTIONAL DATA     +     DYNAMODB LOCAL",
    822,
    15,
    "0xE7B665",
    "1",
  );
  captions.forEach(({ t, text }, i) =>
    line(
      text,
      854,
      25,
      "white",
      "between(t," +
        (i === 0 ? 0 : t) +
        "," +
        (captions[i + 1]?.t || 300) +
        ")",
    ),
  );
  execFileSync(
    process.env.FFMPEG || "ffmpeg",
    [
      "-hide_banner",
      "-loglevel",
      "error",
      "-y",
      "-i",
      path,
      "-vf",
      filters.join(","),
      "-c:v",
      "libx264",
      "-crf",
      "18",
      "-preset",
      "fast",
      "-pix_fmt",
      "yuv420p",
      "-movflags",
      "+faststart",
      "evidence/upgrade/after/local-walkthrough.mp4",
    ],
    { stdio: "inherit" },
  );
  console.log("Local browser walkthrough saved");
} finally {
  await browser.close();
  const name = process.env.TABLE_NAME!;
  if (/^WarmRelayTestUI[a-f0-9-]{36}$/.test(name))
    await db().send(new DeleteTableCommand({ TableName: name }));
}
process.exit(0);
