# Opening and origins

20 December 2026 IST · Local production build · `experience/opening-and-origins`

| Public page | [Approved working cloth](before/) | [Opening and origins](after/) |
| --- | --- | --- |
| 1440 × 900 | [2,128 px tall](before/public-1440.png) | [3,254 px tall](after/public-1440.png) |
| 390 × 844 | [2,497 px tall](before/public-390.png) | [3,687 px tall](after/public-390.png) |

[Returning visitor, full opening and page interaction](after/watch.mp4) · [Natural desktop transition](after/arrival-1440.mp4) · [Natural portrait transition](after/arrival-390.mp4) · [Recorded handoff](after/walkthrough.mp4)

The public film follows a returning anonymous visitor through Watch, natural arrival, request and source inspection, point details, the illustration and a real request at the bottom. One canvas, nine public GETs, zero command writes [in this run](after/watch.txt). Both automatic recordings include the last two seconds of the film and the first two seconds at home. The separate captioned handoff switches between desktop and emulated phone views.

## What changed

The stitched hem still joins the same city to the same stock and receiving composition. Watch is secondary to the next decision. On phones it moves under the main action. A first eligible online public visit can still enter automatically. The existing visit marker means the opening was entered, even when skipped. It can suppress automatic entry across releases. No prior live tab was available to establish why a particular earlier visit bypassed it. Disposable profiles reproduced the seen, direct, reduced, operator and blocked cases without clearing user storage.

- **Watch the opening · 16s** and settings replay use one controller. Flat and reduced motion offer **View the opening story**. Explicit entry moves to the hero and focuses Skip. Leaving a focused reel returns focus to the wordmark. Automatic natural completion leaves focus alone. Loading, sound rejection, Skip and failed graphics have independent paths.
- The controller checks work, recovery, actor-scoped storage safety and navigation before playback. It cancels pending checks on new input or changed context. The settings panel closes only after a successful check. Diagnostics on `.atlas-stage` expose coarse entry, graphics, deferred and phase states without identities or report contents.
- [Collection points](after/origins.png) come from the current board. Separate totals answer how much is available and how much can be collected now. Each point opens in place. Previews stop at four points and three lots per point, with the complete inventory and locations still reachable. The large stock total appears once.
- Live handoffs lead when present. Filtering them all out offers a reset. A quiet drive opens **What closes the stitch**. The four native buttons illustrate responsibility and cannot trigger a receipt, command or event. The [five-event excerpt](../../apps/web/ui.tsx) preserves the authorized order during interaction. Focus survives a new event while the selected event remains in the returned slice. No private lookup or historical quantity inference is needed.
- The end action prefers an inspectable request with a possible match. With no requests it offers sign-in online or the last synchronized inventory offline. [Coordinator](after/coordinator.png), [volunteer](after/bundle-3d.png), [accepted and proposed destinations](after/fork-3d.png), [receiver](after/receiving.png) and [acknowledged receipt](after/received-3d.png) retain their existing decisions. Only independent confirmation closes the real stitch.

## Source and method

- Approved checkout and original served bundle after starting the stopped local server — `a4516abfb6e9249e334f51557dbeb9556a620363`, `index-67BWPeZ2.js`. No tracked changes at intake. Preserved unrelated local archives.
- Application, initial run and recording source — `915c7b50a7151c8033b1a3a02cdb99c0ebc1f6de`, `index-Bbd_xU-W.js`.
- Final tested tree — `40eaee295d4113f9b3038e3545e91dee9af356de`. `git diff --stat 915c7b5 40eaee2` shows six added lines in `tests/e2e/drive.spec.ts` only. The application, tools, packaging, lockfile, domain and recording scripts are identical. To check the evidence commit from its checkout run `git diff --exit-code 40eaee2 HEAD -- . ':(exclude)*.md' ':(exclude)evidence/**'`.
- [Tools](after/setup.txt) on Windows x64, AMD Ryzen 7 8845HS, 15 GiB RAM, Chromium 160.0.8195.19, ANGLE Vulkan SwiftShader software rendering. No hardware GPU measurement. No CPU/network throttling. DynamoDB Local 3.3.1 and loopback, same Node runtime and dependencies. Device scale factors 1 at 1440 × 900 and 3 at 390 × 844 with emulated touch. Initial render DPR 1 in both sizes. Desktop selects Rich, portrait Balanced. Effective DPR and material can change with measured load.
- [Production page probe](../../scripts/opening-profile.mjs) uses fresh contexts except **return**, a same-context reload after the first film and site inspection. No video during comparisons. Both revisions use the same probes, WebGL wrappers, time windows and fictional fixture structure. The first pair used port 5176 at different times during development. To check timing variation we also ran the two production builds consecutively against a dedicated quiet practice drive. Raw samples are linked in the [measurement tables](measurements.md). Timing is sensitive to system load. One observation per route, size and revision per pass gives no field percentile or statistical guarantee.
- The panel, switch and focus tests use real Chromium controls. Synthetic public responses cover mixed sites, long names, many points, receipt, return, unavailable links and a poll displacing a recent event. Command, offline and recording tests use separate local data. No AWS calls are needed.

