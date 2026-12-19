# WarmRelay progress

## Working cloth • 20 December 2026 IST

Local branch `experience/working-cloth` starts at the reviewed Atlas head `9c03596`. The [release record](EVIDENCE.md) covers the final tested source `8ce5f64`, 87 integration/model tests, 24 browser scenarios, 13 axe scans, zero reconciliation discrepancies and the software-renderer limits. [Try the preserved practice drive](http://127.0.0.1:5175/) or [watch the local walkthrough](evidence/cloth/after/walkthrough.mp4). See the [design notes](docs/working-cloth.md) for the measured arrival repair and shared-stock inspection. The upgrade stays local.

## Warmth Atlas • 19 December 2026 IST

The local branch `experience/warmth-atlas` started at `0ecf60e`. Open the [practice drive](http://127.0.0.1:5175/) or [watch the local handoff](evidence/atlas/after/walkthrough.mp4). The [test record](EVIDENCE.md) covers the final build at `b43b5f1`, all 87 integration tests, all 21 browser scenarios and reconciliation. The software renderer missed the motion targets. Physical phone, Safari, screen-reader and managed AWS verification remain open. This branch has not been published.

## Release repairs • 19 December 2026, 22:30 IST

Started on `upgrade/drive-workbench` at the reviewed `a1466cf`. Reproduced the capped retry decode failure and the 1024 × 768 overflow. Commit `354555d` fixes both, including compatible recovery of previously stored reports and a stale-tab authentication check. The [release record](EVIDENCE.md) covers 85 passing integration and model tests, 16 passing Playwright scenarios, 12 automated accessibility scans, clean reconciliation, local packaging and the simulated OAuth check. The prior evidence remains below.

No push, deployment or submission was made for this repair. [Authorized AWS access](docs/deployment.md#continuation-checklist) is still pending. The scope remains one campaign and whole bundles.

## Visual brief follow-up • 19 December 2026 IST

Started at `37e50aa`. All 63 entries in the supplied review manifest matched `1660204`. On the current branch type checking, the production build and 78 integration tests passed before this pass. The original sample had no discrepancies and its windows had closed. A fresh local practice drive on port 5175 keeps its data separate.

1. Cover concurrent read inconsistencies, loss of authorization and delayed report recovery with regression tests.
2. Fit the receiving overview on desktop and keep the accepted handoff beside the destination decision. Clarify local and server report states on mobile.
3. Rehearse with isolated data, inspect the rendered workflows, verify local packaging and record the remaining cloud gate.

### Implemented locally

- The shorter drive brief and compact rows keep all three needs in view on desktop. Recovery now shows custody and the accepted destination alongside the proposal. Unavailable proposals explain what changed. A pending report is visibly distinct from server acknowledgement.
- The board retries when standalone activity outruns the referenced need, lot or location. The API blocks ambiguous legacy dispositions and keeps contradictory pre-collection reports in review. Observed authorization denial closes private views and disables offline reopening in that tab.
- `7ca3019` passed 84 integration and model tests, 10 browser scenarios, type checking, the web build, SAM lint and build, and local Lambda checks. All twelve automated accessibility scans returned no violations. The final browser drive reconciled without discrepancies. The [94.36-second walkthrough](evidence/upgrade/after/local-walkthrough.mp4) shows the full journey using a disposable local drive.
- [Independent review](docs/review.md), [browser findings](docs/ux-review.md), [evidence](EVIDENCE.md) and [AWS continuation](docs/deployment.md#continuation-checklist) cover the follow-up. AWS CLI was present without a configured profile. No cloud deployment, publication, merge or submission was performed.

## Local workbench upgrade • 17 December 2026 IST

Work began at the clean reviewed commit `1660204` on a separate local branch. [Baseline validation](evidence/upgrade/before/validation.txt) passed build, typecheck and 4 browser flows. Duplicate return replay intermittently produced a 409, leaving 41/42 integration tests passing. [Storage failure reproduction](evidence/upgrade/before/faults.json) captures synchronous open failure, unrelated cache failure after a healthy board read and invalid pending JSON.

1. Use a tested, scoped presentation model to prioritize receiving needs, separate commitments from alternatives and compact the phone view. Inspect the first rendered workbench.
2. Make changed requests, reroute eligibility, drafts, device storage and sync status explicit. Preserve intent across ambiguous results.
3. Add evidence-bound coordinator disposition, guarded deep links, and focused reviews of stale writes and authorization.
4. Run the full regression and browser suites. Compare captures, update the rehearsal and document local qualification separately from AWS.

### Completed locally

- **A** • Captured the old 1440 and 390 views and reproduced storage failures. Built coverage by need, scoped counts, a decision queue and an optional schematic. Inspected the first slice and fixed sidebar, phone label and landscape layout issues. [Compare views](docs/comparison.md).
- **B** • Added the amendment impact preview, explicit acknowledgement of stale drafts, full-quantity eligibility, separate proposed and accepted plans, and [durable report recovery](docs/storage.md).
- **C** • Added authorized deep links and [coordinator review](docs/incidents.md) with a verified physical event. Fixed duplicate replay across dependency reads and an activity race. Retained bounded projections and improved expiry failure handling.
- **D** • Local source `d039758` passed 78 integration cases, eight Chromium journeys, the static build, SAM validation and packaging, and simulated OAuth checks. [Evidence](EVIDENCE.md) includes separate baseline and final runs. The independent agent pass preceded the final copy and timestamp adjustments. Reviewing the recording revealed a false unavailable frame while offline instructions were being read. The final build retains loading until the read settles, with a browser regression check. Tab zoom at 200% was exercised separately in full Chromium. The [160-second script](docs/demo.md) accompanies a shorter actual local browser rehearsal.

### Pending externally

- **E** • No account activation, managed deployment or cloud verification was assumed. Use the [continuation checklist](docs/deployment.md#continuation-checklist) once a sandbox, temporary access and spending authorization are available. Keep the branch local and the repository private unless the owner separately authorizes pushing, publishing or submitting.
- Human usability testing, real mobile keyboard and screen-reader validation remain outside the Chromium evidence. Full settlement only. The read cap is still 500 per operational category.

## Original local candidate

17 December 2026, IST. Fresh workspace, both briefs reviewed. One synthetic Delhi campaign, inspected standard blankets only. P0 selected. No existing repository or additional instructions found.

- Shared strict payloads and OpenAPI under packages/contracts. Local DynamoDB 3.3.1 verified against AWS SHA-256, Java 21. Node 24.23.0.
- The local scenario works from inspected stock through reservation, acknowledged collection, changed demand, accepted reroute, offline report and authorized receipt. Also implemented expiry, return, incident, scope isolation and replay.
- Release candidate 9c056e4 passed 42 integration tests and four browser scenarios. [Evidence and remaining gates](EVIDENCE.md) include independent review, final counters, screenshots, the local recording and lab measurements.
- The SAM template passed local lint and build. Bundled handlers and simulated PKCE were exercised locally. The SDK could not resolve credentials. No AWS CLI or account profile was configured. [Deploy and verify](docs/deployment.md) in an authorized Mumbai sandbox before claiming the deployed milestone.
- The repository is private per owner. [Submission copy](docs/submission.md) and [demo script](docs/demo.md) are ready for review. Publication, managed AWS recording, YouTube upload, signed-out checks and event submission remain external. No check-in or terms accepted.
- Known limits include one bounded campaign, full quantities only, advisory five-second polling, manual review of disputed goods, and browser storage subject to eviction. No field user study. No P1 work included.

At 20:00 IST on 18 December, reassess the deployed reservation, collection and receipt path. If still unverified, use the reduced submission story of contention, acknowledged pickup, lost-response recovery, authorized receipt, final accounting and AWS evidence. Mark deployment blocked until tested. Freeze domain expansion by noon on 19 December. Aim to submit by 20:00 IST on 20 December.
