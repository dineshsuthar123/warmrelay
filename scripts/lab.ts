import { chromium } from "@playwright/test";
const browser = await chromium.launch();
try {
  console.log(
    "Chromium",
    browser.version(),
    "390x844 local preview, five fresh contexts, no CPU or network throttling",
  );
  const targets = [
    ["#17251f", "#f7f4ee"],
    ["#55645b", "#fffdf9"],
    ["#fffdf9", "#a33d24"],
    ["#28664b", "#fffdf9"],
    ["#814608", "#fbedd2"],
    ["#848b81", "#fffdf9"],
    ["#788078", "#ffffff"],
    ["#1d4ed8", "#f7f4ee"],
  ];
  function light(color: string) {
    const c = [1, 3, 5]
      .map((i) => parseInt(color.slice(i, i + 2), 16) / 255)
      .map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
    return c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
  }
  for (const [a, b] of targets) {
    const x = light(a) + 0.05,
      y = light(b) + 0.05;
    console.log("contrast", a, b, (Math.max(x, y) / Math.min(x, y)).toFixed(2));
  }
  for (let i = 0; i < 5; i++) {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
    });
    await page.addInitScript(() => {
      let shifts = 0;
      new PerformanceObserver((list) => {
        for (const e of list.getEntries() as any[])
          if (!e.hadRecentInput) shifts += e.value;
        document.documentElement.dataset.shifts = String(shifts);
      }).observe({ type: "layout-shift", buffered: true });
    });
    await page.goto("http://127.0.0.1:5173/");
    await page.locator(".task").first().waitFor({ timeout: 8000 });
    const first = await page.evaluate(() => Math.round(performance.now()));
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(1000);
    console.log(
      "First task visible ms",
      first,
      "unexpected shift sum through next second",
      await page.evaluate(() =>
        Number(document.documentElement.dataset.shifts || 0),
      ),
    );
    await page.close();
  }
} finally {
  await browser.close();
}