## Loading and active rendering

Only the viewport's city poster is given high priority on root navigation. Direct links avoid that preload and defer scene JS and the model until the overview. One cancellable model request can start before the lazy module finishes loading. The 15-second timeout starts with real loading. React StrictMode replay retains the shared load. Authored stills and operational content remain available if graphics fail.

The worker installs HTML, required JS and CSS first. The local adapter permits revalidation of successful public static files. Private, no-store, API, query-bearing and command responses stay outside the build allowlist cache. Optional art uses managed fetch-event lifetime when requested. Old controlled tabs keep their worker. No cache operation edits pending reports or drafts. The update exercise uses distinct script URLs for the same local worker implementation, with an old tab and a real offline queued report. It does not test a deployed upgrade between two cloud releases.

| Vite gzip estimate, decimal kB | Approved | Current | Delta |
| --- | ---: | ---: | ---: |
| Entry JS | 172.95 | 175.90 | +2.95 |
| Scene JS | 265.81 | 266.30 | +0.49 |
| CSS | 14.81 | 16.84 | +2.03 |
| OIDC | 17.04 | 17.04 | 0 |

The [build](after/build.txt) still warns about large chunks. The entry slightly exceeds the approximate 173 kB aim. It carries semantic content and replay safety. Splitting that small addition, or moving existing required offline controls into another mandatory precache file, would add request coordination. The scene delta is renderer and instrumentation code. There is no new lower-page 3D content, font, texture, framework or second canvas. The four cloth textures still total 184,376 bytes. The GLB remains 2,065,528 bytes, including 937,376 vertex bytes, 658,080 morph bytes, 281,736 index bytes and 178,682 image bytes. The remainder includes metadata and padding. No new decoder or simplified geometry was adopted.

The [isolated diagnostic](../../scripts/renderer-profile.mjs) reads each revision's actual studio, materials and GLB from Git and samples seven warmed frames at each pose. It measures render plus forced synchronous readback at 1440 × 810, separate from production submission traces. Initial Studio CPU work was at most 1.8 ms per sampled native frame. Initial arrival readback fell from 115.4 ms at DPR 1 to 78.7 at 0.65. The material trials pointed to shading and pixel cost. A synchronous readback includes blocking and driver work, so it cannot isolate hardware GPU time.

The new cord cache compares geometry inputs independently of uniform changes. Tufts follow geometry revisions. Morph targets, vector temporaries and projection inputs are reused. On sustained slow active windows, two consecutive samples longer than 720 ms below 26 submissions/s can reduce resolution and use cheaper normal-mapped diffuse materials without the Rich macro flyaways. This is a one-way change for the current quality choice. No renderer-name rule, no overwrite of the chosen preference, no new adaptation during the last four seconds. Timing traces retain stalls even when a gap is too long to guide adaptation.

| Pose | Static/animated buffer updates over seven frames, before → after | Current DPR 0.65 median ms, full material → adaptive |
| --- | ---: | ---: |
| Macro | 14 → 0 | 84.0 → 74.4 |
| City | 7 → 0 | 100.5 → 72.7 |
| Handoff | 7 → 7 | 129.1 → 93.6 |
| Arrival | 0 → 0 | 118.3 → 82.6 |
| Site | 7 → 0 | 118.5 → 85.7 |
| Fork | 28 → 0 | 132.9 → 97.2 |
| Receipt | 21 → 14 | 146.9 → 103.8 |

