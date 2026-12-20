# WarmRelay release verification

## Discoverable opening and public origins · 20 December 2026 IST

[Design and performance report](evidence/opening/README.md) · [Measurement tables](evidence/opening/measurements.md) · [Public walkthrough](evidence/opening/after/watch.mp4) · [Operator recording](evidence/opening/after/walkthrough.mp4) · [Visual review](docs/ux-review.md)

The local branch `experience/opening-and-origins` continues `experience/working-cloth` at `a4516abfb6e9249e334f51557dbeb9556a620363`. Application changes are in `915c7b50a7151c8033b1a3a02cdb99c0ebc1f6de`. Final tested source is `40eaee295d4113f9b3038e3545e91dee9af356de`. The six lines added between them anchor a test clock. The production Vite entry hash remains `index-Bbd_xU-W.js`. The evidence commit can be checked with `git diff --exit-code 40eaee2 HEAD -- . ':(exclude)*.md' ':(exclude)evidence/**'`.

| Local check | Observed |
| --- | --- |
| [Typecheck, build, audit](evidence/opening/after/build.txt) | All exit 0. Vite large-chunk warning remains. npm reported zero known vulnerabilities on this run. |
| [Local preflight](evidence/opening/after/preflight.txt) | Allowlist passed for 16 hashed assets and four shell files. No account or hosted-service check. |
| [Integration and models](evidence/opening/after/integration.txt) | 87/87 in ten files, including intentionally injected failures. |
| [Initial full browser run](evidence/opening/after/initial-browser.txt) | 22 passed, one failed, nine did not run. The 19 December fixture rewound board, lot and request times but left wall-clock location hours in place. The UI correctly returned zero ready. |
| [Final unfiltered browser run](evidence/opening/after/browser.txt) | 32/32 in one worker. Both 1024 × 768 dates retain all readiness, visibility and complete-window assertions. Fourteen axe checks returned empty violation lists. |
| [Offline installation and update](tests/e2e/core-worker.spec.ts) | First installation with nine optional requests held. An offline reload and a waiting worker preserved an original report through activation and one replay. No replacement operation. |
| [Zoom and StrictMode](evidence/opening/after/zoom.txt) | 200% real tab zoom, focus return, single canvas and zero page errors in StrictMode. Also checked the [new public actions](evidence/opening/after/public-zoom.json). |
| [Uncut arrivals](evidence/opening/after/trace.txt), [lab](evidence/opening/after/lab.txt) and [recording](evidence/opening/after/film.txt) | All exit 0. Zero terminal displacement and quiet settled windows. SwiftShader missed the intended sustained frame rates. |

The 32 cases include the previous 24 plus three entry, three public page and two worker cases. They cover access restrictions, dropped responses, durable failure metadata and reauthentication, changed demand, assignment conflicts, same-key retry, offline reload, actor isolation, two tabs, draft recovery, incident proof, full return and independent receipt.

| Reconciliation | Missions | Lots | Needs | Discrepancies |
| --- | ---: | ---: | ---: | ---: |
| [Serial browser drive](evidence/opening/after/browser.txt) | 4 | 3 | 4 | 0 |
| [Worker lifecycle drive](evidence/opening/after/browser.txt) | 1 | 2 | 3 | 0 |
| [Recorded handoff](evidence/opening/after/film.txt) | 1 | 2 | 3 | 0 |
| [Original, 5173](evidence/opening/after/reconcile.txt) | 0 | 2 | 3 | 0 |
| [Prior practice, 5175](evidence/opening/after/reconcile.txt) | 0 | 2 | 3 | 0 |
| [Fresh preview, 5176](evidence/opening/after/reconcile.txt) | 0 | 2 | 3 | 0 |
| [Consecutive build comparison, 5177](evidence/opening/pair/run.txt) | 0 | 2 | 3 | 0 |

The two existing drives had no current suggested pairings. Their data and browser profiles were preserved. Port 5176 uses a new practice namespace with six possible pairings when inspected. Never move to another origin to recover a saved report. The 500-record category boundary includes terminal records. Activity is recent only. Automatic delivery replay pauses after 24 hours.

This was local qualification only. No push, managed sign-in, cloud transaction or Scheduler verification, deployment, publication or submission. Earlier evidence follows under its original revision headings.

## Working cloth · 20 December 2026 IST

**Local implementation on `experience/working-cloth`.** [Desktop arrival](evidence/cloth/after/arrival-1440.mp4) · [Portrait arrival](evidence/cloth/after/arrival-390.mp4) · [Task walkthrough](evidence/cloth/after/walkthrough.mp4) · [Before and after](docs/comparison.md) · [Controls, data and design](docs/working-cloth.md) · [Visual review](docs/ux-review.md)

