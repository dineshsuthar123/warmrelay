import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { extname } from "node:path";
import { emitKeypressEvents, type Key } from "node:readline";
import { stdin, stderr } from "node:process";
import {
  AdminCreateUserCommand,
  AdminSetUserPasswordCommand,
  CognitoIdentityProviderClient,
  DescribeUserPoolCommand,
  ListUsersCommand,
} from "@aws-sdk/client-cognito-identity-provider";
import { DescribeTableCommand } from "@aws-sdk/client-dynamodb";
import { QueryCommand } from "@aws-sdk/lib-dynamodb";
import { db, key, table } from "../services/api/store";
import { reconcile, seed } from "../scripts/data";

const region = "ap-south-1";
const [, , action, stack] = process.argv;
if (action === "preflight") {
  const { assets, shell } = await inspectFiles();
  console.log(
    "Web build allowlist checked",
    assets.length,
    "hashed assets and",
    shell.length,
    "shell files",
  );
  process.exit(0);
}
if (
  !/^warmrelay-demo(?:-[a-z0-9-]+)?$/.test(stack) ||
  !["provision", "publish", "verify", "reconcile"].includes(action)
) {
  throw Error(
    "Expected provision, publish, verify or reconcile followed by a warmrelay-demo stack name.",
  );
}
if (
  process.env.DYNAMODB_ENDPOINT ||
  Object.keys(process.env).some((k) => k.startsWith("AWS_ENDPOINT_URL"))
) {
  throw Error("Use a clean shell without local AWS endpoints.");
}
process.env.AWS_REGION = region;
process.env.AWS_IGNORE_CONFIGURED_ENDPOINT_URLS = "true";

function aws(args: string[], input?: string) {
  return execFileSync(
    "aws",
    ["--region", region, "--no-cli-pager", "--output", "json", ...args],
    { encoding: "utf8", input, windowsHide: true },
  );
}

const deployment = JSON.parse(
  aws(["cloudformation", "describe-stacks", "--stack-name", stack]),
).Stacks[0];
type Output = { OutputKey: string; OutputValue: string };
const out: Record<string, string> = Object.fromEntries(
  deployment.Outputs.map((entry: Output) => [
    entry.OutputKey,
    entry.OutputValue,
  ]),
);
const account = deployment.StackId.split(":")[4];
if (
  !["CREATE_COMPLETE", "UPDATE_COMPLETE"].includes(deployment.StackStatus) ||
  !/^[a-z0-9]{8,16}$/.test(out.ApiId) ||
  out.Region !== region ||
  out.DemoTable !== "warmrelay-demo-" + out.ApiId ||
  !out.DemoPool.startsWith(region + "_") ||
  out.Issuer !==
    "https://cognito-idp." + region + ".amazonaws.com/" + out.DemoPool ||
  out.Login !==
    "https://warmrelay-" +
      out.ApiId +
      ".auth." +
      region +
      ".amazoncognito.com" ||
  !/^https:\/\/[a-z0-9]+\.cloudfront\.net$/.test(out.Origin) ||
  !/^[a-z0-9-]+$/.test(out.Bucket) ||
  !out.ClientId
) {
  throw Error("A completed isolated WarmRelay demo stack is required.");
}
process.env.ORG_ID = "demo";
process.env.TABLE_NAME = out.DemoTable;
const auth = {
  authority: out.Issuer,
  clientId: out.ClientId,
  domain: out.Login,
};

async function assertDemoTable() {
  const { Table } = await db().send(
    new DescribeTableCommand({ TableName: table() }),
  );
  if (
    Table?.TableArn !==
    "arn:aws:dynamodb:" + region + ":" + account + ":table/" + out.DemoTable
  )
    throw Error("Check CLI and SDK account selection.");
}

