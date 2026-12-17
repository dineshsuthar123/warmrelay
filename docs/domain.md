# How a blanket moves

WarmRelay tracks one blanket SKU in whole items for one organization and its winter campaign. Timestamps in storage use UTC. The Delhi sample drive uses India Standard Time in the interface. All sample people, places and counts are fictional.

## What the numbers mean

A mission commits one quantity `q` against one lot and one accepted need. The person picking up cannot change that quantity later. A report describes an observation. Only an authorized receipt or a confirmed full return moves collected units out of transit.

| Action | Required state | Lot movement | Need movement | New state |
| --- | --- | --- | --- | --- |
| Claim | Empty volunteer slot | Available → reserved | Open balance → reserved | RESERVED |
| Cancel before deadline | RESERVED | Reserved → available | Reserved → open balance | CANCELLED |
| Expire at or after deadline | RESERVED | Reserved → available | Reserved → open balance | EXPIRED |
| Review revised need | RESERVED | None | None | RESERVED |
| Confirm collection | RESERVED | Reserved → in transit | Reserved → in transit | IN_TRANSIT |
| Propose another destination | IN_TRANSIT | None | None | IN_TRANSIT |
| Accept the exact proposal | IN_TRANSIT | None | Original transit → original balance and new balance → new transit | IN_TRANSIT |
| Report delivery | IN_TRANSIT | None | None | DELIVERY_REPORTED |
| Confirm full receipt | IN_TRANSIT or DELIVERY_REPORTED | In transit → delivered | In transit → fulfilled | DELIVERED |
| Confirm physical return | IN_TRANSIT or DELIVERY_REPORTED | In transit → available | In transit → open balance | RETURNED |
| Flag incident or add late evidence | Relevant mission | None | None | Unchanged |

All movement arrows represent the full mission quantity. An inspected lot starts entirely available. A coordinator can write off available units with a reason. A fresh inspected lot records additional stock. A mismatch in transit creates an incident, leaving the count unresolved. There is no partial acceptance, partial return, in-transit write-off or general dispute settlement in this release.

## Conservation and custody

1. **INV-1.** For each lot, `received = available + reserved + inTransit + delivered + writtenOff`. All buckets are nonnegative integers.
2. **INV-2.** For each need, `target = reserved + inTransit + fulfilled + openBalance`. Only the balance is signed. Amending a target adds the target delta to the balance. Prior receipts remain factual even when the new target is zero.
3. **INV-3 and INV-4.** Reserved counts equal the sum of RESERVED missions. Transit counts equal the sum of IN_TRANSIT and DELIVERY_REPORTED missions. Group by lot and by current need separately. A proposal has no claim on the suggested destination.
4. **INV-5 and INV-6.** A member has either one active mission ID or no slot attribute. Reservation checks absence. Each terminal transition verifies the slot still points at its own mission before removing the attribute.
5. **INV-7.** A successful command, its audit event and its replay result commit together. Concurrent duplicate attempts converge on the persisted result.
6. **INV-8.** Expiry and cancellation require RESERVED in the write condition. A timer cannot reclaim goods after collection.

The unmet amount is `max(0, openBalance)`. Excess is `max(0, -openBalance)`. The part of excess still committed is `min(reserved + inTransit, excess)`. Historical excess is `max(0, fulfilled - target)`. For example, reducing a request from 12 to zero after collection creates 12 units of active excess. If the site confirms receipt anyway, active excess becomes zero and historical excess becomes 12.

## Matching and changes

Suggestions re-evaluate the current clock, exact SKU and unit, inspected stock, location and lot windows, open status, receiving window, confirmation validity and remaining demand. High urgency ranks first, followed by earliest closing time, oldest confirmation and stable need and lot IDs. Quantity is bounded by availability, balance and any declared carrying capacity. Matches share supply and demand, so adding their quantities would double count.

The reservation transaction checks those conditions again. The server evaluates pickup strictly before the earlier of the collection closing time and the configured deadline, normally 15 minutes. Expiry becomes eligible at equality. Evaluation and commit are separate instants. Both actions guard the same version, state, slot and counters. The first valid commit wins. Delayed maintenance can temporarily leave stock reserved. The worker follows paginated mission queries and rechecks each candidate through the transaction path. Reservations have no DynamoDB TTL.

Every mutation of an existing entity increments its version. Material edits to target, status, window, validity or instructions increment the need's requirements revision. Other volunteers consuming capacity leave the revision unchanged. A revised reserved mission requires review while the request is open and valid, and the signed balance must be at least zero. Its quantity is already counted in reservations. With negative balance, cancel whole reservations until commitments fit. After pickup, a target reduction changes demand only.

A coordinator may propose a compatible destination for the entire in-transit quantity. Acceptance checks the current mission version, exact active proposal ID, original assignment, proposal expiry, destination revision and full capacity. The lot stays untouched. A failed acceptance preserves the original assignment. A successful delivery report invalidates a pending proposal.

A delayed report keeps the actor, captured version, original need and device time. A harmless proposal change can be tolerated while the accepted destination remains unchanged. A report for a former accepted need creates an incident. A never-assigned destination is rejected. Late evidence matching a confirmed receipt adds an event only. Evidence contradicting a return raises attention without changing terminal state or touching a newer slot. The server records reported and confirmed times separately. An authorized statement cannot independently prove a physical handover.

