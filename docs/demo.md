# Demonstration plan

The [captioned local browser rehearsal](../evidence/local-walkthrough.mp4) is a 71-second development artifact. It uses DynamoDB Local and scripted browser actions. The event version still needs a real AWS environment and an under-three-minute YouTube recording.

## Before recording

- Deploy, provision and verify a fresh isolated stack using the [runbook](deployment.md). Use only fictional data. Keep a second stack for tests that consume demo stock. Confirm reservations and receiving windows are current.
- Prepare authenticated profiles for the coordinator, both volunteers and both receiving accounts. Keep passwords, tokens, account and resource identifiers, browser history and cloud account menus out of frame. Verify the preview in a signed-out profile.
- Open both volunteer reviews before either claims. Keep the winning profile ready at phone width. Install the shell online first. Test the network disconnect and same-actor sign-in on a rehearsal run.
- Prepare sanitized, dated test output showing actual counts, the tested commit and environment. Prepare a tightly cropped view of deployed CloudFormation resources or CloudWatch activity linked to the demonstrated handoff. Avoid presenting a diagram as cloud evidence.

## 170-second cut

| Time | Screen and action | Spoken line |
| --- | --- | --- |
| 0:00–0:15 | Coordinator board and inspected stock | “A winter drive needs to know how many blankets it can promise and who can confirm that they arrived. This Delhi drive is fictional.” |
| 0:15–0:45 | Two profiles claim North to A. Show the winner and West alternative | “Both volunteers saw 12. Stock and demand move together. One claim succeeds and the other volunteer can still take eight from West.” |
| 0:45–1:00 | Confirm collection online and show 12 in transit | “We wait for acknowledgement before handing anything over. A lost response can be checked with the same operation.” |
| 1:00–1:30 | Site A changes its target to zero. Coordinator proposes B. Winner accepts | “Site A has closed its receiving room. Nothing came back to the collection point. The volunteer sees both destinations and accepts B after a fresh capacity check.” |
| 1:30–1:55 | Disconnect after collection, save a report, reload, reconnect and authenticate if needed | “This report is saved on the phone. After reconnection the server receives it. We still need the site's confirmation.” |
| 1:55–2:15 | Site B confirms all 12. Show board and activity | “The receiving team has counted the full bundle. We have eight available, twelve confirmed and a record of who reported and who confirmed.” |
| 2:15–2:35 | Show actual deployed AWS resources and test results with environment labels | “Here is the deployed API and the transaction store behind this handoff. This check shows how many claims committed and what a retry changed.” State the observed values only. |
| 2:35–2:50 | Return to the board | “One drive, one campaign and blankets counted individually. Next we want a coordinator to test this workflow when a bundle arrives short.” |

## Final review

Check duration, sound, mobile text, captions, redactions, fixture labels, the visible AWS segment and permission to share. Confirm the repository and YouTube URLs work without signing in. Keep a buffer for upload processing. See the [owner checklist](submission.md) before entering the event.