### Which source ran

- The preserved branch started at `9c03596c6b8c0bcb9f0df731f9a0df548927d7d9`. The [before captures](evidence/cloth/before/) came from that tree on the public practice preview. The first implementation commit `3b81608` addressed the arrival. The next, `1bf0469`, opened individual requests onto their possible sources.
- At `b89348541284e11d01539ec5a2d580b88780563f`, the [first full browser run](evidence/cloth/after/initial-browser.txt) passed 23/24. The role query saw both sound buttons during playback. The [initial zoom run](evidence/cloth/after/initial-zoom.txt) also caught overflow. A diagnostic repeat measured 31 px at the document edge while the camera moved toward an open site. Both dialogs had zero overflow. The repair adds explicit aria-hidden to inert controls and constrains projected label centers by the usable button width. The assertions are unchanged.
- **Final tested source** is `8ce5f64d62bcd8206c7b1bd61260017dc897fe87`. It supplied the final typecheck, production build, unfiltered suites, local packaging, measurements, stills and videos. The following commit contains documentation and evidence only. Check with `git diff --exit-code 8ce5f64 HEAD -- . ':(exclude)*.md' ':(exclude)evidence/**'`. The services, contracts, infrastructure, storage, sync hook, package manifest and lockfile have no changes from the Atlas baseline.

### Local gates

[Environment](evidence/cloth/after/setup.txt) was Windows x64, Node 24.23.0, npm 11.21.3, Java 21.0.9 and DynamoDB Local 3.3.1. Logs include commands, commit, UTC start and exit codes. Playwright used Chromium 160.0.8195.19. User profile paths have been removed.

| Check | Observation |
| --- | --- |
| [Clean install](evidence/cloth/after/clean-install.txt) and [final build](evidence/cloth/after/build.txt) | A fresh directory with the unchanged manifests installed 133 packages on b893485. npm warned about the esbuild install script. The workspace passed typecheck, Vite production build and audit with zero reported vulnerabilities on 8ce5f64. Vite still warns about chunks above 500 kB. |
| [Integration and models](evidence/cloth/after/integration.txt) | 87/87 across ten files. Includes transaction contention, same-key recovery, expiry, authorization, incident evidence and inventory/demand invariants. Expected fault injections produce diagnostic error output. |
| [Full browser run](evidence/cloth/after/browser.txt) | 24/24, one worker, no filters or skips. Five Atlas scenarios, three cloth scenarios, eleven drive workflows and five durable outbox scenarios. Thirteen axe scans reported zero violations. Keyboard review covered skip, replay, quality, request inspection, match review, dialog dismissal and focus restoration. |
| [Real browser tab zoom and development StrictMode](evidence/cloth/after/zoom.txt) | Chrome for Testing 156.0.8078.4 changed 1422 × 804 to 711 × 402 CSS px at 200%. Zero horizontal overflow for the page and both open dialogs. Focus returned. StrictMode cycled keyboard inspection three times, switched Flat to Balanced and ended with one canvas and zero page errors. |
| [Reconciliation](evidence/cloth/after/reconcile.txt) | The [disposable UI run](evidence/cloth/after/browser.txt) ended with four missions, three lots, four needs and zero discrepancies. Original 5173 and practice 5175 each had zero missions, two lots, three needs and zero discrepancies. Neither was reset. The [80.44 s recording](evidence/cloth/after/walkthrough.mp4) used a separate temporary table. Its [own reconciliation](evidence/cloth/after/film.txt) found one mission, two lots, three needs and zero discrepancies. |
| [Packaging](evidence/cloth/after/prepare.txt) | Local preflight allowed 16 hashed assets and four shell files. Both Lambda bundles loaded. The API rejected anonymous role-header access on a private route. PKCE used simulated endpoints and a rejected exchange. SAM 1.175.0 lint and build passed using prebundled code. AWS CLI version only. No managed identity, origin, role, transaction, scheduler or cloud checks. |

Inspection covered all six pairings without issuing a mutation or changing lots, missions or requests. A priority reversal during polling retained the focused request and updated its facts. The tests include the receiving role, public touch inspection, unavailable totals, full correction scope, the 500-record workspace limit and an injected over-limit response. Variants with 0, 1, 30 and 500 requests, long labels, both kinds of excess, expired stock and a spent lot are read projections. These fixtures do not simulate successful writes. The workflow suite runs real local claims, a lost committed response, changed demand, a proposal and acceptance, offline reload, reauthentication, tab and actor isolation, receipt, return and incident review.

### Arrival and layout

