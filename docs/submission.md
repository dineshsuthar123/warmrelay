# WarmRelay • Keep every blanket handoff clear, even when the plan changes

A winter collection drive can have enough blankets on paper and still promise the same bundle twice. Once a volunteer collects it, a cancelled request creates a different problem. Who has the blankets, and where should they go?

WarmRelay lets a coordinator record inspected stock and confirmed requests. Volunteers claim pickups online. In the fictional Delhi drive, two volunteers ask for the last 12 blankets at North. One secures them. The other sees eight available at West. When Site A changes its request to zero after pickup, the 12 stay in transit. A coordinator proposes Site B and the volunteer accepts. A delivery report can wait on the phone through a connection loss. Only an authorized full receipt closes delivery. If the count differs, the original statement stays open for the coordinator to compare with full receipt or return evidence. Reviewing an incident never moves stock.

The TypeScript application uses the AWS SDK for DynamoDB transactions that update stock, demand, assignment, history and retry records together. Local tests used DynamoDB Local. The AWS SAM stack defines a private S3 origin behind CloudFront, a Cognito-protected HTTP API, Lambda handlers, DynamoDB, EventBridge Scheduler and CloudWatch. Managed deployment remains unverified.

The prototype covers one campaign and standard blankets. All data is synthetic. The next validation step is to ask a willing drive coordinator to walk through a changed request and a count mismatch.

OpenAI Codex assisted design, implementation, testing, review and documentation. [Credits](../THIRD_PARTY_NOTICES.md) and [AI disclosure](../AI_USE.md) are included.

---

**Owner checklist before submission**

- Keep this repository private. Recheck the [current event rules](https://www.wemakedevs.org/aws/winter/rules) for source availability, recording length and access before any submission. Obtain explicit permission for any publication or visibility change.
- Confirm registration, check-in and verification personally. The general rules permit student verification before or after submitting. The Amazon fast-track section requires prior verification. Clarify any eligibility question directly with the organizer. No outcome is guaranteed.
- Complete [AWS verification](deployment.md). Update the deployment sentence above only after observing the result. Record the [actual AWS demonstration](demo.md), upload a public or unlisted YouTube video under three minutes and check its playback signed out.
- Verify all submission links without a session, submit once using the official [Winter Hacks page](https://www.wemakedevs.org/aws/winter) and retain the confirmation. Internal target is 20 December 2026 at 20:00 IST. Check the organizer's displayed deadline before submitting.
