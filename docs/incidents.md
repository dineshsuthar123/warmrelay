# Reviewing a handoff discrepancy

A handoff can have several independent statements. The coordinator reviews one statement at a time. An open statement keeps its own identity even after a full receipt or full return. A confirmed handoff can therefore still need review without putting any blankets back in transit.

## Coordinator procedure

1. Open the handoff and read **all** original statements. Compare each reported count with the full assigned count. A reported zero is a count. A blank reported count means the reporter supplied no count.
2. Compare the reported destination with the current accepted destination. Check the device time, when supplied, separately from the time the server recorded the statement. Offline reports can arrive after another destination accepted the whole bundle.
3. Check the physical evidence. Only a recorded, authorized full receipt or full return on this same mission supports disposition. The confirmer must be independent of the assigned volunteer. Never enter a full confirmation to make a discrepancy disappear.
4. If the evidence explains the statement, write how the discrepancy arose and how the full count was verified. Save the review against that evidence. Check the remaining open statements individually.
5. Keep the statement open if the evidence is absent or inconclusive. Partial delivery, partial return, loss in transit and stock corrections during review are unsupported. Escalate the factual discrepancy to the drive coordinator. A cancelled or expired reservation has no supported physical confirmation and any conflicting statement on it remains open.

The lifecycle is **OPEN → RESOLVED**. There is no separate acknowledgement, bulk close, reopen, or background resolution. The service checks for an explanation with 1–300 characters after trimming. The reviewer is responsible for the explanation's accuracy. The statement keeps its original actor, reason, quantity, destination and timestamps. Disposition stores the reviewer, review time, reason and evidence ID. Each review also appends an audit event with the reviewer's subject and links to the incident, mission and confirmation.

## Access by current membership

| Actor | Read and report | Disposition |
| --- | --- | --- |
| Organization-wide coordinator | Read all statements and evidence in this drive. May report against a mission. | Allowed with evidence, including on their own statement. The assigned volunteer remains disqualified even after a role change. |
| Assigned volunteer | See their own missions and a general attention flag. Submit a problem or a delivery report for their assignment. A delayed report naming a former accepted destination creates a separate statement. | Denied |
| Receiving staff | See missions currently assigned to their sites and a general attention flag. Can report a discrepancy there. A former site loses mission visibility after rerouting. | Denied |
| Public demo | Fictional workflow, sanitized counts and generic status only. No incident rows, statements, review notes, member subjects or real names. | Denied |

Only a coordinator with an empty site list is supported. A coordinator account with a partial site assignment is rejected on reads, writes, operation lookups and replay. All private incident and disposition activity is removed from other roles' responses. Membership is checked before and after constructing the projection. The server chooses the organization partition and verifies the winter campaign.

## API and recovery

All routes below use the `/api/v1` prefix. See the [runtime contracts](../packages/contracts/index.ts) and [OpenAPI document](../packages/contracts/openapi.json).

| Action | Route | Checks and response |
| --- | --- | --- |
| Record a discrepancy | `POST /missions/{id}/incidents` | Supply the current mission version, reason and optional actual count. The saved incident has its own ID and version. |
| List incidents | `GET /incidents` | Coordinator only. Supports `q`, `limit` and `cursor`. Includes resolved statements. The coordinator board also includes `incidents`. |
| Inspect one statement | `GET /incidents/{id}` | Coordinator only. Includes reported and accepted need IDs, original facts, matching evidence, permission and review when present. Look up the handoff by `missionId` for its milestones and related activity. |
| Review one statement | `POST /incidents/{id}/dispositions` | Send exactly `version`, `missionVersion`, `evidenceId` and `reason`. Requires an open statement and current authority. Returns the incident ID, command `dispositions` and outcome `RESOLVED`. |
| Recover a lost response | `GET /operations/dispositions/{key}` | Use the signed-in reviewer and original key. A missing result may still be in flight. Resend only the exact original intent and key. |

