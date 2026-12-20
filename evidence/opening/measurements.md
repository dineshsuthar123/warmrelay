# Production measurement tables

[Design, source revisions, renderer, recordings and limitations](README.md) · [Consecutive builds and reconciliation](pair/run.txt)

Each link opens the raw production observation. The [probe](../../scripts/opening-profile.mjs) collected browser timestamps, WebGL2 uploads and submission events. Two passes used the same Chromium version, Win32 machine, no throttling, window sizes, device scale, automatic selection and instrumentation. No video. Each case got a fresh profile except return. The first pair was separated by implementation time. For the second pair, we built both source archives with the same Vite dependencies and ran the probe back to back on the same port and data. The probe identified the Git revision of the archive being served. No simultaneous browser workloads were launched for this pair. Neither pair controls thermals or other system activity.

## Task entry

Milliseconds from navigation to the first sampled visible, enabled control outside the inert reel. Direct opens `#/need/A`, return reloads after the film, coordinator starts signed in, reduced starts with reduced motion. In the auto case Skip visible is the first sampled introduction phase with its mounted control. Skip to usable is measured separately from a programmatic Skip click until the next usable home sample. A transient pre-intro home sample can exist during the storage check. It is excluded from the autoplay usability measure. Graphics time is when the renderer reports ready. These probes do not measure pointer-to-paint latency.

### First pair · 5176

| Profile | Direct | Return | Coordinator | Reduced | Skip visible | Skip to usable | Graphics cold / warm |
| --- | --- | --- | --- | --- | --- | --- | --- |
| [before 1440](before/profile-1440.json) | 187.9 | 191.9 | 197.5 | 155.6 | 549.3 | 11.8 | 928.4 / 883.2 |
| [before 390](before/profile-390.json) | 162 | 147.3 | 163.3 | 165.7 | 233.4 | 14.6 | 461.4 / 778.5 |
| [after 1440](after/profile-1440.json) | 269.6 | 286.6 | 252.3 | 264.2 | 511.9 | 14.5 | 1132 / 1235.1 |
| [after 390](after/profile-390.json) | 176.5 | 242.7 | 155.2 | 165.1 | 435.8 | 13.9 | 733.4 / 918.8 |

### Consecutive builds · 5177

| Profile | Direct | Return | Coordinator | Reduced | Skip visible | Skip to usable | Graphics cold / warm |
| --- | --- | --- | --- | --- | --- | --- | --- |
| [before 1440](pair/before-1440.json) | 163.8 | 103.9 | 163.1 | 150.4 | 262.4 | 18.4 | 858.4 / 793.9 |
| [before 390](pair/before-390.json) | 164.3 | 133 | 150.2 | 154.7 | 218.5 | 14.0 | 636 / 735.2 |
| [after 1440](pair/after-1440.json) | 182.2 | 190.5 | 154.8 | 172.4 | 282.4 | 17.0 | 616.3 / 903.1 |
| [after 390](pair/after-390.json) | 169.2 | 147.2 | 162.9 | 179.8 | 243.3 | 9.9 | 473.2 / 750.2 |

## Request start times and navigation candidates

Milliseconds from navigation for matching city poster, async JS and binary model. Parse and Studio setup are durations from the new marks. LCP observations come from Chromium in the probe context. The last candidate was the appropriate city poster in the first pair except for desktop direct links, which ended on the hem. These local candidates describe this page load only. Both direct and reduced entries in the new build avoid scene requests for the full observation.

### First pair · 5176

| Profile | Poster | Scene | GLB | Parse / setup | LCP cold / return / direct / reduced |
| --- | --- | --- | --- | --- | --- |
| [before 1440](before/profile-1440.json) | 392 | 454 | 635 | unmarked | 532 / 252 / 244 / 212 |
| [before 390](before/profile-390.json) | 130 | 166 | 312 | unmarked | 188 / 168 / 184 / 184 |
| [after 1440](after/profile-1440.json) | 106 | 349 | 222 | 54.3 / 18.3 | 464 / 372 / 364 / 348 |
| [after 390](after/profile-390.json) | 100 | 297 | 205 | 20.6 / 22.4 | 332 / 276 / 204 / 184 |

