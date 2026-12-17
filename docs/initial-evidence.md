# Historical verification record for the first local build

[Return to the current upgrade evidence](../EVIDENCE.md).

**17 December 2026, 21:23–21:24 IST** • [Source 9c056e4ebaf95b0ac5ba55fa5fb314b1b7dd9b0d](https://github.com/dineshsuthar123/warmrelay/commit/9c056e4ebaf95b0ac5ba55fa5fb314b1b7dd9b0d). The subsequent documentation commit adds this record and the artifacts. Windows, Node 24.23.0, npm 11.21.3, Java 21.0.9, DynamoDB Local 3.3.1, Chromium 160.0.8195.19. Region for the SAM target and local SDK configuration is ap-south-1. No request in the transaction suite used a managed DynamoDB table.

## Results and reproducibility

| Command | Observation | Output |
| --- | --- | --- |
| `npm run typecheck`, `npm run build`, `npm audit` | TypeScript and Vite passed. npm reported zero known vulnerabilities at run time. | [Build](../evidence/build.txt) |
| `npm test -- --reporter=verbose` | 42 tests across 5 files passed in 4.92 seconds. Synthetic Lambda contexts and direct handler tests with persisted transactions. | [Integration](../evidence/integration.txt) |
| `npm run e2e` | All four Chromium scenarios passed in 12.9 seconds. The final reconciliation of the browser test table reported two missions, three lots, four needs and no discrepancies. | [Browser](../evidence/browser.txt) |
| `npm run reconcile` | The untouched local sample table had two lots, three needs, no missions and no discrepancies. This is a different table from the browser runs. | [Reconciliation](../evidence/build.txt) |
| `npm run lab` | Five 390×844 fresh browser contexts. First task visible in 122–176 ms, median 123 ms. No unexpected shift observed through the following second. | [Lab and contrast](../evidence/lab.txt) |
| `node infra/build.mjs`, `npx tsx infra/ops.ts preflight`, `node infra/check-pkce.mjs` | Both Lambda bundles loaded. Private route rejected anonymous role headers. Build allowlist passed. Chromium exercised S256 and a rejected code exchange with simulated OAuth endpoints. | [Bundle and PKCE](../evidence/build.txt) |
| `sam validate --lint`, `sam build` | SAM CLI 1.175.0 validated the template for Mumbai and built both Node 24 arm64 functions. Bundles already include dependencies, so SAM copies the output without installing packages. | [SAM](../evidence/sam.txt) |

Run the commands in the [README](../README.md) with a fresh local drive. Logs include command names, exit codes, UTC timestamps and source SHA. Local filesystem roots are replaced with `<workspace>`, terminal color escapes are removed, and standard error follows standard output. The two warnings in the test output are intentional fault tests for a corrupt projection and an interrupted pre-commit operation.

The warm local board sample comprised [50 sequential authenticated HTTP reads](../evidence/latency.json) in one Playwright request context with a warm local process. p50 was 9.7 ms, p95 was 13 ms and p99 was 13.6 ms. The mobile test used an unthrottled loopback connection on the same computer. These runs measure local behavior only. No physical device, field Web Vitals, INP, full-session CLS, Lambda cold start or internet latency measurement was made.

## Acceptance and final quality gate

| Question | Result and evidence |
| --- | --- |
| 1. Is the drive legible at a glance? | Heuristic review. The [desktop board](../evidence/board-1440.png) puts available, reserved, in-transit and confirmed totals above the work. Suggestions are alternatives against shared counters. No unfamiliar-person study occurred. |
| 2. Does the interface hold together across sizes? | Inspected Chromium screenshots at [1440×900](../evidence/board-1440.png), [1280×800](../evidence/board-1280.png), [1024×768](../evidence/board-1024.png), [390×844](../evidence/board-390.png) and [360×800](../evidence/board-360.png). Also checked [720×450](../evidence/board-720.png) and opening a match at 200% CSS zoom. |
| 3. Can two volunteers overpromise? | Twenty distinct claims for ten available committed ten. With ample stock and five open demand units, five committed. No retries were needed to drain either first wave. Two browser profiles got 409 and 200. The [losing volunteer](../evidence/contention-390.png) saw West to C for eight. |
| 4. Can a lost response cause a double write? | Twenty identical claims returned a single committed result with one event. The browser intercepted a real pickup response after HTTP 200 and dropped it. After [unknown outcome](../evidence/unknown-390.png) and refresh, no new request was issued until deliberate retry with the original key. Receipt replay kept one receipt event. |
| 5. Can expiry reclaim collected items? | The [race suite](../tests/integration/transactions.test.ts) exercised both commit orders, an exact deadline, delayed and duplicate sweep, and an obsolete release racing a newer slot. Only one transition committed. |
| 6. Can a site change demand without losing custody? | [After the target fell](../evidence/attention-1440.png), all 12 remained in transit. Proposal acceptance moved the commitment from A to B. Tests include stale and displaced proposals, lost capacity, changed requirements before pickup, closure, incidents and full physical return. |
| 7. Do reports and confirmations differ? | The [activity history](../evidence/activity-1440.png) records separate actors and times. B confirmed 12 exactly once and the volunteer slot cleared. A second browser flow held eight unresolved after a reported mismatch and returned all eight with a coordinator reason. |
| 8. Does offline intent survive? | [Device-only report after reload](../evidence/offline-360.png). IndexedDB held one report naming B. Another actor did not see or send it. The original actor synced the same key once. Two offline tabs retained one intent across a simulated 401. Late reports after reroute, return and receipt were tested at the handler. |
| 9. Are access limits enforced? | [Authorization](../tests/integration/authorization.test.ts) and [access](../tests/integration/access.test.ts) check wrong partition, role, site, ownership, replay authorization, self-confirmation, missing identity, expired or invalid claims, and demo sanitization. Transaction tests revoke authority between read and commit. Live Cognito and API Gateway remain untested. |
| 10. Does the list survive a broken schematic? | A browser test deliberately failed SVG pattern creation. The fallback appeared and the user could open the review panel and read the destination. |
| 11. Are deployment claims backed by observed results? | Local build and validation recorded above. Live AWS gates remain blocked. No live endpoint, public submission, real-world impact or production guarantee is claimed. |
| 12. Are the controls actionable? | Exercised creation of both location kinds, stock, needs, write-off, search and clearing, mobile menu, activity, handoffs and safe retry. A simulated 503 retained the stock form. No intentionally inert actions were identified in the walkthrough. This was a sampled review, not exhaustive control coverage. |

### Accessibility and review

Axe returned no violations on the board, review, claim, reservation, receipt, history and stock form in the final Chromium run. Keyboard activation, Escape, focus return, reduced-motion preference, visible action labels and horizontal overflow checks were included. Sample ratios from the [contrast run](../evidence/lab.txt) include 6.36 for ivory on terracotta and 3.45 for the secondary button boundary. Full screen-reader, platform zoom and assistive-technology testing remain open. No certification is claimed.

The [independent review](review.md) maps the 26 requested risks to tests. The reference model reconstructs 20 individual items across three 23-event histories, checking the persisted state after operations and replay. Review identified inconsistent reads, fabricated former-site reports, timestamps after late incidents and a same-device queue race. The changes and tests are included in the linked source. During browser test development a duplicate responsive text selector failed. The check now locates the visible desktop label within its header. The mobile label is also exposed at small widths.

### Recording and outstanding checks

[Local rehearsal](../evidence/local-walkthrough.mp4) was captured during development on 17 December around 21:20 IST from a separate seeded run, before the final formatting and packaging checks. Playwright recorded actual Chromium actions and FFmpeg added captions. The H.264 file runs 70.72 seconds at 1280×902, 25 fps, without narration. Representative frames were checked. It contains no managed AWS demonstration.

The SDK default provider chain returned CredentialsProviderError with instance metadata disabled. There was no configured profile or AWS CLI on PATH. The [deployment guide](deployment.md) lists remaining account, budget and teardown checks. Managed auth, direct S3 denial, CloudFront behavior, deployed concurrency, expiration, replay and reroute tests, alarms, and a real deployed recording are pending. The working repository is private by owner request. A public repository, YouTube upload, signed-out verification and submission have not been performed.
