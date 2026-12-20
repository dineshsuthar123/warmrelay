import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { handle } from "./index.ts";
import { handler } from "../maintenance/index.ts";

if (
  process.env.AWS_LAMBDA_FUNCTION_NAME ||
  process.env.DYNAMODB_ENDPOINT !== "http://127.0.0.1:8000"
)
  throw Error("Local only");
const sessions = new Map<string, string>();
const accounts = {
  coord: "Mira · Coordinator",
  volA: "Asha · Volunteer A",
  volB: "Ravi · Volunteer B",
  siteA: "Leela · Site A",
  siteB: "Kabir · Site B",
};
const practice = process.env.TABLE_NAME?.match(
  /^WarmRelay-demo-practice-(51(?:7[5-9]|[89]\d))$/,
)?.[1];
const port = practice
    ? Number(practice)
    : process.env.TABLE_NAME?.startsWith("WarmRelayTest")
      ? 5174
      : 5173,
  cookie = "wr" + port,
  host = "127.0.0.1:" + port,
  origin = "http://" + host;
const types: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".glb": "model/gltf-binary",
  ".webp": "image/webp",
};
createServer(async (req, res) => {
  const { headers, method = "GET" } = req;
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  );
  function json(status: number, body: unknown) {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(body));
  }
  try {
    if (
      headers.host !== host ||
      (headers.origin && headers.origin !== origin) ||
      (method !== "GET" && headers.origin !== origin)
    )
      return json(403, { code: "FORBIDDEN" });
    const url = new URL(req.url!, origin),
      path = url.pathname;
    const sid =
      headers.cookie
        ?.split(/;\s*/)
        .find((value) => value.startsWith(cookie + "="))
        ?.slice(cookie.length + 1) || "";
    let data = "";
    for await (const chunk of req) {
      data += chunk;
      if (data.length > 16384) return json(413, { code: "TOO_LARGE" });
    }
    if (path === "/__local") {
      if (method === "POST") {
        const alias = new URLSearchParams(data).get("actor") || "";
        if (alias && !Object.hasOwn(accounts, alias))
          return json(400, { code: "INVALID_ACTOR" });
        sessions.delete(sid);
        const token = randomUUID();
        if (alias) sessions.set(token, alias);
        res.writeHead(303, {
          "Set-Cookie":
            cookie +
            "=" +
            (alias ? token : "") +
            "; Path=/; SameSite=Strict; HttpOnly",
          Location: "/",
        });
        res.end();
        return;
      }
      res.setHeader("Content-Type", types[".html"]);
      res.end(
        `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Local accounts · WarmRelay</title>
        <style>
          body{font:16px/1.5 system-ui;color:#183029;background:#f6f3ec;margin:5vh auto;padding:16px;max-width:430px}
          main{border-radius:18px;overflow:hidden;background:#fffefa;border:1px solid #dfdfd4}
          header{background:#193b32;color:#fffefa;padding:22px}
          h1{display:flex;align-items:center;gap:10px;margin:0 0 6px;font-size:24px;letter-spacing:-1px}
          small{color:#ffcd94;font-weight:600}
          form{padding:20px}
          p{margin:0 0 16px;color:#53645c;font-size:14px}
          button{display:flex;align-items:center;justify-content:space-between;width:100%;text-align:left;border-radius:10px;border:1px solid #b4b7b2;color:inherit;background:transparent;padding:12px 14px;margin:10px 0;font:inherit;font-weight:600;cursor:pointer}
          button::after{content:"→";color:#a63e25}
          button:hover{background:#f8e7dc}
          button:focus-visible{outline:3px solid #1d4ed8;outline-offset:2px}
          button:last-child{border:none;color:#a63e25;margin:0}
        </style>
        <main><header><h1><img src="/mark.svg" width="34" height="34" alt="">WarmRelay</h1>
        <small>Local test accounts · Fictional data${practice ? " · Practice " + port : ""}</small></header>
        <form method="post"><p>Choose a role for the Delhi winter drive. Use separate browser profiles to try two roles at once.</p>${Object.entries(
          accounts,
        )
          .map(
            ([id, name]) =>
              '<button name="actor" value="' + id + '">' + name + "</button>",
          )
          .join(
            "",
          )}<button name="actor" value="">Sign out and preview</button></form></main></html>`,
      );
      return;
    }
    if (path === "/auth.json")
      return json(200, { login: "/__local", session: sessions.has(sid) });
    if (path.startsWith("/api/")) {
      let body;
      try {
        body = data ? JSON.parse(data) : undefined;
      } catch {
        return json(400, { code: "INVALID_JSON" });
      }
      // A cookie can switch accounts in a second tab during a retry. An
      // expected identity may only restrict the server's session authority.
      const expected = headers["x-expected-actor"];
      if (expected && expected !== "demo/" + sessions.get(sid))
        return json(401, {
          code: "LOGIN",
          detail: "Sign in with the original account.",
        });
      const response = await handle({
        path,
        method,
        subject: sessions.get(sid),
        body,
        key: headers["idempotency-key"] as string,
        query: Object.fromEntries(url.searchParams),
      });
      return json(response.status, response.body);
    }
    const file = resolve("dist", "." + (path === "/" ? "/index.html" : path));
    if (!file.startsWith(resolve("dist") + sep) || !types[extname(file)])
      return json(404, { code: "NOT_FOUND" });
    const bytes = await readFile(file);
    // Only the static build is safe for shell revalidation. All other
    // responses, including errors and account routes, retain no-store.
    if (method === "GET" && !url.search)
      res.setHeader("Cache-Control", "no-cache, max-age=0, must-revalidate");
    res.setHeader("Content-Type", types[extname(file)]);
    res.end(bytes);
  } catch {
    json(503, {
      code: "SERVICE_TEMPORARILY_UNAVAILABLE",
      detail: "Could not reach the local service.",
    });
  }
}).listen(port, "127.0.0.1", () =>
  console.log(
    "WarmRelay at " + origin + " | local accounts " + origin + "/__local",
  ),
);
setInterval(
  () => void handler().catch(() => console.warn("Maintenance unavailable")),
  60000,
).unref();
