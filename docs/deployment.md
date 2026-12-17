# Deploy an isolated AWS sample drive

The target is one Mumbai (`ap-south-1`) stack with synthetic data and an admin-created user pool. The included code does **not** grant access to an AWS account. No live endpoint, credentials or account-specific test result is supplied. Use the commands from the repository root.

## Before spending money

1. Use an authorized sandbox, a short-lived AWS CLI v2 profile, Node 24 and a recent AWS SAM CLI. Use a clean shell without DynamoDB Local, AWS endpoint overrides or credentials from a different account. Configure the same profile for the AWS CLI and SDK, for example with `$env:AWS_PROFILE = "your-sandbox-profile"` in PowerShell. Verify the account privately with `aws sts get-caller-identity`. Do not record the output.
2. Check the account's available credits and service access. Mumbai appears in the AWS endpoint catalogs for [Cognito](https://docs.aws.amazon.com/general/latest/gr/cognito.html), [API Gateway](https://docs.aws.amazon.com/general/latest/gr/apigateway.html), [DynamoDB](https://docs.aws.amazon.com/general/latest/gr/ddb.html) and [S3](https://docs.aws.amazon.com/general/latest/gr/s3.html). CloudFront is global. Check [Lambda Node.js 24](https://docs.aws.amazon.com/lambda/latest/dg/lambda-nodejs.html), Arm support, Scheduler and the ability to create a Cognito prefix domain in the selected account. The operator needs permission to deploy the template resources through CloudFormation, create and pass its scoped IAM roles, upload SAM artifacts and write the web bucket. Provisioning also needs permission to describe the stack, table and user pool, list and create demo users, set their passwords and query and transactionally seed the demo table.
3. Run `aws lambda get-account-settings --region ap-south-1 --query AccountLimit.UnreservedConcurrentExecutions`. For a fresh stack the defaults reserve eight API executions and one maintenance execution. [Lambda keeps 100 unreserved](https://docs.aws.amazon.com/lambda/latest/dg/configuration-concurrency.html), so the default needs at least 109 available. With 102–108, lower `ApiConcurrency` to at most the returned value minus 101 using `--parameter-overrides ApiConcurrency=1` or another fitting value on deploy. With fewer, obtain quota before deployment.
4. Recalculate cost using current rates. If authorized, set a monthly AWS Budget for the sandbox, for example US$10 with actual spend notices at $5 and $8. Select an approved recipient, verify the configured recipients and thresholds in Billing, and confirm delivery or SNS subscription as applicable. [Budget notifications](https://docs.aws.amazon.com/cost-management/latest/userguide/budgets-managing-costs.html) can lag usage. Neither the template nor these alerts caps the bill.

### Cost worksheet

Planning example for four days, checked against the AWS Price List bulk files on 17 December 2026. Rates below use paid tiers even where a free allowance might apply. Thirty thousand API requests cover approximately 40 total foreground tab-hours at a five-second poll plus commands. Verify actual item sizes, traffic, log volume and emitted metric counts during the run.

| Meter and source | Example workload | Approx. USD |
|---|---|---:|
| [HTTP API](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonApiGateway/current/ap-south-1/index.json) and [Scheduler](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AWSEvents/current/ap-south-1/index.json) | 30,000 small requests and 5,760 ticks at $1.05 per million each | 0.04 |
| [Lambda Arm](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AWSLambda/current/ap-south-1/index.json) | 35,760 calls at 256 MiB, 300 ms mean, $0.20 per million plus $0.0000133334 per GB-second | 0.04 |
| [DynamoDB](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonDynamoDB/current/ap-south-1/index.json) | 1M read units, 20k write units including transactional overhead, 0.1 GB-month | 0.19 |
| [CloudFront India](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonCloudFront/current/index.json) and [S3](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonS3/current/ap-south-1/index.json) | 50k HTTPS calls, 2 GB egress, 20k function calls, 2k PUT, 20k GET, 0.1 GB-month | 0.30 |
| [Cognito Lite](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonCognito/current/ap-south-1/index.json) | 5 active users at $0.0055 | 0.03 |
| [CloudWatch](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonCloudWatch/current/ap-south-1/index.json) | 7 custom metrics at $0.30 and 2 alarms at $0.10, allowing a full month, 0.25 GB logs ingested and 0.25 GB-month stored | 2.48 |

Roughly **$3.1** under these assumptions, excluding taxes, support, unrelated account charges, retries beyond the allowance and unusual traffic. Each extra stack incurs separate usage. There is no paid map, NAT gateway or provisioned concurrency. The HTTP API stage allows 20 requests per second with burst 30. A public link can generate more traffic than this worksheet assumes.

## Build and deploy

```powershell
npm ci
npm run typecheck
npm run build
npx tsx infra/ops.ts preflight
node infra/build.mjs
sam validate --lint --template-file infra/template.yaml --region ap-south-1
sam build --template-file infra/template.yaml
sam deploy --template-file .aws-sam/build/template.yaml --region ap-south-1 --stack-name warmrelay-demo --resolve-s3 --capabilities CAPABILITY_IAM --confirm-changeset
```

Review the change set and scope before accepting. `node infra/build.mjs` bundles the API and worker separately, with their locked SDKs. SAM copies the finished `index.cjs` files, so its message about no package.json in each bundle is expected. The API entry point is [lambda.ts](../services/api/lambda.ts). The loopback identity server, seed, reset and test helpers stay outside both bundles. Preflight checks the web output allowlist and common secret and local-login markers. Inspect the files as well.

An additional local check is available before deployment. With the seeded local app running on port 5173 and Playwright Chromium installed, run `node infra/check-pkce.mjs`. This loads the built app with the template CSP, intercepts OAuth endpoints, checks the S256 challenge against the submitted verifier and deliberately rejects the exchange to exercise URL cleanup and recovery. Real Cognito and signed-in AWS tests still require a deployment.

### Provision identities and publish

Prepare five unique password-manager secrets, each 16–128 visible ASCII characters including a lowercase and uppercase letter, digit and one of `!@#$%^&*`. Use a private interactive terminal without screen recording. Start shortly before the walkthrough so the seeded windows remain open.

```powershell
npx tsx infra/ops.ts provision warmrelay-demo
npx tsx infra/ops.ts publish warmrelay-demo
npx tsx infra/ops.ts verify warmrelay-demo
npx tsx infra/ops.ts reconcile warmrelay-demo
```

- `provision` requires the matching, fresh demo stack, an empty organization and an empty admin-only pool. The prompts ask for `wr-coord` (coordinator), then `wr-vola` and `wr-volb` (volunteers), then `wr-sitea` and `wr-siteb` (site staff). [AdminCreateUser](https://docs.aws.amazon.com/cognito-user-identity-pools/latest/APIReference/API_AdminCreateUser.html) suppresses invite delivery. [AdminSetUserPassword](https://docs.aws.amazon.com/cognito-user-identity-pools/latest/APIReference/API_AdminSetUserPassword.html) sets each chosen password. Only Cognito subjects map to memberships. The data seed commits atomically. User creation across Cognito and DynamoDB can fail partway through. If interrupted after creating accounts, preserve the stack for diagnosis and use a fresh isolated one. No shared credentials or public sign-up.
- `publish` obtains non-secret OIDC settings from CloudFormation and writes `auth.json`, hashed assets with one-year immutable caching, a revalidated worker and shell, and finally `index.html`. It prints the actual CloudFront origin. Keep old assets during updates. Redeploy code by rebuilding and repeating SAM deployment, publish and verify, skipping provisioning.
- `verify` makes anonymous HTTP requests to check shell/CSP, SPA fallback, auth metadata, a private JSON 401, public projection and cache headers, and direct S3 object denial. Allow time for domain and distribution propagation. Do the signed-in checks below separately.
- `reconcile` compares authoritative mission records with stock, demand and slots. Run when writes are quiet, since separate consistent queries can span commits. A discrepancy exits nonzero. Preserve the report and investigate before resuming.

## Security and operations

The [template](../infra/template.yaml) uses private S3 REST access with [CloudFront OAC](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-restricting-access-to-s3.html), HTTPS signing and public access blocks. A viewer request function rewrites extensionless frontend routes only. `/api/*` goes to the regional HTTP API with [CachingDisabled](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/using-managed-cache-policies.html) and [AllViewerExceptHostHeader](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/using-managed-origin-request-policies.html) to forward authorization, query and idempotency headers. No cross-origin API access is configured. The regional API endpoint remains addressable and uses the same JWT and membership checks.

Only `GET /api/v1/public/demo` skips JWT authorization. The SPA uses a public code client with [PKCE](https://docs.aws.amazon.com/cognito/latest/developerguide/using-pkce-in-authorization-code.html), exact CloudFront root redirects, 15-minute access and ID tokens, and scopes `openid warmrelay/access`. [API Gateway](https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-jwt-authorizer.html) validates the signature, issuer, audience or client context, expiry and scope. Lambda checks the trusted claims again, requires an access token and reads current server membership. Revoke drive access by disabling membership and advancing its version through authorized administration. Browser sign-out alone cannot recall an issued token.

Monitor the two seven-day log groups under `/warmrelay/<ApiId>/`. Filter by request ID and correlate command, latency, conflict and replay metrics in the `WarmRelay` namespace, dimension `Table`. The API alarm trips at three 5xx responses over five minutes. Check gateway integration, Lambda errors and throttles, then reconcile uncertain operations with the same keys. The release alarm checks two three-minute periods for expiry lag above 180 seconds or missing metrics. Check [Scheduler](https://docs.aws.amazon.com/scheduler/latest/UserGuide/schedule-types.html), worker logs, invocation permissions and table contention. A delayed tick leaves stock reserved. Avoid direct bucket edits. Alarms are console-visible. No external notification destination is provisioned.

### Live checks still required

1. Use a separate stack name such as `warmrelay-demo-qa` throughout the commands above. Open the printed origin in a signed-out browser. Check the read-only label, inspect the network for auth leakage and ensure incorrect API requests remain JSON. Check that private responses have `Cache-Control: private, no-store`, no cached cross-user views and no local account switcher.
2. In isolated browser profiles, sign in as both volunteers, both receiving staff and coordinator. Confirm the PKCE redirect, site restrictions and denial of another actor's commands. Race the two 12-blanket claims and verify the losing response, authoritative counters, winner slot, operation and single reservation event.
3. Use a controlled browser interception to drop a committed response. Retry with the same key, then check state, history and reconciliation. Race online pickup with actual expiry, including a delayed sweep. Confirm exactly one outcome. Recheck the A-to-B change, proposal replacement and capacity loss, report persistence and same-actor replay after reauthentication, late evidence, full receipt and return exclusion.
4. Repeat contention and revocation scenarios against managed DynamoDB in an isolated test namespace with dedicated QA identities. The repository's local test jobs deliberately target DynamoDB Local. Capture sanitized results, commit, runtime, region, cold and warm samples, and unexpected outcomes separately. Keep tokens and account data out of recordings.

## Reset or teardown

Close active work responsibly, sync or review pending device reports and check for open custody before retiring a demo. Preserve only authorized sanitized evidence. For a new run, use a new isolated `warmrelay-demo-...` stack. The trusted provisioning command refuses to overwrite an existing drive.

For authorized retirement of a disposable stack, verify the account and region, then locate the **Bucket** output under that stack in CloudFormation. Inspect and empty only that application's bucket in S3. Run `sam delete --stack-name warmrelay-demo --region ap-south-1` using the actual retired stack name and check the interactive prompts. This deletes its distribution, demo identities, inventory, activity history, schedule, alarms and log groups. Wait for stack deletion, verify absence of orphaned resources and review stack-specific SAM deployment artifacts separately. Preserve unrelated artifacts and shared SAM buckets. Clear the demo's browser site data only after resolving outstanding reports. Review subsequent billing updates.