### Consecutive builds · 5177

| Profile | Poster | Scene | GLB | Parse / setup | LCP cold / return / direct / reduced |
| --- | --- | --- | --- | --- | --- |
| [before 1440](pair/before-1440.json) | 153 | 198 | 554 | unmarked | 260 / 156 / 228 / 212 |
| [before 390](pair/before-390.json) | 127 | 161 | 505 | unmarked | 180 / 152 / 188 / 176 |
| [after 1440](pair/after-1440.json) | 53 | 200 | 141 | 28.9 / 7.6 | 256 / 240 / 236 / 220 |
| [after 390](pair/after-390.json) | 60 | 170 | 113 | 14.2 / 12.1 | 192 / 168 / 192 / 200 |

## Bytes observed by the page

Each asset cell gives summed Resource Timing `encodedBodySize / transferSize` in bytes under `/assets/`. These loopback responses have no HTTP gzip or Brotli. Transfer includes browser estimates for headers. A worker-served resource can report zero transfer even when the worker fetched bytes. Document, API, service-worker-internal and install requests are outside these page totals. In particular the first original cold GLB reported zero transfer and 2,065,528 encoded bytes through the worker. Compare request presence and encoded bytes before drawing conclusions about network cost. Deployed compression and first-install wire traffic are unmeasured.

The last two columns report actual recorded WebGL2 `bufferSubData` counts and mean bytes per film submission. These are CPU-side API calls, independent of resource transfer. Raw frames also retain allocations.

### First pair · 5176

| Profile | Cold | Return | Direct | Reduced | Film uploads | Bytes per film submission |
| --- | --- | --- | --- | --- | --- | --- |
| [before 1440](before/profile-1440.json) | 4321233 / 2069819 | 4131747 / 0 | 4131747 / 2069819 | 1075064 / 1078364 | 278 | 27186 |
| [before 390](before/profile-390.json) | 4278507 / 2027093 | 4089021 / 0 | 4089021 / 2027093 | 1032338 / 1035638 | 457 | 15052 |
| [after 1440](after/profile-1440.json) | 4340779 / 4139989 | 4136389 / 0 | 1078213 / 1081213 | 1078213 / 1081213 | 128 | 9629 |
| [after 390](after/profile-390.json) | 4298053 / 4097263 | 4093663 / 0 | 1035487 / 1038487 | 1035487 / 1038487 | 236 | 9451 |

### Consecutive builds · 5177

| Profile | Cold | Return | Direct | Reduced | Film uploads | Bytes per film submission |
| --- | --- | --- | --- | --- | --- | --- |
| [before 1440](pair/before-1440.json) | 4321233 / 2069819 | 4131747 / 0 | 4131747 / 2069819 | 1075064 / 1078364 | 298 | 27375 |
| [before 390](pair/before-390.json) | 4278507 / 2027093 | 4089021 / 0 | 4089021 / 2027093 | 1032338 / 1035638 | 457 | 15041 |
| [after 1440](pair/after-1440.json) | 4340779 / 4139989 | 4136389 / 0 | 1078213 / 1081213 | 1078213 / 1081213 | 210 | 9867 |
| [after 390](pair/after-390.json) | 4298053 / 4097263 | 4093663 / 0 | 1035487 / 1038487 | 1035487 / 1038487 | 316 | 8993 |

## Active work by phase

Counts are submissions. Gaps in milliseconds use nearest rank over consecutive timestamps inside each group. Film includes every in-film gap including startup stalls and phase boundaries. Subgroups are transport intervals below 6.30 seconds, 6.30–10, 10–13.65 and 13.65 through the commit. Site begins with a separate inspection after a deliberate home dwell and a full-page capture. That dwell remains in the raw record. No stall threshold is applied. These unrecorded phase windows differ from the phase flags in the recorded continuity test.

### First pair · 5176

