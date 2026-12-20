# WarmRelay

**Keep warmth moving.**

[Winter Hacks 2026 · Read the submission and replay the local demo](docs/submission.md)

Start with the [local setup](#try-it-locally). The 2:45 event demo follows a single bundle through an offline report and a separate receiving count. It uses the AWS SDK with DynamoDB Local and shows AWS SAM CLI validating and building the two functions. No AWS account or hosted instance is required for the handoff.

[Watch the opening and explore the public drive](evidence/opening/after/watch.mp4) · [Local measurements](evidence/opening/README.md) · [Explore the working cloth](docs/working-cloth.md) · [Explore the Warmth Atlas](docs/warmth-atlas.md) · [Build the textile assets](docs/atlas-assets.md)

Three sites request 32 blankets. Two collection points have 20. The coordinator can see who holds each bundle, which sites still need a commitment, and which counts a receiving team must confirm. When a request changes during collection, a new destination takes effect only after the volunteer accepts it.

[Watch the captioned local walkthrough](evidence/opening/after/walkthrough.mp4) · [Before and after](docs/comparison.md) · [Test evidence](EVIDENCE.md) · [Deployment guide](docs/deployment.md) · [API](packages/contracts/openapi.json) · [Handoff rules](docs/domain.md)

![The textile Atlas with receiving halls and collection depots](evidence/opening/after/board-1440.png)

Scroll below the city to see the stock pool and three requests. Open a request to compare lots from the same pool. Selecting a possible match reserves nothing. The practice snapshot below uses fictional quantities. Its collection windows can expire.

![Shared stock and three receiving requests on the working cloth](evidence/opening/after/working-1024.png)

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

### Start a separate practice drive

If the original receiving windows have closed, use a new practice port between 5175 and 5199. With the database running and the frontend built, the following example seeds once and starts a server.

```powershell
npm run seed -- --practice 5175
npm run serve -- --practice 5175
```

Open [the practice preview](http://127.0.0.1:5175/) or [choose a local role](http://127.0.0.1:5175/__local). Each practice port uses a dedicated DynamoDB Local table, a distinct session cookie name and separate browser storage. To resume an existing practice drive, run only the serve command on that port. To verify the drive, use `npm run reconcile -- --practice 5175`. Practice drives persist. The local reset command rejects practice flags. Never switch ports to retry a pending action.

## Explore the blanket

On an eligible first visit, **Skip intro** and **Enter drive** go straight to the overview. Returning visitors and coordinators can choose **Watch the opening · 16s** beside the main action. Flat and reduced motion offer **View the opening story** with stills. **Experience settings** also offers replay and a choice of Rich, Balanced or Flat. Saved work and recovery take priority. Sign in at the top or open the test account page directly. Staff land on their work.

In the public preview, open a collection point to inspect individual lot conditions, follow the four stages of **What closes the stitch**, and check **Drive record** for recent events. The illustration cannot move blankets or confirm a receipt. The last edge of the cloth takes you to a real request when one exists. [See the complete desktop page](evidence/opening/after/public-1440.png) or [the phone layout](evidence/opening/after/public-390.png).

Choose a building or its label to inspect a site. Select a canopy to review a lot. Volunteers can change matches with the arrows or open the bundle. The comparison buttons inspect the two destinations. The separate **Accept destination** action changes the handoff. Use **Find or act** (Ctrl/Cmd+K) to locate a task, review history, record stock or manage needs. Select **WarmRelay** to return home.

## Walk through one handoff

| Actor | Action | What to verify |
| --- | --- | --- |
| Mira, coordinator | Review the board, inventory and needs | North has 12 inspected blankets and West has 8. Sites A, B and C request 12, 12 and 8. Matches share the same stock. |
| Asha and Ravi, volunteers | Open North to Site A in separate profiles and claim 12 at the same time | One has a mission. The other can review West to Site C for 8. |
| Winner | Confirm collection online | Wait for acknowledgement before handing over goods. A lost response can be checked with the original operation key. |
| Leela, Site A | In Needs, amend the target to 0, give a reason and confirm the review | The 12 stay in transit. |
| Mira | Open **Review destination**, select B, compare the plans and send the proposal | Site C can take only eight. The proposal holds no capacity. Site A remains accepted. |
| Winner | Accept the change, then disconnect, report delivery and refresh | Site B remains the accepted destination. The report is saved on this device. |
| Winner | Reconnect and sign in again as the same actor if prompted | A server report still awaits confirmation. |
| Kabir, Site B | Open the incoming handoff. If the first count is short, report the mismatch. Only confirm after verifying all 12 physically arrived | A receipt moves 12 to confirmed and releases the correct slot. Check Activity. |
| Mira | Use **Exceptions** to compare the original discrepancy to the receipt and explain a verified recount | Only that incident closes. Without sufficient evidence leave it open. The drive still has 8 available and 12 confirmed. |

Seed uses the current time. The first receiving window closes 14 hours after seeding. Use an unused practice port for a fresh demonstration. Capture a report offline only after online collection and after the service worker has installed. Browser storage can be cleared or evicted.

## What ships

| Capability | State |
| --- | --- |
| Stock, accepted condition, write-off with reason, location creation, site-scoped need creation and amendment | Implemented locally |
| Ranked suggestions, self-claim, pre-pickup review, cancellation, server deadline, scheduled release and pickup | Implemented locally |
| Whole reroute, mismatch incident, authorized full receipt, audited full return and late evidence | Implemented locally |
| [Incident review](docs/incidents.md), coordinator-only evidence checks and dispositions, live handoffs, coverage, read-only preview, interactive textile atlas, history and deep links | Implemented locally |
| [Device recovery](docs/storage.md), pending actions, preserved edit drafts, unknown outcomes, per-actor offline report and foreground retry | Implemented locally |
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

Start DynamoDB Local first. The browser suite starts its own loopback app at port 5174. Keep the regular app at 5173 and a practice drive at 5175 running for the lab, StrictMode and simulated PKCE checks.

```powershell
npx playwright install chromium --only-shell
npm run typecheck
npm run build
npm test -- --reporter=verbose
npm run e2e
npm run lab
node scripts/strict.mjs
node infra/check-pkce.mjs
node infra/build.mjs
npx tsx infra/ops.ts preflight
npm run reconcile
```

For an additional browser-level 200% reflow check, install full Playwright Chromium with `npx playwright install chromium` or set `CHROMIUM_TEST_PATH` to a full Chrome for Testing executable. Run `node scripts/zoom.mjs` with the named sample drive running on 5173. It uses a temporary browser profile and generates a local test extension to change tab zoom.

Tests use generated local tables. Browser captures overwrite matching files under `evidence/opening/after/`. For an exploratory run, set `$env:WARMRELAY_CAPTURE = 'local'` in PowerShell to write the browser screenshots and measurements under `.local/preview-captures/`. The previous Atlas register is in `evidence/cloth/before/`. The earlier workbench captures are in `evidence/atlas/before/`. For an optional fresh rehearsal on Windows, set `FFMPEG` to a local FFmpeg executable with drawtext and H.264, then run `npm run rehearse` with port 5174 free. It records the local browser, adds captions using installed Arial and replaces `intro.mp4` and `walkthrough.mp4`. Use `node scripts/cloth-trace.mjs` with FFmpeg and the practice drive on 5176 to capture uninterrupted arrivals, frame traces and an additional orientation and simulated visibility check. Use `node scripts/watch.mjs` for the returning visitor recording and `node scripts/opening-profile.mjs after` for full-page captures and raw profiles. These three scripts default to a separate practice drive at 5176. Seed and serve that port using the practice procedure above, or set `PRACTICE_PORT` to a suitable existing fixture. Use a quiet, fresh sample with three inspectable requests and possible matches. The competing claim test runs separately in the browser suite. The [event demonstration](docs/submission.md) uses the local workflow. The [earlier rehearsal](docs/demo.md) explores rerouting and a mismatch.

## Limits and release status

The board is designed for a small drive, with bounded queries and up to 500 records per operational category including historical missions and resolved incidents. At 501, the full drive read stops. See [limits and operator actions](docs/incidents.md#history-and-scale). The fictional schematic shows selected objects, custody and proposals. Refer to the working cloth, inventory and search for complete records. The activity feed is a recent slice. Automatic report retries pause after 24 hours. The preview is a sanitized projection of the demo namespace. No pilot, user study, production reliability, field impact or partnership is claimed.

[Release status](PROGRESS.md) · [Independent review](docs/review.md) · [Submission copy](docs/submission.md) · [AI assistance](AI_USE.md) · [Credits](THIRD_PARTY_NOTICES.md)
