# Earlier rerouting rehearsal · 2 minutes 40 seconds

The [Winter Hacks submission](submission.md) follows a shorter handoff and shows the AWS tooling. This alternate scenario covers a destination change and a recount.

[Watch the captioned local rehearsal](../evidence/upgrade/after/local-walkthrough.mp4). The 94.36-second MP4 is a silent, scripted Chromium recording of the local product using DynamoDB Local and fictional data. Playwright changes signed-in profiles between scenes and drives the interface. A second browser context races the visible volunteer. The rehearsal intentionally drops the pickup response after a real commit, disconnects the reporting browser, and adds a count discrepancy before receipt. FFmpeg appends a caption strip. The recount is part of the fictional scenario. The API records the actors’ statements and cannot verify physical events itself.

## Set up

Follow the [practice drive instructions](../README.md) for a fresh disposable drive with current receiving windows. For the sample on port 5175, open [local accounts](http://127.0.0.1:5175/__local). Leave any active drive intact. Keep separate browser profiles for both volunteers, the coordinator and both sites. Load the volunteer shell online first. Open the same North to A match in both volunteer profiles. Show **Local demonstration • fictional data** while demonstrating locally. Recheck the event requirements before recording for submission. The [AWS checks](deployment.md#continuation-checklist) must precede any deployed demonstration.

## Script

| Time | Show | Say |
| --- | --- | --- |
| 0:00–0:20 | Overview. Expand Site A. | “Three sites have asked for 32 blankets. North and West have 20 ready. These six possible matches share the same blankets. No one has claimed a pickup yet.” |
| 0:20–0:40 | Claim North’s 12 in both profiles. Show the loser’s current alternatives. | “Two volunteers chose the same bundle. The first claim reserves all twelve and commits them to Site A. The other volunteer can still pick up eight at West.” |
| 0:40–1:00 | Confirm collection online. At A amend 12 to 0. Pause on the impact preview, then save. | “We wait for the server to confirm collection. Now the receiving room closes. The preview shows who has all twelve. Changing the request keeps that custody record intact.” |
| 1:00–1:30 | Review destination. Compare C and B. Propose B. Switch to the winner and accept. | “Site C can take only eight. Site B can take twelve. The coordinator proposes B. Site A stays accepted and B’s capacity stays available. When the volunteer accepts, the server checks the proposal and capacity again. Now the commitment moves to B.” |
| 1:30–1:55 | Disconnect after collection. Report at B. Reload. Reconnect and sign in again if prompted. | “The volunteer has handed over the bundle. This first message means the phone saved the report. It keeps the original destination through a reload. Now the server has acknowledged it. The receiving team still needs to confirm the count.” |
| 1:55–2:20 | At B report an initial count of 11. Recount to 12. Acknowledge all 12 and confirm. Show Activity. | “The first count is short. That statement stays on record. The team finds a folded blanket inside another and verifies all twelve. An independent receipt closes the handoff. Eight remain available.” |
| 2:20–2:40 | Exceptions. Compare the original count and receipt. Explain the difference. Show dated verification. | “The coordinator links this review to the receipt. It closes one discrepancy without moving any stock. Without proof, it stays open. These checks ran against DynamoDB Local. Verification on AWS is still pending.” |

For a verified cloud recording replace the final local status with observed results and show actual sanitized deployment evidence. Keep tokens, passwords, private notes, account menus and unrelated browser tabs off screen. Check duration, readable captions, playback and sharing authorization before any upload. [Winter Hacks local demonstration](submission.md)