| Profile | Phase | Count | p50 | p95 | Max | bufferSubData | Bytes | DPR start / end |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| [before 1440](before/profile-1440.json) | Film | 238 | 78.2 | 105.4 | 208.1 | 278 | 6470316 | 1 / 0.65 |
| [before 1440](before/profile-1440.json) | Macro | 98 | 48.2 | 114.1 | 208.1 | 147 | 4627800 | 1 / 0.65 |
| [before 1440](before/profile-1440.json) | City | 71 | 48.3 | 86.1 | 94.2 | 77 | 1286304 | 0.65 / 0.65 |
| [before 1440](before/profile-1440.json) | Handoff | 41 | 92.0 | 103.1 | 105.4 | 52 | 539244 | 0.65 / 0.65 |
| [before 1440](before/profile-1440.json) | Arrival | 28 | 87.1 | 100.3 | 116.1 | 2 | 16968 | 0.65 / 0.65 |
| [before 1440](before/profile-1440.json) | Site | 21 | 84.7 | 94.5 | 99 | 41 | 331044 | 0.65 / 0.65 |
| [before 390](before/profile-390.json) | Film | 472 | 36.8 | 55.8 | 109.1 | 457 | 7104780 | 1 / 0.8 |
| [before 390](before/profile-390.json) | Macro | 215 | 25.9 | 58.2 | 109.1 | 214 | 3723600 | 1 / 0.8 |
| [before 390](before/profile-390.json) | City | 126 | 26.0 | 51.6 | 75.5 | 139 | 2302692 | 0.8 / 0.8 |
| [before 390](before/profile-390.json) | Handoff | 78 | 46.7 | 57.8 | 61.6 | 100 | 1044552 | 0.8 / 0.8 |
| [before 390](before/profile-390.json) | Arrival | 53 | 45.9 | 52.2 | 54.5 | 4 | 33936 | 0.8 / 0.8 |
| [before 390](before/profile-390.json) | Site | 34 | 43.8 | 47.6 | 51.4 | 67 | 540708 | 0.8 / 0.8 |
| [after 1440](after/profile-1440.json) | Film | 210 | 86.5 | 143.7 | 384.4 | 128 | 2022132 | 1 / 0.65 |
| [after 1440](after/profile-1440.json) | Macro | 85 | 50.8 | 173.8 | 384.4 | 63 | 1096200 | 1 / 0.65 |
| [after 1440](after/profile-1440.json) | City | 60 | 51.3 | 115.5 | 153.3 | 42 | 730800 | 0.65 / 0.65 |
| [after 1440](after/profile-1440.json) | Handoff | 37 | 99.8 | 114.9 | 116.6 | 23 | 195132 | 0.65 / 0.65 |
| [after 1440](after/profile-1440.json) | Arrival | 28 | 91.3 | 103.1 | 110.9 | 0 | 0 | 0.65 / 0.65 |
| [after 1440](after/profile-1440.json) | Site | 21 | 84.3 | 99.9 | 104.0 | 21 | 178164 | 0.65 / 0.65 |
| [after 390](after/profile-390.json) | Film | 393 | 44.3 | 65.2 | 153.3 | 236 | 3714096 | 1 / 0.8 |
| [after 390](after/profile-390.json) | Macro | 167 | 27.5 | 78.6 | 153.3 | 116 | 2018400 | 1 / 0.8 |
| [after 390](after/profile-390.json) | City | 110 | 29.3 | 53.8 | 114.4 | 76 | 1322400 | 0.8 / 0.8 |
| [after 390](after/profile-390.json) | Handoff | 70 | 52.4 | 64.0 | 75.7 | 44 | 373296 | 0.8 / 0.8 |
| [after 390](after/profile-390.json) | Arrival | 46 | 51.5 | 61.9 | 66.9 | 0 | 0 | 0.8 / 0.8 |
| [after 390](after/profile-390.json) | Site | 34 | 42.4 | 50.3 | 50.4 | 34 | 288456 | 0.8 / 0.8 |

### Consecutive builds · 5177