Every mutation requires an `Idempotency-Key`. A successful replay returns the saved result. Changed input under a committed key produces `IDEMPOTENCY_KEY_REUSED`. A stale incident or mission version produces `INCIDENT_CHANGED`. Refresh, compare the original and current records, and review the draft before attempting a different decision. `CONFIRMATION_REQUIRED` means the server could not verify the submitted proof. These are HTTP 409 outcomes. Avoid automatic retries of business conflicts.

### What a transaction changes

The [command handler](../services/api/commands.ts) resolves the incident and mission in the current organization. It obtains the confirmation timestamp from the mission's terminal state and loads the exact `EVENT#time#id` row under the same partition. Validation checks the mission, lot, destination, quantity, command, terminal state, timestamp, confirmer, version and stored confirmation ID when present. For legacy missions without a stored event ID, both the projection and the command require exactly one matching event at the recorded time. Two otherwise identical confirmations for the same legacy handoff leave review blocked, even when the caller supplies one of their IDs. Other missions sharing that timestamp are evaluated separately. A later contradictory statement can reference an earlier full confirmation. A fresh custody transition is unnecessary.

A disposition has **seven** distinct transaction keys. Configuration, reviewer membership, mission and evidence are condition checks. The service conditionally updates the incident, appends an event and stores the replay outcome. The stock lot, demand row, volunteer slot and mission stay untouched. The projected attention count and the maintenance metric use open incident rows. This prevents a stale mission note from masking an unresolved statement or keeping a resolved one active.

The [transaction builder](../services/api/store.ts) re-reads all previously discovered keys plus new dependencies together on each expansion. A change restarts the command with the same operation key. This costs additional reads and closes a replay race where a pre-confirmation mission could be combined with a post-confirmation volunteer slot. The final transaction still checks every decision dependency. The largest current command, a coordinator reroute proposal, uses nine distinct read keys and ten write or check actions. See [DynamoDB transaction isolation](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/transaction-apis.html) and [TransactGetItems limits](https://docs.aws.amazon.com/amazondynamodb/latest/APIReference/API_TransactGetItems.html).

### History and scale

- Each operational category supports up to **500** locations, lots, needs, missions or incidents, including terminal and resolved records. The first category exceeding its bound blocks the full projection and dependent details with HTTP 503 `WORKSPACE_LIMIT` and `retryable: false`. This is a read limit. A successful write can put the drive over the limit. Plan headroom before opening new work.
- Stop new allocations if this happens. Preserve the ledger, audit trail, operation keys and pending device reports. Contact the drive administrator with the request ID. Reconcile the records when writes are quiet. A safe expansion needs a tested accounting model for historical totals. The application has no automatic archive, and deleting records or resetting a live drive destroys evidence.
- Interactive history examines the latest **500** events before role filtering. The board includes up to **60** authorized events. Activity pagination cannot reach older history. Full confirmation evidence is retrieved independently. New terminal missions carry a server-only event reference. The [evidence reader](../services/api/incidents.ts) batches referenced events in groups of up to 75. For older missions it looks up events at the exact server timestamp and checks for a unique match. These legacy lookups may be slower. Existing statements use their original `at` timestamp. The API never reconstructs a historical creation date.
- The [maintenance sweep](../services/maintenance/index.ts) follows all mission pages and conditionally expires only due reservations. An already changed candidate is skipped. A broken slot or failed transaction logs the mission ID and error code or class, then processing continues. The sweep emits `ExpiryCandidateFailures` and `ExpiredReservations` and raises an aggregate error on failures. A retry can pick up remaining candidates. The separate `UnresolvedIncidents` count reads all incident pages. The worker never repairs disagreements.

## Local verification

Run `npm test` with DynamoDB Local available on loopback port 8000. The [incident tests](../tests/integration/incidents.test.ts), [operational boundary tests](../tests/integration/operations.test.ts) and [split-read regressions](../tests/integration/split-read.test.ts) use disposable tables and check stored rows. The tests cover role changes during reads and writes, conflicting evidence after reroute or return, same-key and competing reviews, events outside the feed, 500 and 501 missions or incidents, a receipt racing a board read, and failed expiry candidates. [DynamoDB Local differs from the managed service](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/DynamoDBLocal.UsageNotes.html). These tests do not establish cloud performance or deployed authorization.
