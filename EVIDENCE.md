# WarmRelay upgrade verification

**Local candidate** • `d039758353b9d891c445cdb3b7eff7d442c9bba3` on `upgrade/drive-workbench`, 17 December 2026 IST. Windows, Node 24.23.0, DynamoDB Local 3.3.1 and Chromium 160.0.8195.19. The evidence commit follows the tested source. The application and AWS infrastructure use the existing lockfile. No deployed URL or managed-service result is available.

[Watch the local rehearsal](evidence/upgrade/after/local-walkthrough.mp4) · [Visual comparison](docs/comparison.md) · [Independent browser review](docs/ux-review.md) · [AWS continuation](docs/deployment.md#continuation-checklist)

## Starting point

The checkout matched `16602040327d022f6b09e782549047c0f7541b5c` before branching. The [fresh baseline run](evidence/upgrade/before/validation.txt) passed type checking, Vite and all four original browser cases. It passed 41/42 integration cases. A duplicate return saw HTTP 409 MISSION_STATE_CONFLICT even though the same key had succeeded. [Forced interleavings](tests/integration/split-read.test.ts) cover that gap between dependency reads and a stale board paired with newer receipt activity. The [older release log](docs/initial-evidence.md) reports a different run.

[Injected baseline storage faults](evidence/upgrade/before/faults.json) reproduced an initialization crash on blocked IndexedDB, a false unavailable screen after HTTP 200 when cache deletion failed and a blank page on damaged pending JSON. [Current fault results](evidence/upgrade/after/faults.json) show usable live reads, explicit storage and recovery states, plus a pre-dispatch check for quota failure. Fault tests intercept failures. Successful handoffs go through the real local handler.

## Local qualification

| Check | Observed result |
| --- | --- |
| [TypeScript, Vite, npm audit, local reconciliation and deployment preflight](evidence/upgrade/after/build.txt) | Exit 0 for every command. Audit reported zero known vulnerabilities at run time. The untouched named drive had 2 lots, 3 needs, 0 missions and no discrepancies. |
| [Integration and model tests](evidence/upgrade/after/integration.txt) | 78/78 in 10 files, 19.27 seconds. Diagnostic warnings come from tests of corrupt data, an interrupted commit and an invalid active slot. |
| [Independent agent run](evidence/upgrade/after/browser-independent.txt) and [final Playwright run](evidence/upgrade/after/browser.txt) | 8/8 on both. Final duration 51.8 seconds. The disposable browser table reconciled 4 missions, 3 lots and 4 needs with zero discrepancies. Eleven axe scans returned empty violation lists. |
| [AWS SAM CLI](evidence/upgrade/after/sam.txt) and [local Lambda checks](evidence/upgrade/after/build.txt) | Lint and build passed for ap-south-1. Both Node 24 Arm bundles loaded. The private route rejected anonymous role headers. Chromium exercised the template CSP, PKCE S256, a deliberately rejected exchange and callback cleanup against simulated OAuth endpoints. |

Use the commands in [README](README.md). The logs preserve the tested commit and exit codes. Host paths are shortened, color escapes removed and standard error appended after standard output. Independent review used another coding agent. No human usability study was conducted.

## Acceptance coverage

| Contract | Evidence and conclusion |
| --- | --- |
| U01–U02 | The [board](evidence/upgrade/after/board-1440.png) begins with 20 available, 32 requested, three needs, six shared alternatives and zero assignments. [Presentation tests](tests/integration/presentation.test.ts) cover eligibility, shared lots and signed demand including historical 2 plus active 5 above target. The browser split one lot across two sites. |
| U03 | The [claim race](evidence/upgrade/after/contention-390.png) returned one 200 and one 409. [Transaction tests](tests/integration/transactions.test.ts) committed exactly 10 of 20 against stock 10 and 5 of 20 against demand 5. Twenty copies of one request produced one reservation, operation and event. |
| U04–U06 | [Amendment impact](evidence/upgrade/after/impact-1440.png) retained the holder of all 12. [Eligibility](evidence/upgrade/after/recovery-1440.png) excluded C at eight. [Proposal](evidence/upgrade/after/proposal-review-1440.png) left A accepted until the volunteer accepted B. A separate [real acceptance conflict](evidence/upgrade/after/rejected-1440.png) returned 409 NEED_REQUIRES_REVIEW without changing custody or allocation. |
| U07–U09 | [Unknown pickup](evidence/upgrade/after/unknown-390.png) followed a dropped 200. The manual recovery reused the key. A DOM observer checked that the app waited for the device read without flashing an unavailable screen on offline reload. A [device report](evidence/upgrade/after/offline-360.png) survived reload and an actor switch. [Server acknowledgement](evidence/upgrade/after/reported-390.png) kept the slot and zero fulfilled. Only [independent receipt](evidence/upgrade/after/receipt-1440.png) delivered 12, fulfilled 12 and released the slot. Replay preserved a single receipt. |
| U10–U12 | [Storage tests](tests/integration/storage.test.ts) and browser faults cover invalid and legacy records, blocked reads, quota, leases, backoff, session expiry and cross-tab isolation. Concurrent need and proposal edits retained text until fresh review. A [volunteer note](evidence/upgrade/after/draft-390.png) survived a receipt and could no longer be submitted. |
| U13–U14 | [Two statements](evidence/upgrade/after/incident-1440.png) stayed open after return. Reviewing one left the other open and both ledgers unchanged. [Incident tests](tests/integration/incidents.test.ts) cover independent reviewers, same-key and competing dispositions, revocations, tampered evidence, prior receipts, former sites and foreign requests. |
| U15–U17 | [Browser review](docs/ux-review.md) covers guarded hash selections, reload, Back, focus, keyboard, reduced motion, long inputs and all six viewport sizes. [Measurements](evidence/upgrade/after/viewports.json) put the first need 346.66 CSS px down at 390×844. The report button measured 48 px high at 360. A [separate full browser zoom test](evidence/upgrade/after/zoom.json) confirmed 200% reflow and nested dialog focus restoration. Mobile keyboard space was simulated. Native keyboards, screen readers and Safari were not validated. |
| U18 | [Operational tests](tests/integration/operations.test.ts) exercised real 500/501 mission and incident boundaries, referenced evidence older than 500 events and continued expiry after one failure. A separate injected 503 checked the capacity screen. The board retains only 60 authorized events. |
| U19–U20 | [Access checks](tests/integration/access.test.ts), [Lambda claims](tests/integration/authorization.test.ts), [changes](tests/integration/changes.test.ts) and [independent token histories](tests/integration/model.test.ts) retained baseline assertions. Both pickup and expiry commit orders, duplicate workers, stale releases and a newer mission slot were tested. The [fictional preview](evidence/upgrade/after/preview-390.png) exposed no incident rows or development authority. |

## Recording

The [94.88-second local walkthrough](evidence/upgrade/after/local-walkthrough.mp4) used a separate, newly seeded test drive at the same source commit. It includes an initial count of eleven followed by a fictional recount of twelve and a coordinator review. The scripted browser checked the resulting disposition, 12 delivered at North and 8 available at West. The handoff screenshots above come from separate Playwright tests. FFmpeg decoded the complete H.264 file without error. Representative frames were inspected, including offline recovery. See the [demo script and capture method](docs/demo.md).

## Performance and limitations

| Vite output in decimal kB | Baseline minified / gzip | Upgrade minified / gzip |
| --- | --- | --- |
| Entry JavaScript | 463.35 / 138.35 | 449.94 / 136.63 |
| Separate OIDC client | Included in entry | 67.45 / 17.04 |
| Total JavaScript | 463.35 / 138.35 | 517.39 / 153.67 |
| CSS | 20.20 / 6.44 | 35.55 / 10.33 |

The local adapter skips the OIDC import. The cloud path imports it during authentication. The service worker precaches both hashed scripts. [Five fresh unthrottled contexts](evidence/upgrade/after/lab.txt) showed the first receiving need in 216–251 ms, median 227 ms. Unexpected shift sums were zero through the following second. The same log lists palette contrast, including white on clay at 6.29 and muted text on the surface at 6.22. [Fifty sequential local board reads](evidence/upgrade/after/latency.json) gave p50/p95/p99 of 18.9/24.3/25.6 ms. These are loopback observations only.

[Device recovery](docs/storage.md) requires a trusted browser. Eviction can remove local data, and automatic retry pauses after 24 hours. [Incident handling](docs/incidents.md) excludes partial settlement and losses. The small-drive projection stops at 501 records in an operational category. [Managed AWS verification](docs/deployment.md#continuation-checklist), any publication and event submission are pending. No push or visibility change was made for this upgrade.