| Profile | Phase | Count | p50 | p95 | Max | bufferSubData | Bytes | DPR start / end |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| [before 1440](pair/before-1440.json) | Film | 255 | 70.9 | 98.1 | 211.3 | 298 | 6980736 | 1 / 0.65 |
| [before 1440](pair/before-1440.json) | Macro | 106 | 45.6 | 101.7 | 211.3 | 160 | 5061000 | 1 / 0.65 |
| [before 1440](pair/before-1440.json) | City | 72 | 46.3 | 83.1 | 98.2 | 78 | 1303704 | 0.65 / 0.65 |
| [before 1440](pair/before-1440.json) | Handoff | 46 | 80.4 | 88.9 | 90.8 | 58 | 599064 | 0.65 / 0.65 |
| [before 1440](pair/before-1440.json) | Arrival | 31 | 80.8 | 89.5 | 93.8 | 2 | 16968 | 0.65 / 0.65 |
| [before 1440](pair/before-1440.json) | Site | 21 | 81.0 | 89.5 | 97.1 | 41 | 331044 | 0.65 / 0.65 |
| [before 390](pair/before-390.json) | Film | 470 | 36.6 | 57.6 | 99.2 | 457 | 7069116 | 1 / 0.8 |
| [before 390](pair/before-390.json) | Macro | 210 | 26.9 | 60.6 | 99.2 | 209 | 3636600 | 1 / 0.8 |
| [before 390](pair/before-390.json) | City | 126 | 25.6 | 50.2 | 73.5 | 139 | 2302692 | 0.8 / 0.8 |
| [before 390](pair/before-390.json) | Handoff | 82 | 45.5 | 51.8 | 59.0 | 105 | 1095888 | 0.8 / 0.8 |
| [before 390](pair/before-390.json) | Arrival | 52 | 46.2 | 52.7 | 58.3 | 4 | 33936 | 0.8 / 0.8 |
| [before 390](pair/before-390.json) | Site | 37 | 39.3 | 47.5 | 51.6 | 73 | 589092 | 0.8 / 0.8 |
| [after 1440](pair/after-1440.json) | Film | 336 | 53.5 | 78.7 | 182.9 | 210 | 3315192 | 1 / 0.65 |
| [after 1440](pair/after-1440.json) | Macro | 137 | 31.5 | 100.3 | 182.9 | 103 | 1792200 | 1 / 0.65 |
| [after 1440](pair/after-1440.json) | City | 100 | 34.6 | 58.7 | 73.3 | 69 | 1200600 | 0.65 / 0.65 |
| [after 1440](pair/after-1440.json) | Handoff | 60 | 60.8 | 71.4 | 76.9 | 38 | 322392 | 0.65 / 0.65 |
| [after 1440](pair/after-1440.json) | Arrival | 39 | 61.9 | 77.9 | 78.5 | 0 | 0 | 0.65 / 0.65 |
| [after 1440](pair/after-1440.json) | Site | 26 | 56.5 | 64.3 | 73.2 | 26 | 220584 | 0.65 / 0.65 |
| [after 390](pair/after-390.json) | Film | 545 | 32.8 | 43.0 | 104.6 | 316 | 4901028 | 1 / 0.8 |
| [after 390](pair/after-390.json) | Macro | 217 | 18 | 61.4 | 104.6 | 150 | 2610000 | 1 / 0.8 |
| [after 390](pair/after-390.json) | City | 152 | 22.4 | 36.7 | 61.9 | 99 | 1722600 | 0.8 / 0.8 |
| [after 390](pair/after-390.json) | Handoff | 109 | 33.9 | 38.6 | 42.5 | 67 | 568428 | 0.8 / 0.8 |
| [after 390](pair/after-390.json) | Arrival | 67 | 35.9 | 41.0 | 45.1 | 0 | 0 | 0.8 / 0.8 |
| [after 390](pair/after-390.json) | Site | 48 | 30.1 | 37.7 | 42.0 | 48 | 407232 | 0.8 / 0.8 |
