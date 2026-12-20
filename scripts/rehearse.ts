// Optional local evidence reel. Always uses a fresh, loopback-only test drive.
import { chromium, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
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
const output =
  process.env.WARMRELAY_CAPTURE === "local"
    ? ".local/preview-captures"
    : "evidence/opening/after";
mkdirSync(output, { recursive: true });
const phoneSize = { width: 390, height: 844 };
const phone = await browser.newContext({
  viewport: phoneSize,
  isMobile: true,
  hasTouch: true,
  recordVideo: { dir: ".local/capture", size: phoneSize },
});
let phoneSource = "",
  cut = 0,
  back = 0,
  endIntro = 0;
const artReady = async (page = p) =>
  expect(page.locator(".atlas-stage")).toHaveAttribute(
    "data-graphics",
    "ready",
    { timeout: 20000 },
  );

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
  await page.locator("h1").first().waitFor();
  await artReady(page);
}
async function click(name: string) {
  await p.getByRole("button", { name, exact: true }).first().click();
  await pause();
}
async function record() {
  caption(
    "A blanket opens into a city. The first handoff illustrates how the drive works.",
  );
  await p.goto(url);
  await expect(p.getByRole("button", { name: "Skip intro" })).toBeVisible();
  await artReady();
  await expect(p.locator(".atlas-stage")).toHaveAttribute("data-shot", "6", {
    timeout: 60000,
  });
  await expect(p.getByRole("button", { name: "Find or act" })).toBeVisible({
    timeout: 20000,
  });
  await pause(1200);
  endIntro = (Date.now() - start) / 1000;
  caption(
    "Preview    /    Three requests share 20 blankets. Inspecting possible matches reserves nothing.",
  );
  await p
    .locator(".cloth")
    .evaluate((el) => el.scrollIntoView({ behavior: "smooth" }));
  await pause(2300);
  await p.locator(".cloth-need").first().click();
  await pause(2050);
  await p.locator(".source-link").first().click();
  await expect(p.getByRole("dialog")).toContainText("Deliver to");
  await pause(1250);
  await p.keyboard.press("Escape");
  caption(
    "Volunteer    /    Inspect the bundle for Site A. The blankets are still available.",
  );
  await sign("volA");
  await pause(950);
  await p.screenshot({ path: output + "/bundle-3d.png" });
  await p.locator('[data-slot="Bundle"]').click();
  await pause(1500);
  caption("Asha claims 12 blankets and confirms collection online.");
  await click("Claim pickup");
  await pause(1000);
  await click("Confirm collection");
  await expect(
    p.getByRole("button", { name: "Report delivery" }),
  ).toBeVisible();
  await p.evaluate(() => scrollTo(0, 0));
  await pause(1300);
  caption(
    "Site A    /    The receiving room closes. All 12 blankets stay with Asha.",
  );
  await sign("siteA");
  await click("Manage needs");
  await click("Amend need");
  await p.getByLabel("Target quantity").fill("0");
  await p.getByLabel("Reason").fill("Receiving room closed");
  await click("Review changes");
  await pause(950);
  await click("Confirm changes");
  caption(
    "Coordinator    /    The solid thread still leads to Site A. Proposing Site B holds no capacity.",
  );
  await sign("coord");
  await p.screenshot({ path: output + "/coordinator.png" });
  await pause(980);
  await click("Review destination");
  await click("Propose destination");
  await p.getByRole("radio", { name: /Site B/ }).check();
  await p.getByLabel("Reason").fill("Site A has closed its receiving room.");
  await click("Review proposal");
  await pause(1200);
  await click("Send proposal");
  caption(
    "Volunteer    /    Compare the two threads. Only acceptance moves the commitment.",
  );
  await sign("volA");
  await pause(1200);
  await click("Proposed · Site B");
  await pause(1200);
  await expect(p.locator(".art canvas")).toBeInViewport({ ratio: 1 });
  await p.screenshot({ path: output + "/fork-3d.png" });
  await click("Accept destination");
  await p.evaluate(() => scrollTo(0, 0));
  await pause(1600);
  cut = (Date.now() - start) / 1000;
  const v = await phone.newPage();
  caption(
    "390 × 844    /    With no connection the delivery report stays on this device.",
  );
  await sign("volA", v);
  await v.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await pause(780);
  await phone.setOffline(true);
  await v.getByRole("button", { name: "Report delivery" }).tap();
  await expect(v.getByText("Saved on this device")).toBeVisible();
  await v.evaluate(() => scrollTo(0, 0));
  await pause(1900);
  await v.reload();
  await expect(v.getByText("Saved on this device")).toBeVisible();
  await pause(1750);
  caption(
    "Back online    /    The server records the report. Site B still has to confirm the count.",
  );
  await phone.setOffline(false);
  await expect(v.getByText(/Report received/).first()).toBeVisible({
    timeout: 16000,
  });
  await pause(1900);
  back = (Date.now() - start) / 1000;
  await phone.close();
  phoneSource = await v.video()!.path();
  caption("Site B    /    Receiving staff count the blankets at the door.");
  await sign("siteB");
  await p.screenshot({ path: output + "/receiving.png" });
  await pause(1300);
  await click("Review arrival");
  await click("Confirm receipt");
  await p.getByRole("checkbox").check();
  // Measure only submissions after a real acknowledgement in this rehearsal.
  await p.evaluate(() => {
    const stage = document.querySelector<HTMLElement>(".atlas-stage")!;
    stage.querySelector("canvas")!.dataset.trace = "1";
    const frames: unknown[] = [];
    Object.assign(window, { receiptFrames: frames });
    document.addEventListener("clothframe", (event) => {
      if (stage.dataset.finalStitch !== "1") return;
      const { calls, triangles, dpr, adaptive } = (event as CustomEvent).detail;
      frames.push({ at: performance.now(), calls, triangles, dpr, adaptive });
    });
  });
  await pause(1150);
  caption(
    "Receipt acknowledged    /    The last stitch closes. Site B has received 12 blankets.",
  );
  await click("Confirm receipt");
  await expect(p.locator(".atlas-stage")).toHaveAttribute(
    "data-final-stitch",
    "1",
  );
  await p.evaluate(() => scrollTo(0, 0));
  await pause(2600);
  await p.screenshot({ path: output + "/received-3d.png" });
  await pause(500);
  const samples = await p.evaluate(
    () => (window as Window & { receiptFrames?: unknown[] }).receiptFrames,
  );
  expect(samples!.length).toBeGreaterThan(1);
  writeFileSync(
    output + "/receipt-frames.json",
    JSON.stringify(samples) + "\n",
  );
  const b = await (await p.request.get(url + "/api/v1/board")).json();
  expect(b.missions[0].state).toBe("DELIVERED");
  expect(b.needs[0].fulfilledQty).toBe(12);
  const { reconcile } = await import("./data");
  const result = await reconcile();
  console.log("Walkthrough reconciliation", result);
  expect(result.discrepancies).toEqual([]);
}
try {
  p.setDefaultTimeout(18000);
  await record();
  await ctx.close();
  const path = await p.video()!.path();
  const encode = [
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
  ];
  const ffmpeg = (args: string[]) =>
    execFileSync(
      process.env.FFMPEG || "ffmpeg",
      ["-hide_banner", "-loglevel", "error", "-y", ...args],
      { stdio: "inherit" },
    );
  ffmpeg([
    "-i",
    path,
    "-t",
    String(endIntro),
    ...encode,
    output + "/intro.mp4",
  ]);
  const filters = ["pad=1280:902:0:0:color=0x111923"];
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
      22,
      "white",
      "between(t," +
        (i === 0 ? 0 : t) +
        "," +
        (captions[i + 1]?.t || 300) +
        ")",
    ),
  );
  const composite =
    "[1:v]scale=-2:800,pad=1280:800:(ow-iw)/2:0:color=0x111923,setpts=PTS-STARTPTS+" +
    cut +
    "/TB[phone];[0:v][phone]overlay=enable='between(t," +
    cut +
    "," +
    back +
    ")'," +
    filters.join(",");
  ffmpeg([
    "-i",
    path,
    "-i",
    phoneSource,
    "-filter_complex",
    composite,
    ...encode,
    output + "/walkthrough.mp4",
  ]);
  console.log(
    "Intro ends, mobile starts, desktop resumes (seconds)",
    endIntro,
    cut,
    back,
  );
  console.log("Local browser walkthrough saved");
} finally {
  await browser.close();
  const name = process.env.TABLE_NAME!;
  if (/^WarmRelayTestUI[a-f0-9-]{36}$/.test(name))
    await db().send(new DeleteTableCommand({ TableName: name }));
}
process.exit(0);
