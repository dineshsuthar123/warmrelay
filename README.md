# WarmRelay

**Every blanket accounted for.** A winter-drive coordinator can see what is available, what a volunteer collected, what changed at a receiving site and which deliveries have an authorized receipt.

[Watch the captioned local walkthrough](evidence/local-walkthrough.mp4) · [Test evidence](EVIDENCE.md) · [Deployment guide](docs/deployment.md) · [API](packages/contracts/openapi.json) · [Handoff rules](docs/domain.md)

![WarmRelay sample drive on a desktop with 20 available blankets, pickup suggestions and a schematic connecting North to Site A](evidence/board-1440.png)

One organization, one campaign and one SKU. Delhi locations, identities and quantities are fictional. The local product uses the AWS SDK and DynamoDB Local. The AWS deployment is prepared and unverified. There is no public instance.

## Try it locally

Use Node 24, npm, Java 17 or later, curl and tar. The tested setup used Windows, Java 21 and npm 11. On Windows use `npm.cmd` if PowerShell blocks npm.ps1. Run only on a trusted development machine. Keep DynamoDB Local port 8000 behind the host firewall. Its separate local database service has no production authentication.

In a first terminal run the following commands. The database helper downloads DynamoDB Local v3 from AWS on first use and verifies its published digest. Leave it running.

```powershell
npm ci
npm run db
```

In a second terminal, seed once and start the app.

```powershell
npm run seed
npm start
```

Open [the read-only preview](http://127.0.0.1:5173/) or [the local test accounts](http://127.0.0.1:5173/__local). Use the numeric loopback address. The adapter checks the Host and Origin, and creates local HTTP-only cookie sessions. Use separate browser profiles for concurrent volunteers. A normal tab in the same profile shares cookies. The test account page is absent from the Lambda and web build. The deployment uses Cognito.

The local data is persisted under `.local/dynamo`. On later runs skip seeding. Seed refuses a populated drive. To start another fictional run, finish any outstanding reservations and custody, sync device reports, and save needed evidence. Then run `npm run reconcile`. Only for a disposable local demo, run `npm run reset` followed by `npm run seed`. This intentionally clears the named demo partition and its history. It refuses active work. Close old tabs and clear their site data after resolving queued reports. Never use this procedure for ordinary data.

## Walk through one handoff

| Actor | Action | What to verify |
| --- | --- | --- |
| Mira, coordinator | Review the board, inventory and needs | North has 12 inspected blankets and West has 8. Sites A, B and C request 12, 12 and 8. Matches share the same stock. |
| Asha and Ravi, volunteers | Open North to Site A in separate profiles and claim 12 at the same time | One has a mission. The other can review West to Site C for 8. |
| Winner | Confirm collection online | Wait for acknowledgement before handing over goods. A lost response can be checked with the original operation key. |
| Leela, Site A | In Needs, amend the target to 0, give a reason and confirm the review | The 12 stay in transit. |
| Mira | Select the attention item and propose Site B | The proposal holds no capacity. |
| Winner | Accept the change, then disconnect, report delivery and refresh | Site B remains the accepted destination. The report is saved on this device. |
| Winner | Reconnect and sign in again as the same actor if prompted | A server report still awaits confirmation. |
| Kabir, Site B | Verify physical arrival of all 12 and confirm | The board shows 8 available and 12 confirmed. Open Activity to inspect the handoff. |

Seed uses the current time. The first receiving window closes 14 hours after seeding. Refresh relative windows by safely reseeding an idle demo. Capture a report offline only after online collection and after the service worker has installed. Browser storage can be cleared or evicted.

## What ships

| Capability | State |
| --- | --- |
| Stock, accepted condition, write-off with reason, location creation, site-scoped need creation and amendment | Implemented locally |
| Ranked suggestions, self-claim, pre-pickup review, cancellation, server deadline, scheduled release and pickup | Implemented locally |
| Whole reroute, mismatch incident, authorized full receipt, audited full return and late evidence | Implemented locally |
| Read-only preview, dispatch list, schematic, activity, shared handoff, pending and uncertain outcomes, offline report outbox | Implemented locally |
| Managed Cognito, API Gateway, Lambda, DynamoDB, CloudFront, S3, schedules, alarms | SAM configuration and bundles verified locally. Deployment and live checks pending |
| Partial fulfillment, in-transit loss settlement, extra SKUs, maps, imports, localization and notifications | Outside release scope |

## Architecture

```mermaid
flowchart LR
  Browser[React + Query] --> CF[CloudFront]
  Browser -->|Code + PKCE| Cognito[Cognito user pool]
  CF -->|OAC| S3[Private S3 web assets]
  CF -->|Uncached /api/*| HTTP[HTTP API + JWT authorizer]
  HTTP --> API[Node 24 application Lambda]
  API --> DDB[(DynamoDB on demand)]
  Scheduler[EventBridge Scheduler] --> Worker[Maintenance Lambda]
  Worker --> DDB
  API --> CW[CloudWatch]
  Worker --> CW
```

This diagram describes the SAM target. Locally, a loopback Node adapter serves the Vite build and calls the same application handler with seeded session identities. It invokes maintenance every minute. Client polling runs about every five seconds in the foreground. An application transaction guards the actor, affected counters, exact mission and slot, event and replay record. [Domain notes](docs/domain.md) explain signed demand, contested operations, deadlines and visibility.

The service worker stores the static shell. IndexedDB retains only the collected assignment context and pending report per actor. Access tokens stay in memory. A cloud reload may require sign-in again. Uncertain online commands retain the original payload and key in tab session storage. Only delivery reports replay automatically, for up to 24 hours. Retry or deliberately discard a queued copy using the report notice. Resolve pending actions before clearing a device.

## Verification

Start DynamoDB Local first. The browser suite starts its own loopback app at port 5174. Keep the regular seeded app at 5173 running for the lab and simulated PKCE checks.

```powershell
npx playwright install chromium --only-shell
npm run typecheck
npm run build
npm test -- --reporter=verbose
npm run e2e
npm run lab
node infra/check-pkce.mjs
node infra/build.mjs
npx tsx infra/ops.ts preflight
npm run reconcile
```

Tests use generated local tables. Browser captures overwrite matching evidence files. For an optional fresh rehearsal on Windows, set `FFMPEG` to a local FFmpeg executable with drawtext and H.264, then run `npm run rehearse` with port 5174 free. It records the local browser, adds captions using installed Arial and replaces the rehearsal MP4. The winner of the claim race can vary. For recording a submission use the [deployed demo checklist](docs/demo.md).

## Limits and release status

The board is designed for a small drive, with bounded queries and up to 500 records per operational category. The schematic communicates assignments only. It can crowd with many locations. The full list is always available. The preview is a sanitized projection of the demo namespace. No pilot, user study, production reliability, field impact or partnership is claimed.

[Release status](PROGRESS.md) · [Independent review](docs/review.md) · [Submission copy](docs/submission.md) · [AI assistance](AI_USE.md) · [Credits](THIRD_PARTY_NOTICES.md)
