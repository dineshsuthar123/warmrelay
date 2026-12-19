// Local Chromium test of the SPA with the template's CSP. Block all external
// network calls. No Cognito identities, JWT signatures or AWS resources here.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { chromium } from "@playwright/test";
const origin = "http://127.0.0.1:5173";
const id = "warmrelay-local-test";
const region = "ap-south-1";
const domain = "https://" + id + ".auth." + region + ".amazoncognito.com";
const authority = "https://cognito-idp." + region + ".amazonaws.com/test";
const clientId = "synthetic-public-client";
const file = await readFile(
  new URL("./template.yaml", import.meta.url),
  "utf8",
);
const csp = file
  .split("ContentSecurityPolicy: !Sub >-")[1]
  .split("\n  Distribution:")[0]
  .trim()
  .replaceAll("${AWS::Region}", region)
  .replaceAll("${LoginDomain}", id)
  .replaceAll("${AWS::URLSuffix}", "amazonaws.com")
  .replace(/\s+/g, " ");
const browser = await chromium.launch();
const context = await browser.newContext({
  serviceWorkers: "block",
  reducedMotion: "reduce",
  viewport: { width: 1440, height: 900 },
});
const page = await context.newPage();
const unexpected = [];
let authorize, token;
const headers = {
  "access-control-allow-origin": origin,
  "access-control-allow-credentials": "true",
};
await context.route("**/*", async (route) => {
  const req = route.request();
  const url = new URL(req.url());
  if (url.origin === origin) {
    if (url.pathname === "/auth.json")
      return route.fulfill({ json: { clientId, domain, authority } });
    if (url.pathname === "/") {
      const response = await route.fetch();
      return route.fulfill({
        response,
        headers: { ...response.headers(), "content-security-policy": csp },
      });
    }
    return route.continue();
  }
  if (url.href === authority + "/.well-known/openid-configuration") {
    return route.fulfill({
      headers,
      json: {
        issuer: authority,
        authorization_endpoint: domain + "/oauth2/authorize",
        token_endpoint: domain + "/oauth2/token",
      },
    });
  }
  if (url.origin === domain && url.pathname === "/oauth2/authorize") {
    authorize = url.searchParams;
    const callback = new URL(origin + "/");
    callback.searchParams.set("code", "rejected-local-test-code");
    callback.searchParams.set("state", authorize.get("state"));
    // Start a fresh navigation to let Playwright apply the deployment CSP to
    // the callback too. HTTP redirects skip routing for subsequent requests.
    return route.fulfill({
      contentType: "text/html",
      body:
        '<meta http-equiv="refresh" content="0;url=' +
        callback.href.replaceAll("&", "&amp;") +
        '">',
    });
  }
  if (
    url.origin === domain &&
    url.pathname === "/oauth2/token" &&
    req.method() === "POST"
  ) {
    token = new URLSearchParams(req.postData());
    return route.fulfill({
      status: 400,
      headers,
      json: { error: "invalid_grant" },
    });
  }
  unexpected.push(url.origin + url.pathname);
  return route.abort();
});
try {
  await page.goto(origin);
  await page
    .getByRole("button", { name: "Sign in", exact: true })
    .first()
    .click({ timeout: 10000 });
  await page
    .getByRole("heading", { name: "Sign in to continue" })
    .waitFor({ timeout: 10000 });
  assert.deepEqual(unexpected, []);
  assert.equal(authorize.get("client_id"), clientId);
  assert.equal(authorize.get("response_type"), "code");
  assert.equal(authorize.get("scope"), "openid warmrelay/access");
  assert.equal(authorize.get("code_challenge_method"), "S256");
  assert.ok(authorize.get("state"));
  assert.equal(authorize.get("redirect_uri"), origin + "/");
  assert.equal(token.get("grant_type"), "authorization_code");
  assert.equal(token.get("client_id"), clientId);
  assert.equal(token.get("code"), "rejected-local-test-code");
  assert.equal(token.has("client_secret"), false);
  assert.equal(
    createHash("sha256").update(token.get("code_verifier")).digest("base64url"),
    authorize.get("code_challenge"),
  );
  assert.equal(page.url(), origin + "/");
  console.log(
    "PASS Local Chromium, simulated OAuth endpoints. Template CSP, PKCE S256, rejected exchange, URL cleanup and sign-in recovery.",
  );
} finally {
  await browser.close();
}