## Storage and commit boundary

The service uses a single DynamoDB table. The server chooses `PK = ORG#<organization>`. The demo uses `ORG#demo`. Each row has the winter campaign ID. The sort key determines the access pattern.

| Sort key | Purpose |
| --- | --- |
| CONFIG#winter | Demo marker, active status and reset generation |
| MEMBER#subject | Active role, assigned sites, version, optional capacity and slot |
| LOCATION#id, LOT#id, NEED#id | Immutable points and stock identity, changing balances |
| MISSION#id | Custody, accepted destination, previous need IDs and one pending proposal |
| EVENT#time#id | Append-only through the application, newest first |
| INCIDENT#id | Unresolved facts including reported quantity or original destination |
| IDEMPOTENCY#actor#command#key | Canonical hash, bounded result, role, applicable site and retention date |

The [command handler](../services/api/index.ts) first reads the operation, active membership, campaign and initial references in a transactional read. Reservation includes the lot and need in that read. A mission action resolves the assignee, lot and current need from the mission. Additional transactional reads load the remaining references.

The [transaction builder](../services/api/store.ts) emits one conditional put or check per distinct key. It verifies every previously observed version and relevant state, quantity, role, site assignment and slot. New items require absence. This guards the full read set even when references required multiple reads. The actor and assignee share a single transaction action when they are the same member. A conflict triggers a fresh read and fresh business checks with randomized backoff, up to ten retries. A changed material decision fails visibly. An unresolved storage error becomes retryable HTTP 503. See [DynamoDB transaction semantics](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/transaction-apis.html).

## API and retries

The [OpenAPI document](../packages/contracts/openapi.json) lists paths under `/api/v1`. [Runtime schemas](../packages/contracts/index.ts) reject extra fields, client-supplied authority and invalid quantities. A successful mutation returns HTTP 200 and `{id, command, outcome}`. The ID names the affected resource. Conflict and validation responses include a code, detail, request ID and retry guidance.

Generate one UUID per deliberate action and send it as `Idempotency-Key`. The command uniquely identifies its method and route template. The hash includes that command, the target ID and the strict schema's normalized payload, including reviewed versions. The generated resource ID is stable across retries. Reusing a committed key with different valid input returns HTTP 409. Business rejections and transient failures do not create operation records.

After response loss, look up `GET /operations/{command}/{key}` or send the exact request again. A missing lookup alone does not rule out an in-flight transaction. Always read the latest board after a replay. A previously successful reservation may already have expired. Operation records carry a 30-day retention date and remain replayable while present. Demo records stay until reset or teardown. The automatic offline replay window is limited to 24 hours. Only a delivery report after online pickup is eligible for offline capture.

## Access boundaries and scale

The deployed adapter consumes the API Gateway JWT authorizer context and checks access-token use, issuer, client, scope, subject and expiration. The application reads membership from the configured partition. Active status, role and applicable site are checked again for operation lookups and replays. The loopback-only session adapter for local test accounts has a separate entry point.

Volunteers reserve for themselves and see only their own missions. Receiving staff can create or amend needs and confirm receipt only at assigned receiving sites. The coordinator can confirm on behalf of a site with an audit reason. Full returns require the coordinator, the originating collection point and a reason. Neither confirmation is permitted for the assigned volunteer, even if that account later changes roles. The public demo projection removes membership subjects, personal names, free-text instructions, private notes and reasons.

A board uses strongly consistent prefix queries in pages of up to 100 records. It checks the requesting member and campaign again and compares displayed counters and the volunteer slot with the missions before responding. It retries inconsistent projections up to three times. Independent prefix queries can still observe different instants, especially in the activity feed. Only the authoritative transaction can allocate inventory.

This bounded prototype reads up to 500 records per operational kind, 500 recent events and 500 suggestion pairs. A board shows up to 60 authorized events. Individual list reads accept `limit` from 1 to 100, a numeric offset `cursor` and an optional short `q` filter. They return `items` and an optional `nextCursor`. Heavy use would require indexed access patterns and archival. A full operational projection fails visibly instead of returning partial totals. Maintenance and read-only reconciliation follow all pages. There is no nationwide scale or cross-region guarantee.

## Verification and recovery

Run `npm run reconcile` against the local demo when writes are quiet. It checks both equations, mission groupings, terminal receipts and slot references. A discrepancy produces an unsuccessful exit code. It never repairs or overwrites records. Overlapping commands can change records between diagnostic reads, so repeat on a quiet drive before investigating. Inspect the mission, event history and incident facts before authorizing any physical resolution.

The local seed command refuses a populated namespace. The reset command checks the named demo and its trusted demo marker, blocks application writes, refuses active work and clears only that demo partition. Reconcile and archive any needed evidence before reset. A reset intentionally removes history and replay records. Finish pending device reports first. If interruption leaves the configuration in RESETTING, inspect the partial dataset before administrator recovery. Never point demo tooling at ordinary data.

The [independent integration suite](../tests/integration) reconstructs balances and slots from persisted records after contested and generated histories. [DynamoDB Local differs from managed DynamoDB](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/DynamoDBLocal.UsageNotes.html). Run the cloud checks separately before making claims about the deployed system.