// Secrets enter only through a hidden terminal prompt. No secrets in argv, files, or logs.
async function readSecret(username: string): Promise<string> {
  if (!stdin.isTTY || !stderr.isTTY)
    throw Error("Run provisioning from a private interactive terminal.");
  stderr.write(
    "Paste a unique password for " + username + " and press Enter (hidden) ",
  );
  emitKeypressEvents(stdin);
  stdin.setRawMode(true);
  stdin.resume();
  try {
    return await new Promise<string>((resolve, reject) => {
      let value = "";
      function read(chunk: string, k: Key) {
        if ((k.ctrl && k.name === "c") || k.name === "escape") {
          stdin.off("keypress", read);
          reject(Error("Provisioning cancelled."));
        } else if (k.name === "enter" || k.name === "return") {
          stdin.off("keypress", read);
          resolve(value);
        } else if (k.name === "backspace") value = value.slice(0, -1);
        else if (chunk && /^[!-~]+$/.test(chunk)) value += chunk;
      }
      stdin.on("keypress", read);
    });
  } finally {
    stdin.setRawMode(false);
    stdin.pause();
    stderr.write("\n");
  }
}

async function provision() {
  const UserPoolId = out.DemoPool;
  const cognito = new CognitoIdentityProviderClient({ region });
  await assertDemoTable();
  const { UserPool } = await cognito.send(
    new DescribeUserPoolCommand({ UserPoolId }),
  );
  if (
    UserPool?.Arn !==
      "arn:aws:cognito-idp:" +
        region +
        ":" +
        account +
        ":userpool/" +
        UserPoolId ||
    UserPool.UserPoolTags?.Environment !== "warmrelay-demo" ||
    !UserPool.AdminCreateUserConfig?.AllowAdminCreateUserOnly
  ) {
    throw Error("Expected a dedicated admin-only demo pool in this stack.");
  }
  const { Items } = await db().send(
    new QueryCommand({
      TableName: table(),
      Limit: 1,
      ConsistentRead: true,
      KeyConditionExpression: "PK = :pk",
      ExpressionAttributeValues: { ":pk": key("").PK },
    }),
  );
  const { Users } = await cognito.send(
    new ListUsersCommand({ UserPoolId, Limit: 1 }),
  );
  if (Users?.length || Items?.length)
    throw Error("This demo is populated. Use a fresh stack.");
  const passwords = new Map<string, string>();
  for (const alias of ["coord", "volA", "volB", "siteA", "siteB"]) {
    const password = await readSecret("wr-" + alias.toLowerCase());
    if (
      password.length < 16 ||
      password.length > 128 ||
      !/[A-Z]/.test(password) ||
      !/[a-z]/.test(password) ||
      !/[0-9]/.test(password) ||
      !/[!@#$%^&*]/.test(password) ||
      [...passwords.values()].includes(password)
    )
      throw Error(
        "Use a different 16–128 character password with lowercase, uppercase, digit and one of !@#$%^&* for each account.",
      );
    passwords.set(alias, password);
  }
  const subjects: Record<string, string> = {};
  for (const [alias, Password] of passwords) {
    const Username = "wr-" + alias.toLowerCase();
    const { User } = await cognito.send(
      new AdminCreateUserCommand({
        UserPoolId,
        Username,
        MessageAction: "SUPPRESS",
        TemporaryPassword: "Q8q!" + randomBytes(24).toString("hex"),
      }),
    );
    const sub = User?.Attributes?.find((a) => a.Name === "sub")?.Value;
    if (!sub)
      throw Error("No Cognito subject. Stop and inspect this demo stack.");
    await cognito.send(
      new AdminSetUserPasswordCommand({
        UserPoolId,
        Username,
        Password,
        Permanent: true,
      }),
    );
    subjects[alias] = sub;
  }
  passwords.clear();
  console.log(await seed(subjects));
}

const types: Record<string, string> = {
  ".css": "text/css",
  ".js": "text/javascript",
  ".html": "text/html",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".svg": "image/svg+xml",
  ".glb": "model/gltf-binary",
  ".webp": "image/webp",
  ".txt": "text/plain; charset=utf-8",
  ".webmanifest": "application/manifest+json",
};
function upload(
  name: string,
  contentType: string,
  immutable: boolean,
  body?: string,
) {
  aws(
    [
      "s3",
      "cp",
      body === undefined ? "dist/" + name : "-",
      "s3://" + out.Bucket + "/" + name,
      "--only-show-errors",
      "--content-type",
      contentType,
      "--cache-control",
      immutable
        ? "public,max-age=31536000,immutable"
        : "no-cache, max-age=0, must-revalidate",
    ],
    body,
  );
}

async function inspectFiles() {
  const files = await readdir("dist", { recursive: true, withFileTypes: true });
  const assets: string[] = [],
    shell: string[] = [];
  for (const entry of files) {
    if (entry.isDirectory()) continue;
    const path = entry.parentPath.replaceAll("\\", "/").replace(/^dist\/?/, "");
    const name = path ? path + "/" + entry.name : entry.name;
    const immutable = /^assets\/[\w.-]+-[\w-]{8,}\.(?:css|js|woff2?|svg|glb|webp)$/.test(
      name,
    );
    if (
      !entry.isFile() ||
      (!immutable &&
        ![
          "index.html",
          "sw.js",
          "mark.svg",
          "manifest.webmanifest",
          "licenses.txt",
        ].includes(name))
    )
      throw Error("Unexpected build file " + name);
    const contents = await readFile("dist/" + name, "utf8");
    if (
      /\/__local|DYNAMODB_ENDPOINT|AWS_SECRET_ACCESS_KEY|AKIA[A-Z0-9]{16}|-----BEGIN (?:RSA )?PRIVATE KEY-----/.test(
        contents,
      )
    ) {
      throw Error("Unsafe build input " + name);
    }
    (immutable ? assets : shell).push(name);
  }
  if (
    !assets.length ||
    !["index.html", "sw.js", "mark.svg"].every((name) => shell.includes(name))
  )
    throw Error("Incomplete dist. Run npm run build first.");
  return { assets, shell };
}

async function publish() {
  const { assets, shell } = await inspectFiles();
  for (const name of assets) upload(name, types[extname(name)], true);
  upload("auth.json", "application/json", false, JSON.stringify(auth));
  for (const name of shell.filter((n) => n !== "index.html"))
    upload(name, types[extname(name)], false);
  upload("index.html", "text/html", false);
  console.log("Published " + out.Origin);
}

async function verify() {
  const get = async (path: string, status: number, type: string) => {
    const response = await fetch(out.Origin + path, {
      redirect: "error",
      signal: AbortSignal.timeout(20000),
    });
    if (
      response.status !== status ||
      !response.headers.get("content-type")?.includes(type)
    )
      throw Error("Check " + path + " (" + response.status + ")");
    return response;
  };
  const root = await get("/", 200, "text/html");
  if (
    !root.headers
      .get("content-security-policy")
      ?.includes("frame-ancestors 'none'")
  )
    throw Error("Missing CSP");
  if (
    (await root.text()) !==
    (await (await get("/board", 200, "text/html")).text())
  )
    throw Error("SPA fallback mismatch");
  const config = await (
    await get("/auth.json", 200, "application/json")
  ).json();
  if (JSON.stringify(config) !== JSON.stringify(auth))
    throw Error("Auth metadata mismatch");
  await get("/api/v1/board", 401, "application/json");
  const response = await get("/api/v1/public/demo", 200, "application/json");
  const board = await response.json();
  if (
    board.session?.role !== "public" ||
    board.session.subject ||
    !Array.isArray(board.incidents) ||
    board.incidents.length !== 0 ||
    !response.headers.get("cache-control")?.includes("no-store") ||
    /"(volunteerSubject|notes|password|access_token|review|actorSubject|confirmationEventId|evidenceId)"\s*:/.test(
      JSON.stringify(board),
    )
  )
    throw Error("Preview isolation failed");
  const direct = await fetch(
    "https://" + out.Bucket + ".s3." + region + ".amazonaws.com/index.html",
    { redirect: "error", signal: AbortSignal.timeout(20000) },
  );
  if (direct.status !== 403) throw Error("Direct S3 denial check failed");
  console.log(
    "PASS",
    out.Origin,
    "shell, CSP, SPA fallback, auth config, private 401, public projection, S3 403",
  );
}

if (action === "provision") await provision();
if (action === "publish") await publish();
if (action === "verify") await verify();
if (action === "reconcile") {
  await assertDemoTable();
  const report = await reconcile();
  console.log(JSON.stringify(report, null, 2));
  if (report.discrepancies.length) process.exitCode = 1;
}