The [frame capture script](scripts/cloth-trace.mjs) samples browser rectangles and opt-in renderer telemetry separately. The uninterrupted clips include at least the last two seconds of the film and two seconds at home. The final authored time was 16 s in both natural runs. The canvas and stage stayed connected. All five visible labels already had projected coordinates, the incoming controls were inert through arrival, and the last film and first home renders had equal camera poses, exposure and DPR. No replacement or blank frame was apparent in the inspected recordings.

| CSS viewport | Before | Final stationary commit through the following two seconds |
| --- | --- | --- |
| [1440 × 900](evidence/cloth/before/arrival-1440.json) | Height stepped 900 → 810. The first site initially had no projected x value. | [1440 × 810 at (0, 0)](evidence/cloth/after/trace-1440.json). Maximum bounds and anchor deltas both 0 px. |
| [390 × 844](evidence/cloth/before/arrival-390.json) | Top stepped 454 → 133.234, height 390 → 366.594. Fallback x was also visible. | [390 × 366.594 at (0, 133.234)](evidence/cloth/after/trace-390.json). Maximum bounds and anchor deltas both 0 px. |

A [separate portrait run](evidence/cloth/after/trace-adjusted.json) resized to 844 × 390 and back, paused and resumed via simulated document visibility events and shifted the view in the final shot. The angle survived. Maximum bounds delta was 0 px and the still-settling anchors moved 0.224 px. Its 1269.2 ms gap includes the deliberate pause. The headless lifecycle command alone did not emit a visibility change. Native app backgrounding remains unverified.

[Measured practice geometry](evidence/cloth/after/geometry.json) uses reduced motion with the register aligned to the viewport. At 1024 × 768 all three complete fields end by 716.55 px. The first field ends at 637.23 px on 390 × 844 and 637.55 px on 360 × 800. All five measured widths had zero document overflow. The [browser suite](evidence/cloth/after/browser.txt) also covers 1280 × 800 and 720 × 450 landscape, full visibility on desktop and [same-day](evidence/cloth/after/cloth-1024-same-day.png) and [overnight](evidence/cloth/after/cloth-1024-overnight.png) windows. The [wide hem](evidence/cloth/after/hem-1440.png), [portrait hem](evidence/cloth/after/hem-390.png) and [practice view](evidence/cloth/after/practice-390.png) are public, read-only captures after skip.

### Motion and cost

[Phase log](evidence/cloth/after/trace.txt) on AMD Ryzen 7 8845HS, Windows, 15 GiB reported RAM, Chromium 160.0.8195.19. WebGL used ANGLE Vulkan SwiftShader Device (Subzero), software rendering. Each run started with a fresh browser context on loopback with video recording, rAF sampling, long-task and layout-shift observers enabled. Desktop overlapped local packaging. Intervals below are renderer submission gaps in milliseconds. The trace includes stalls over 450 ms and assigns crossing intervals to their ending phase. It cannot establish GPU presentation rate or field CLS.

| View and selected tier | First film draw | Active median / p95 / max | Arrival median / p95 / max | Active / arrival long tasks | Idle draws after inspection |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1440 × 900 Rich, render DPR 1 → 0.65 | 720 ms | 134.3 / 197.6 / 353.6 | 148.6 / 173.2 / 173.2 | 113 / 15 | 0 in 5906 ms |
| 390 × 844 Balanced, emulated device DPR 3, render DPR 1 → 0.8 | 557 ms | 60.1 / 91.0 / 192.8 | 84.4 / 101.6 / 110.5 | 148 / 27 | 0 in 5913 ms |

The 60 and 30 fps design targets were missed on software WebGL. The scene uses demand rendering, compares the bounded anonymous projection across polls, suppresses offscreen work and limits render resolution after two slow sampling windows. The lower surface adds no canvas. Loading, active and arrival shift sums together were about 0.0446 desktop and 0.0388 portrait. The first two home seconds each measured zero. Opening and closing inline content produced separate shift sums of 0.0452 and 0.2489 with programmatic activation. These measurements include intentional reflow.

Three local opens took 29.3, 28.4 and 174.5 ms desktop, and 15.3, 28.0 and 23.9 ms portrait to a second animation callback. These samples include instrumentation and do not measure display latency. Inspection recorded three desktop submissions and no portrait submissions. Only the normal public GET endpoint appeared. The [previous](evidence/atlas/after/build.txt) and [new](evidence/cloth/after/build.txt) builds differ by +2.37 kB gzip entry JS, +0.36 kB gzip scene JS and +3.76 kB gzip CSS. The four added WebPs total 184,376 bytes. The model and dependencies are unchanged.

