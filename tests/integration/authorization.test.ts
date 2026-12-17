import { afterEach, beforeEach, test, expect, vi } from "vitest";
import { handler } from "../../services/api/lambda";

// Simulated API Gateway event, deliberately malformed JSON. The Lambda must
// reject bad credentials BEFORE parsing the body. No remote API calls or
// signature validation are exercised here.
const client = "local-audience",
  issuer = "https://example.invalid/cognito";
const claims = {
  iss: issuer,
  client_id: client,
  token_use: "access",
  sub: "coord",
  exp: Math.floor(Date.now() / 1000) + 600,
};
function invoke(
  overrides?: Record<string, unknown>,
  scopes = ["warmrelay/access"],
) {
  const authorizer = overrides
    ? { jwt: { claims: { ...claims, ...overrides }, scopes } }
    : undefined;
  return handler({
    rawPath: "/api/v1/missions",
    headers: {
      "x-local-user": "coord",
      "x-demo": "true",
      authorization: "Bearer invalid",
    },
    requestContext: { requestId: "test", http: { method: "POST" }, authorizer },
    body: "{broken",
  } as unknown as Parameters<typeof handler>[0]);
}
beforeEach(() => {
  vi.stubEnv("ISSUER", issuer);
  vi.stubEnv("CLIENT_ID", client);
  vi.stubEnv("DYNAMODB_ENDPOINT", undefined);
  vi.stubEnv("AWS_ENDPOINT_URL", undefined);
  vi.stubEnv("AWS_ENDPOINT_URL_DYNAMODB", undefined);
});
afterEach(() => vi.unstubAllEnvs());

test("role headers, absent identity, ID token, wrong issuer/client, missing scope and expired access tokens fail closed", async () => {
  for (const overrides of [
    undefined,
    { iss: "https://other.invalid" },
    { client_id: "unrelated" },
    { token_use: "id" },
    { exp: claims.exp - 605 },
    { sub: undefined },
  ]) {
    const result = await invoke(overrides);
    expect(result.statusCode).toBe(401);
    expect(result.headers["cache-control"]).toBe("private, no-store");
    expect(result.headers["content-type"]).toContain("application/json");
    expect(JSON.parse(result.body)).toMatchObject({
      code: "UNAUTHORIZED",
      requestId: "test",
    });
  }
  expect((await invoke({}, ["openid"])).statusCode).toBe(401);
  expect((await invoke({})).statusCode).toBe(400);
});

test("Lambda refuses developer endpoint overrides even with an otherwise authorized identity", async () => {
  for (const variable of [
    "DYNAMODB_ENDPOINT",
    "AWS_ENDPOINT_URL",
    "AWS_ENDPOINT_URL_DYNAMODB",
  ]) {
    vi.stubEnv(variable, "http://127.0.0.1:8000");
    expect((await invoke({})).statusCode).toBe(503);
    vi.stubEnv(variable, undefined);
  }
});
