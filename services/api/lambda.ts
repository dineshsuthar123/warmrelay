import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";
import { handle } from "./index.ts";

type Event = APIGatewayProxyEventV2WithJWTAuthorizer;

// API Gateway verifies the JWT signature and expiry before this integration.
// No caller-controlled header (including Authorization) is parsed for identity.
function subjectFromGateway(event: Event) {
  const jwt = event.requestContext.authorizer?.jwt;
  const claims = jwt?.claims;
  if (
    !process.env.ISSUER ||
    !process.env.CLIENT_ID ||
    !claims ||
    claims.iss !== process.env.ISSUER ||
    claims.client_id !== process.env.CLIENT_ID ||
    claims.token_use !== "access" ||
    !jwt.scopes?.includes("warmrelay/access") ||
    typeof claims.sub !== "string" ||
    !(Number(claims.exp) * 1000 > Date.now())
  )
    return;
  return claims.sub;
}

export async function handler(event: Event) {
  const {
    requestId,
    http: { method },
  } = event.requestContext;
  const path = event.rawPath;
  const respond = (statusCode: number, payload: unknown) => ({
    statusCode,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
      "x-request-id": requestId,
    },
    body: JSON.stringify(payload),
  });
  const unavailable = () =>
    respond(503, {
      code: "SERVICE_TEMPORARILY_UNAVAILABLE",
      detail:
        "Unable to confirm this request. Retry with the same operation key.",
      requestId,
      retryable: true,
    });
  if (
    process.env.DYNAMODB_ENDPOINT ||
    process.env.AWS_ENDPOINT_URL ||
    process.env.AWS_ENDPOINT_URL_DYNAMODB
  )
    return unavailable();
  const preview = path === "/api/v1/public/demo" && method === "GET";
  const subject = preview ? undefined : subjectFromGateway(event);
  if (!preview && !subject) {
    return respond(401, {
      code: "UNAUTHORIZED",
      detail: "Sign in to continue.",
      requestId,
    });
  }

  let body: unknown;
  if (event.body != null) {
    if (event.body.length > 32768 || event.isBase64Encoded) {
      return respond(400, {
        code: "INVALID_BODY",
        detail: "Send a small JSON request.",
        requestId,
      });
    }
    try {
      body = JSON.parse(event.body);
    } catch {
      return respond(400, {
        code: "INVALID_JSON",
        detail: "Send a valid JSON request.",
        requestId,
      });
    }
  }
  try {
    const response = await handle({
      method,
      path,
      subject,
      key: event.headers["idempotency-key"],
      body,
      query: event.queryStringParameters,
      requestId,
    });
    return respond(response.status, response.body);
  } catch {
    console.error(JSON.stringify({ requestId, outcome: "UNHANDLED_ERROR" }));
    return unavailable();
  }
}