The [separate lab run](evidence/cloth/after/lab.txt) measured 264–296 ms to the first receiving control across five fresh reduced-motion portrait contexts with zero shift sum through the next second. Skip appeared at 380 ms desktop and 366 ms portrait. On return from a site, Rich and Balanced took about four seconds to register a quiet 750 ms interval, then recorded zero WebGL draws for the next two seconds. The previous continuing Balanced idle activity did not recur in this sample. Both public views and Flat also recorded zero during that interval. Sampled opaque text ratios bottomed at 4.85. This is a spot check.

**Limits.** The [task walkthrough](evidence/cloth/after/walkthrough.mp4) shows scripted use of the local application with fictional data and an emulated connection loss. [Recording log](evidence/cloth/after/film.txt). No physical phone, native keyboard, Safari, human screen-reader, hardware GPU or field study was performed. One organization, one campaign, blankets only, full quantities, 500 records per operational category including terminal records, recent activity only and a 24-hour automatic replay pause. No push, merge, deployment, public preview or submission was performed in this pass. Earlier evidence follows.

## Warmth Atlas · 19 December 2026 IST

**Local candidate** on `experience/warmth-atlas`. [76-second walkthrough](evidence/atlas/after/walkthrough.mp4) · [Uninterrupted opening](evidence/atlas/after/intro.mp4) · [Design and controls](docs/warmth-atlas.md) · [Rebuild the model](docs/atlas-assets.md) · [Visual review](docs/ux-review.md).

The [baseline](evidence/atlas/before/baseline.json) is the repaired workbench at `0ecf60eaeebc9ac3d2cd53951389b1b369baf17d`. The Atlas uses the same service commands and durable report storage. One fictional campaign, blankets only, full quantities. The board still has a 500-record boundary per category including terminal records, a recent activity slice and a 24-hour automatic retry pause.

### Which source ran

- `6f73b7ed1ea6200202762697df978ee3bd0bbfa0` supplied the application, local packaging, zoom, StrictMode, measurements and recordings. In the [initial run](evidence/atlas/after/initial-browser.txt) 20 of 21 browser tests passed. The first shot advanced before the keyboard test paused the software renderer.
- `b43b5f18bdfdd1cf420586709327c86efe375279` is the source for the final build and unfiltered suites. `git diff --name-only 6f73b7e b43b5f1` lists only `tests/e2e/atlas.spec.ts`. It holds the first real GLB request until keyboard pause and still asserts the shot, successful load, stable paused state, skip and canvas continuity. The walkthrough uses normal playback. The following commit adds documentation and evidence only.
- Recheck the handoff with `git diff --exit-code b43b5f1 HEAD -- apps services scripts tests infra packages package.json package-lock.json playwright.config.ts`. Each command log begins with its tested commit and UTC start time.

### Local results

[Windows x64, Node 24.23.0, npm 11.21.3, Java 21.0.9, DynamoDB Local 3.3.1](evidence/atlas/after/setup.txt). Test and recording drives were disposable. The preserved local and practice drives were read separately. The following logs record the actual commands and exits.

| Gate | Result |
| --- | --- |
| [Clean install](evidence/atlas/after/clean-install.txt), [typecheck, production build and audit](evidence/atlas/after/build.txt) | Isolated manifest and lockfile copy installed successfully. npm warned about the esbuild install script. Workspace typecheck and Vite build passed. Zero audit findings. Vite warned about chunks over 500 kB. |
| [Integration and model](evidence/atlas/after/integration.txt) | 87/87 in 10 files. Includes contention, conditional expiry, scope checks, transaction recovery, incident evidence and receipt/return exclusion. Negative tests deliberately log injected failures. |
| [Complete browser run](evidence/atlas/after/browser.txt) | 21/21 in 2.7 minutes, including skip in all five phases, 11 drive scenarios and 5 outbox scenarios. Twelve axe scans reported zero violations. Final reconciliation found 4 missions, 3 lots, 4 needs and zero discrepancies. |
| [Browser geometry](evidence/atlas/after/viewports.json), [zoom and StrictMode](evidence/atlas/after/zoom.txt) | 1440×900, 1280×800, 1024×768, 768×1024, 390×844, 360×800 and 720×450. At 1024×768 the last receiving control ended at 283.03 CSS px. Full receiving windows are available in the register. No sampled split words. Real Chrome 156 tab zoom at 200% kept the board and dialogs inside 711×402. Three keyboard cycles, remount, one remaining canvas and zero page errors. |
| [Original and practice reconciliation](evidence/atlas/after/reconcile.txt) | Each preserved drive had 0 missions, 2 lots, 3 needs and zero discrepancies. |
| [Local film](evidence/atlas/after/film.txt) | 1 mission, 2 lots, 3 needs, zero discrepancies. Real 12-blanket claim, collection, changed need, [comparison](evidence/atlas/after/fork-3d.png), acceptance, browser offline/reload and [Site B confirmation](evidence/atlas/after/received-3d.png). Captions and an emulated phone cut are edited into the recording. The 16-second opening has a separate 18.16-second capture with startup and transition. |