[Original trial and material variants](before/renderer.json) · [Current trial](after/renderer.json). Native costs varied considerably between runs. For example, the later native arrival cost 165.2 ms. Compare equal DPR and variants within the same run before attributing wall-clock differences to code.

## What the two production comparisons show

[Request, task and phase tables with all observations](measurements.md)

- **Less work on a direct link.** The desktop page requested 1,078,213 encoded asset bytes instead of 4,131,747. Portrait fell from 4,089,021 to 1,035,487. Both pairs omitted the model and scene on initial direct entry. This saves requests even though the first control did not appear sooner. On consecutive builds, the desktop direct control moved from 163.8 to 182.2 ms and warm return from 103.9 to 190.5 ms. Portrait moved from 164.3 to 169.2 and 133 to 147.2 ms. Reduced-motion time also rose in that pair. The consecutive Skip-to-task deltas improved from 18.4 to 17.0 ms and 14.0 to 9.9 ms, with Skip itself appearing later.
- **Earlier model discovery.** On consecutive builds, desktop GLB start moved from 554 to 141 ms and portrait from 505 to 113 ms. It now starts ahead of scene JS. Cold graphics readiness moved from 858.4 to 616.3 ms and 636 to 473.2 ms. Warm graphics were slower in that comparison. In the first pair the model also started earlier but cold readiness was slower. The change establishes request ordering without a universal startup improvement.
- **Fewer dynamic uploads.** Mean desktop film buffer-update bytes per submission fell from 27,186 to 9,629 in the first pair and from 27,375 to 9,867 in the consecutive one. Portrait moved from 15,052 to 9,451 and from 15,041 to 8,993. In both comparisons the new arrival phase used zero sub-buffer uploads. A changing live strand still updates.
- **Timing varied.** With consecutive builds, desktop film p95 submission gaps moved from 98.1 to 78.7 ms, portrait from 57.6 to 43.0 ms. In the earlier pair desktop p95 worsened from 105.4 to 143.7 ms and portrait from 55.8 to 65.2 ms. The largest new measured unrecorded film gap was 384.4 ms. The recorded runs below are separate. These samples support the reduction in work, with no reliable percentage claim about speed.

## Recorded continuity and motion

| Trace | Terminal canvas / anchor shift, CSS px | Active p50 / p95 / max, ms | Arrival p50 / p95 / max, ms | Terminal DPR |
| --- | --- | --- | --- | --- |
| [Desktop](after/trace-1440.json) | 0 / 0 | 55 / 104.1 / 204.5 | 60.5 / 71.4 / 78.4 | 0.65 |
| [Portrait](after/trace-390.json) | 0 / 0 | 30.4 / 44.1 / 95 | 35.5 / 42.3 / 53.8 | 0.8 |
| [Portrait, visibility event, resize and final angle change](after/trace-adjusted.json) | 0 / 0 | 29.3 / 45.5 / 1243.8 | 36.4 / 43.4 / 46.2 | 0.8 |

The adjusted trace retains the deliberate visibility pause. [Trace checks](after/trace.txt) covered a persistent canvas, monotonic transport, prepared labels, terminal pose, exposure, DPR, effective material and focus. Only a deliberate cut resets the view. The adjusted view retained angle 1. There were zero offscreen submissions in each roughly 5.9-second idle window. [On-screen lab](after/lab.txt) found zero draws in each two-second interval after settling. Five fresh reduced-motion passes showed the first need at 213, 171, 181, 168 and 168 ms. Skip was observed at 457 and 437 ms.

The real local [post-acknowledgement sequence](after/receipt-frames.json) logged 27 submissions at DPR 0.65 with 29–32 draws and 81,450–81,622 triangles per submission. Gaps were 68.0 / 86.3 / 115.3 ms at p50 / p95 / maximum. This includes browser recording and counts frames after the receipt flag. The instructional thread does not set that flag.

The software traces miss the 60 fps desktop and stable 30 fps mobile ambitions. No physical phone or hardware GPU was tested. Submission gaps do not measure display presentation. Programmatic click-to-second-rAF and custom shift sums do not establish field INP or CLS. Field p75 LCP, INP and CLS, service availability, native keyboard, backgrounding, Safari, human screen-reader use, usability studies and real AWS behavior remain unverified. No deployment or submission was performed.
