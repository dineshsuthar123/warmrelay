# Independent implementation review

A second coding agent wrote the tests from the product contract and challenged the implementation against stored data. No human user study was part of this review.

## Independent follow-up on 19 December

A reviewer forced a need amendment and write-off between the ledger and event queries against DynamoDB Local. The old response could pair a request for 12 with the change to zero, or show 8 available alongside a write-off that left 7. The reviewer repeated both probes after the fix and observed 0 and 7. The new [split-read tests](../tests/integration/split-read.test.ts) also force a concurrent location creation.

Separate probes found that duplicate legacy evidence could be selected by ID and a pre-collection version could advance a collected handoff. [Incident regressions](../tests/integration/incidents.test.ts) now cover both. A reported device time remains a statement by the volunteer. The server uses its own pickup version to identify reservation-era reports on new pickups. A browser regression also covers manual same-key replay after sign-in beyond the automatic retry window. See [browser review](ux-review.md) for the authorization, header and recovery findings.

## Workbench upgrade

The review began with a clean checkout matching `1660204`. The [baseline repeat](../evidence/upgrade/before/validation.txt) exposed one duplicate return receiving a 409 among concurrent same-key successes. The original 42 cases were retained. A separate agent added [forced interleavings](../tests/integration/split-read.test.ts) for the gap between transactional reads and for an event arriving after a board projection read. The expansion now re-reads the combined dependencies before applying business checks. A newer event cannot accompany an older assignment version on the board.

The [incident suite](../tests/integration/incidents.test.ts) checks conflicting statements, authoritative evidence, independent reviewers, tampering, scope, concurrent decisions, revocation and replay. The [operations suite](../tests/integration/operations.test.ts) exercises 500/501 operational rows, a confirmation outside the recent history, and independent expiry progress after a failure. A separate storage review covered device failure, account isolation, payload versions and same-key recovery in [storage tests](../tests/integration/storage.test.ts).

The independent [Chromium review](ux-review.md) caught wrapping, stale messages and a misleading status on a reduced target. The release run includes an extra check for an unsent volunteer note surviving a remote terminal receipt. See [current results](../EVIDENCE.md). The remainder of this page describes the original review.

## How to reproduce

Start DynamoDB Local using `npm run db` and run `npm test -- --reporter=verbose` in another terminal. The database tests pin the endpoint to loopback and create a fresh `WarmRelayTest<uuid>` table per case. They delete only that generated table. The tests call the application handler and maintenance worker directly. The Lambda authorization cases supply synthetic API Gateway contexts.

The review run on 17 December 2026 used Windows, Node 24.23.0, Vitest 5.1.2 and DynamoDB Local 3.3.1. All 42 cases in five files passed locally. The [release evidence](../EVIDENCE.md) records the integrated build and browser results.

## What was checked

| Contract risks | Independent observations and tests |
| --- | --- |
| 1–5, 7–9, 16–17, 23–24 | [Transactions](../tests/integration/transactions.test.ts) checks 20 distinct claimants against 10 available and against 5 open demand units. Exactly 10 and 5 respectively committed. One volunteer claiming two lots got one slot. Twenty submissions of one intent produced one mission, one audit event and one operation. Changed quantity, destination or revision under that key failed. |
| Deadline and revocation races | A test hook pauses an already evaluated transaction before its conditional commit and lets a competitor commit first. Pickup and expiry each won in separate orderings. A stale worker finished after a new reservation without releasing its slot. Revoking membership or changing site scope between read and commit prevented the stale write. Competing receipt and return produced one terminal outcome. |
| 6, 22 | A deliberate pre-commit exception produced a retryable 503 and preserved the key for a successful retry. The same stored result replayed with the clock advanced 31 days. Loss of an HTTP response after commit is a separate browser check. [Lambda checks](../tests/integration/authorization.test.ts) reject expired, missing, wrongly scoped and mismatched claims, headers posing as local identity and developer endpoint overrides. |
| 10–15, 20–21, 25 | [Changed needs and custody](../tests/integration/changes.test.ts) tests overcommit, review with zero open balance, factual receipt after closure, proposal replacement, concurrent loss of capacity, report versus reroute in both orders, mismatched quantities and write-offs. A late same-site report left receipt intact. Reports contradicting a return or naming the former site created incidents and preserved the original statement. |
| 18, 22, 26 and access controls | [Access tests](../tests/integration/access.test.ts) exercise invalid quantities, malicious payload fields, real records under a foreign partition, guessed IDs, ownership, site-scoped activity, operation replay after role changes and self-confirmation after a role change. They also check sanitized preview, pagination, reset refusal and read-only reconciliation against deliberate drift. |
| 19 and INV-1 through INV-8 | [Item model](../tests/integration/model.test.ts) tracks 20 individual blanket tokens across three seeded histories, each with seven missions and 23 operations. It derives expected counts independently at every transition, replays intents and compares the predictions to consistent reads of persisted rows. |

The [fixture](../tests/integration/fixture.ts) also reconstructs live slots, physical counts and signed demand across assignments, including after races. Rejected writes are checked against full before/after records. The concurrency runner prints the first wave and allows up to three sequential retries only on 429 or 503 using the original key. The deliberate corruption and pre-commit fault cases can emit diagnostic warnings during a verbose run.

## Findings and limits

- Separate board queries could straddle a custody change. The API now cross-checks counts and assignment, checks membership again and uses bounded retries. A test with contradictory counters confirms that persistent disagreement returns a retryable error. The board remains a polling projection. The command transaction decides ownership.
- A fabricated destination could be treated as evidence. The server now checks that the destination was actually assigned and retains genuine former-destination reports for review. Receiving history checks cover the old and new sites.
- A late incident could change a displayed return time derived from the last edit. A dedicated return timestamp is now preserved and tested alongside the receipt timestamp.
- Concurrency and model runs are finite samples. DynamoDB Local does not establish managed service behavior under contention. Simulated authorizer contexts do not exercise token signing, API Gateway configuration, Cognito login, CloudFront or S3 access. Those require an isolated, authorized deployment.