The browser suite includes real IndexedDB readback on fresh pages at attempts 7, 8 and 25, old interval recovery, lease preservation, actor changes and cross-tab replay. It exercises a dropped committed response, unresolved commands, revocation, destination conflict, independent confirmation and quiet receipt reload. Network interruption, graphics and [storage faults](evidence/atlas/after/faults.json) are deliberate injections. The loss test invokes the WebGL context-loss extension. Automated scans and keyboard review cannot establish accessibility certification.

### Rendering limits

[Instrumented lab](evidence/atlas/after/lab.txt) on Windows, Ryzen 7 8845HS, 15 GiB RAM, Chromium 160.0.8195.19, loopback, no network or CPU throttling. WebGL used **SwiftShader software rendering**. Instrumentation and the intro transition are included. Gaps measure time between observed draw ticks. The 60 fps desktop and 30 fps mobile targets were **missed** in this environment.

| Intro sample | Skip ready / graphics ready | Median / p95 draw gap | Long tasks / longest | Last calls / triangles / textures | Unexpected shift sum |
| --- | --- | --- | --- | --- | --- |
| 1440×900 | 320 / 835 ms | 116.7 / 166.7 ms | 131 / 353 ms | 45 / 101,776 / 6 | 0.045 |
| 390×844 emulated at DPR 3 | 294 / 559 ms | 50 / 83.4 ms | 189 / 166 ms | 43 / 87,712 / 6 | 0.356 |

Mobile motion had substantial layout movement. Summed observed shifts differ from field CLS. Five fresh reduced-motion visits showed the first need after 221–259 ms with zero observed shift through the next second. Both intros and the Rich and Flat coordinator samples made zero draws in the two seconds following a quiet interval. Balanced recorded 86 draws during that window. The lab captures resource allocation and deletion during quality changes. It does not establish long-session GPU memory behavior. The lowest sampled opaque foreground contrast was 4.85:1, a limited sample.

The built assets total 4,234,092 bytes, approximately 2,334,519 bytes using per-file gzip. Measured browser asset transfers in the two intro samples were 1,861,112 and 1,600,446 bytes. The model is loaded on demand. CDN compression, physical phones, native keyboard insets, hardware frame pacing, Safari and human screen-reader use remain unverified.

### Deployment boundary

[Asset preflight, bundles, PKCE and SAM](evidence/atlas/after/prepare.txt) passed locally. The preflight counted 12 hashed assets and 4 shell files. Both Lambda bundles loaded and the private route rejected anonymous role headers locally. The OAuth exchange was simulated and rejected. SAM 1.175.0 linted and built for the prepared Mumbai template. AWS CLI 2.44.2 listed zero configured profiles and there was no configured session here. No live identity, concurrency, deployment, anonymous edge probe, Cognito login, managed transactions, Scheduler, logs or alarms were verified. Continue only with an authorized local AWS session and approval for the isolated [deployment plan](docs/deployment.md).

## Historical repaired workbench

**Repaired local candidate** • `354555d5f40fcd2f2df199469597c4ce675851a0` on `upgrade/drive-workbench`. Tested 19 December 2026 IST. The next commit adds documentation and evidence only. The single campaign, blanket SKU, full-quantity rules, backend, SAM template and lockfile are unchanged.

The supplied independent review of `a1466cfb7b38d0040ecb1a8f63418b12b0dcd12c` passed 84 integration tests. Its first browser case failed, so the nine skipped cases were run separately and passed. The earlier Windows run below used a different browser environment. This pass reproduced both findings against that exact reviewed commit before changing source.

## Two repairs

| Observation | [Before](evidence/repair/before/probe.json) | [After](evidence/repair/after/probe.json) |
| --- | --- | --- |
| Attempt 7, 20,000 ms elapsed and 119,700 ms of backoff | 139,700 ms between persisted timestamps. Write returned `ready`, fresh read returned `recovery-required`. | 119,700 ms between persisted timestamps. Write and fresh read both returned `ready`. The original deadline remains 139,700 ms from request start. |
| 1024 × 768, classic 15 px scrollbar, two-line heading | [Third row ends at 777.734 px](evidence/repair/before/overview-1024.png) | [Third row ends at 761.734 px](evidence/repair/after/overview-1024.png). All three fit, with 6.266 px to spare. |

