import { build } from "esbuild";
import { chromium, expect } from "@playwright/test";
import { readdirSync } from "node:fs";
// Development React exercises effect replay. Serve compiled JS in the same
// loopback origin as the production shell. No mutation traffic is allowed.
const {
  outputFiles: [js],
} = await build({
  entryPoints: ["apps/web/main.tsx"],
  bundle: true,
  format: "esm",
  jsx: "automatic",
  write: false,
  define: { "process.env.NODE_ENV": '"development"' },
  plugins: [
    {
      name: "styles-are-in-the-shell",
      setup(b) {
        b.onResolve({ filter: /\.css$/ }, (args) => ({
          path: args.path,
          namespace: "ignored",
        }));
        b.onLoad({ filter: /.*/, namespace: "ignored" }, () => ({
          contents: "",
          loader: "js",
        }));
      },
    },
  ],
});
const glb = readdirSync("dist/assets").find((n) => n.endsWith(".glb"));
const browser = await chromium.launch();
try {
  const page = await browser.newPage({
    baseURL: "http://127.0.0.1:5175",
    serviceWorkers: "block",
    viewport: { width: 1024, height: 768 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/assets/index-*.js", (r) =>
    r.fulfill({ contentType: "text/javascript", body: js.text }),
  );
  await page.route("**/art/loom.glb", (r) =>
    r.continue({ url: "http://127.0.0.1:5175/assets/" + glb }),
  );
  await page.route("**/api/**", (r) =>
    r.request().method() === "GET" ? r.continue() : r.abort(),
  );
  await page.goto("/");
  const stage = page.locator(".atlas-stage");
  await expect(stage).toHaveAttribute("data-graphics", "ready", {
    timeout: 20000,
  });
  await page.getByRole("button", { name: "Skip intro" }).click();
  for (let i = 0; i < 3; i++) {
    await page.locator("[data-slot=Site0]").focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
  for (const quality of ["Flat", "Balanced"]) {
    await page.getByRole("button", { name: "Experience settings" }).click();
    await page.getByRole("button", { name: quality, exact: true }).click();
    await page.keyboard.press("Escape");
    await expect(stage).toHaveAttribute(
      "data-graphics",
      quality === "Flat" ? "flat" : "ready",
      { timeout: 20000 },
    );
    await expect(page.locator("canvas")).toHaveCount(
      quality === "Flat" ? 0 : 1,
    );
  }
  expect(errors).toEqual([]);
  console.log(
    "Development React StrictMode, three keyboard focus cycles and Flat → Balanced remount passed. One final canvas, zero page errors.",
  );
} finally {
  await browser.close();
}