The paired probes used Chromium 160.0.8195.19, a fresh browser context, the local practice drive for layout, and an isolated blank page with the bundled persistence module and real IndexedDB. The probe showed scrollbars by omitting Chromium’s default `--hide-scrollbars` and disabling overlay scrollbars. Layout arrays in the JSON contain x, y, width, height and bottom in CSS pixels. The clock advance and 0.99 jitter sample were controlled. Stored identity was intact both times. This reproduced a decode failure without deleting a report or moving inventory.

The [browser regression](tests/e2e/outbox.spec.ts) seeds the previous attempt, claims the next through the outbox, writes its failure and reads it in another page. Attempts 7, 8 and 25 cover retry, authentication and rejection with 20, 10 and 15 seconds elapsed. It checks exact due time, the 30-second lease, stale completions, a rejected metadata write, same-actor sign-in gating and the 24-hour cutoff. [Recovery rules](docs/storage.md#previously-affected-reports) describe which old records can be normalized. [Visual checks](docs/ux-review.md) cover both date fixtures and all six viewports.

## Unfiltered local run

| Check | Result |
| --- | --- |
| [Environment and locked install](evidence/repair/after/setup.txt) | Windows x64, Node 24.23.0, npm 11.21.3, Java 21.0.9, DynamoDB Local 3.3.1. The running development servers locked esbuild on the first install. Stopping those servers released it. The clean install passed, with an npm allowScripts warning for esbuild. Both servers resumed on the same tables. |
| [Build and audit](evidence/repair/after/build.txt) | TypeScript and production build passed. npm audit reported zero known vulnerabilities at run time. |
| [Integration and model tests](evidence/repair/after/integration.txt) | 85/85 in 10 files, 15.62 s. Warnings accompany deliberate drift, an interrupted commit and a bad active slot. |
| [Complete Playwright run](evidence/repair/after/browser.txt) | 16/16 in 44.6 s, no exclusions or skips. All ten original cases, the compact overview and five IndexedDB cases ran. All 12 axe scans reported zero violations. The browser table reconciled 4 missions, 3 lots and 4 needs with zero discrepancies before removal. |
| [Full browser zoom](evidence/repair/after/zoom.txt) | Chrome for Testing 156.0.8078.4 at 200%. No horizontal overflow and focus restored after closing nested dialogs. |
| [Final local reconciliation](evidence/repair/after/reconcile.txt) | Named drive and separate practice drive each had 0 missions, 2 lots, 3 needs, zero discrepancies. Neither was reset or reseeded. |
| [Deployment preparation](evidence/repair/after/prepare.txt) | Preflight checked 5 hashed assets and 4 shell files. Both Lambda bundles loaded. The API rejected anonymous role headers locally. SAM 1.175.0 lint and build passed. Local Chromium exercised the template CSP and a simulated, deliberately denied PKCE exchange. |

The [AWS checklist](docs/deployment.md#continuation-checklist) is pending. No CLI profile was configured. Account identity, quota, deployment, anonymous HTTP checks against a deployed site, real Cognito sessions, managed contention and scheduled expiry remain unverified. Native mobile keyboards, Safari and human screen readers remain untested.

The logs contain commands, source, UTC times and exit codes. Host paths and terminal escapes were removed. DynamoDB Local was already running on port 8000. The test fixtures created disposable tables. `WARMRELAY_CAPTURE=local` kept the earlier evidence intact. Selected fresh captures were copied into `evidence/repair/after`. To identify the local documentation commit and check the comparison at that commit, run the following in PowerShell.

```powershell
git rev-parse HEAD
git diff --exit-code 354555d5f40fcd2f2df199469597c4ce675851a0 HEAD -- . ':(exclude)*.md' ':(exclude)evidence/**'
```

## Historical workbench qualification

The following sections and video describe the previous local build. Use the results above for the repaired candidate.

**Previous local candidate** • `7ca3019918e2c9586bcabf9525fe3700d386c43e` on `upgrade/drive-workbench`, 19 December 2026 IST. Windows, Node 24.23.0, DynamoDB Local 3.3.1 and Chromium 160.0.8195.19. The evidence commit follows the tested source. The application and AWS infrastructure use the existing lockfile. No deployed URL or managed-service result is available.

[Watch the local rehearsal](evidence/upgrade/after/local-walkthrough.mp4) · [Visual comparison](docs/comparison.md) · [Independent browser review](docs/ux-review.md) · [AWS continuation](docs/deployment.md#continuation-checklist)

## Starting point

The checkout matched `16602040327d022f6b09e782549047c0f7541b5c` before branching. The [fresh baseline run](evidence/upgrade/before/validation.txt) passed type checking, Vite and all four original browser cases. It passed 41/42 integration cases. A duplicate return saw HTTP 409 MISSION_STATE_CONFLICT even though the same key had succeeded. [Forced interleavings](tests/integration/split-read.test.ts) cover that gap between dependency reads and a stale board paired with newer receipt activity. The [older release log](docs/initial-evidence.md) reports a different run.

[Injected baseline storage faults](evidence/upgrade/before/faults.json) reproduced an initialization crash on blocked IndexedDB, a false unavailable screen after HTTP 200 when cache deletion failed and a blank page on damaged pending JSON. [Current fault results](evidence/upgrade/after/faults.json) show usable live reads, explicit storage and recovery states, plus a pre-dispatch check for quota failure. Fault tests intercept failures. Successful handoffs go through the real local handler.

## Review on 19 December

The 63 files listed in the supplied review archive matched the pinned baseline. The existing local branch at `37e50aa` passed type checking, build and 78 integration cases before the follow-up. Its original receiving windows had closed. The [practice drive](evidence/upgrade/after/practice-390.png) used a separate table and origin. Both drives reconciled with no discrepancies. Browser tests and the walkthrough used their own disposable drives.

[Independent reviews](docs/review.md) identified a split read between activity and standalone records, a private view retained after sign-out and a recovery screen that obscured custody. The fixes have regression coverage. [Browser notes](docs/ux-review.md) include the intermediate capacity test failure at `67a6228` and the corrected check for complete replacement of the board.

## Local qualification

| Check | Observed result |
| --- | --- |
| [TypeScript, Vite, npm audit, local reconciliation and deployment preflight](evidence/upgrade/after/build.txt) | Exit 0 for every command. Audit reported zero known vulnerabilities at run time. The untouched named drive had 2 lots, 3 needs, 0 missions and no discrepancies. |
| [Integration and model tests](evidence/upgrade/after/integration.txt) | 84/84 in 10 files, 16.96 seconds. Diagnostic warnings come from tests of corrupt data, an interrupted commit and an invalid active slot. |
| [17 December independent run](evidence/upgrade/after/browser-independent.txt) and [final Playwright run](evidence/upgrade/after/browser.txt) | 8/8 on 17 December. The expanded suite passed 10/10 in 49.8 seconds on 19 December. The disposable browser table reconciled 4 missions, 3 lots and 4 needs with zero discrepancies. Twelve axe scans returned empty violation lists. |
| [AWS SAM CLI](evidence/upgrade/after/sam.txt) and [local Lambda checks](evidence/upgrade/after/build.txt) | Lint and build passed for ap-south-1. Both Node 24 Arm bundles loaded. The private route rejected anonymous role headers. Chromium exercised the template CSP, PKCE S256, a deliberately rejected exchange and callback cleanup against simulated OAuth endpoints. |

Use the commands in [README](README.md). The logs preserve the tested commit and exit codes. Host paths are shortened, color escapes removed and standard error appended after standard output. Independent review used another coding agent. No human usability study was conducted.

## Acceptance coverage

| Contract | Evidence and conclusion |
| --- | --- |
| U01–U02 | The [board](evidence/upgrade/after/board-1440.png) begins with 20 available, 32 requested, three needs, six shared alternatives and zero assignments. [Presentation tests](tests/integration/presentation.test.ts) cover eligibility, shared lots and signed demand including historical 2 plus active 5 above target. The browser split one lot across two sites. |
| U03 | The [claim race](evidence/upgrade/after/contention-390.png) returned one 200 and one 409. [Transaction tests](tests/integration/transactions.test.ts) committed exactly 10 of 20 against stock 10 and 5 of 20 against demand 5. Twenty copies of one request produced one reservation, operation and event. |
| U04–U06 | [Amendment impact](evidence/upgrade/after/impact-1440.png) retained the holder of all 12. [Eligibility](evidence/upgrade/after/recovery-1440.png) excluded C at eight. [Proposal](evidence/upgrade/after/proposal-review-1440.png) left A accepted until the volunteer accepted B. A separate [real acceptance conflict](evidence/upgrade/after/rejected-1440.png) returned 409 NEED_REQUIRES_REVIEW without changing custody or allocation. |
| U07–U09 | [Unknown pickup](evidence/upgrade/after/unknown-390.png) followed a dropped 200. The manual recovery reused the key. A DOM observer checked that the app waited for the device read without flashing an unavailable screen on offline reload. A [device report](evidence/upgrade/after/offline-360.png) survived reload and an actor switch. [Server acknowledgement](evidence/upgrade/after/reported-390.png) kept the slot and zero fulfilled. Only [independent receipt](evidence/upgrade/after/receipt-1440.png) delivered 12, fulfilled 12 and released the slot. Replay preserved a single receipt. |
| U10–U12 | [Storage tests](tests/integration/storage.test.ts) and browser faults cover invalid and legacy records, blocked reads, quota, leases, backoff, session expiry and cross-tab isolation. An aged fixture simulated 25 hours since capture. Following an authentication failure, only a deliberate same-actor retry replayed the committed report key. A real [cross-tab sign-out](evidence/upgrade/after/session-expired-1440.png) closed the private view. Concurrent need and proposal edits retained text until fresh review. A [volunteer note](evidence/upgrade/after/draft-390.png) survived a receipt and could no longer be submitted. |
| U13–U14 | [Two statements](evidence/upgrade/after/incident-1440.png) stayed open after return. Reviewing one left the other open and both ledgers unchanged. [Incident tests](tests/integration/incidents.test.ts) cover independent reviewers, same-key and competing dispositions, revocations, tampered evidence, prior receipts, former sites and foreign requests. Ambiguous legacy receipt evidence and reports with a pre-collection version cannot silently settle a handoff. |
| U15–U17 | [Browser review](docs/ux-review.md) covers guarded hash selections, reload, Back, focus, keyboard, reduced motion, long inputs and all six viewport sizes. [Measurements](evidence/upgrade/after/viewports.json) put the first need 346.66 CSS px down at 390×844. The report button measured 48 px high at 360. A [separate full browser zoom test](evidence/upgrade/after/zoom.json) confirmed 200% reflow and nested dialog focus restoration. Mobile keyboard space was simulated. Native keyboards, screen readers and Safari were not validated. |
| U18 | [Operational tests](tests/integration/operations.test.ts) exercised real 500/501 mission and incident boundaries, referenced evidence older than 500 events and continued expiry after one failure. A separate injected 503 checked the [capacity screen](evidence/upgrade/after/workspace-limit-1440.png). The board retains only 60 authorized events. |
| U19–U20 | [Access checks](tests/integration/access.test.ts), [Lambda claims](tests/integration/authorization.test.ts), [changes](tests/integration/changes.test.ts) and [independent token histories](tests/integration/model.test.ts) retained baseline assertions. Both pickup and expiry commit orders, duplicate workers, stale releases and a newer mission slot were tested. The [fictional preview](evidence/upgrade/after/preview-390.png) exposed no incident rows or development authority. |

## Recording

The [94.36-second local walkthrough](evidence/upgrade/after/local-walkthrough.mp4) used a separate, newly seeded test drive at the same source commit. It includes an initial count of eleven followed by a fictional recount of twelve and a coordinator review. The scripted browser checked the resulting disposition, 12 delivered at North and 8 available at West. The handoff screenshots above come from separate Playwright tests. [Capture and decode log](evidence/upgrade/after/rehearsal.txt) records all 2,359 frames decoded without error and the file checksum. Representative frames were inspected, including offline recovery. See the [demo script and capture method](docs/demo.md).

## Performance and limitations

| Vite output in decimal kB | Baseline minified / gzip | Upgrade minified / gzip |
| --- | --- | --- |
| Entry JavaScript | 463.35 / 138.35 | 452.36 / 137.35 |
| Separate OIDC client | Included in entry | 67.45 / 17.04 |
| Total JavaScript | 463.35 / 138.35 | 519.81 / 154.39 |
| CSS | 20.20 / 6.44 | 38.54 / 11.05 |

The local adapter skips the OIDC import. The cloud path imports it during authentication. The service worker precaches both hashed scripts. [Five fresh unthrottled contexts](evidence/upgrade/after/lab.txt) showed the first receiving need in 199–219 ms, median 217 ms, on the original local preview with closed receiving windows. Unexpected shift sums were zero through the following second. The same log lists palette contrast, including white on clay at 6.29 and muted text on the surface at 6.22. [Fifty sequential local board reads](evidence/upgrade/after/latency.json) gave p50/p95/p99 of 14.7/19.3/20.3 ms. These are loopback observations only.

[Device recovery](docs/storage.md) requires a trusted browser. Eviction can remove local data, and automatic retry pauses after 24 hours. [Incident handling](docs/incidents.md) excludes partial settlement and losses. The small-drive projection stops at 501 records in an operational category. [Managed AWS verification](docs/deployment.md#continuation-checklist), any publication and event submission are pending. The subsequent review used the pushed private branch at `a1466cf`. The repair remains local.
