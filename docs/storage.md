# Local recovery and report sync

The board comes from a successful API read. Device storage can fail while that board is current. A **Synced** timestamp describes the server read. **Saved on this device** describes one delivery report whose IndexedDB transaction finished. **Report received** means the server accepted the volunteer’s evidence. Only independent receipt confirms delivery and releases the active handoff.

## Recovering a handoff

| Message | Safe next step |
| --- | --- |
| Outcome unknown | Keep this tab open. For a pickup, leave the blankets at the hub until the server confirms collection. Sign in again as the original actor if asked. Choose **Check and retry safely** to send the exact original action and key. |
| Session storage unavailable | Allow storage for this site and check free space. Choose **Retry storage** in the same tab. An action whose pending record could not be written and read back is blocked before dispatch. |
| Device storage unavailable | An unreadable volunteer outbox may contain a report. Keep the browser profile intact, restore storage access, then choose **Retry storage**. Check with the coordinator if storage was cleared or the browser profile changed. |
| Offline instructions unavailable | Keep the live view open. Review the accepted destination online. Restoring cache access helps future offline reloads. |
| Saved action needs review | Retry storage first. Check the handoff and server history with the coordinator. If the action cannot be validated, choose **Review saved action** and either **Keep record** or **I checked activity · Set aside**. Setting it aside preserves the stored value in the same browser storage. It sends no command. |
| Saved on this device | Return to the app with the original account and a working connection. **Try now** requests an immediate attempt. The report keeps the original destination even if custody changed. |
| Session expired | Sign in with the account that created the action. A different account has its own records. |
| Destination disputed, handoff changed or report rejected | Automatic retry has stopped. Review the original destination, versions and custody with the coordinator before a deliberate retry. For a key conflict, check the existing operation. Never generate a replacement key to bypass the conflict. |
| Automatic sending paused after 24 hours | Check the accepted destination and history first. **Try now** retries the original action. **Manage report** offers a separate, confirmed discard of the device copy after reconciliation. Discard cannot undo server work. |

If the browser can no longer recover a record, reconcile physical custody with the coordinator before creating any further action. A missing record or an unsuccessful lookup cannot rule out an in-flight transaction.

## When access changes

A failed network request can leave last-known information available. A board response denying access (401 or 403) closes the private view and removes the tab's markers for reopening offline instructions. It preserves the per-actor intent and report records. A different signed-in actor gets a fresh workspace. A 401 during submission also prompts a board refresh. A disconnected tab cannot learn about another tab signing out until it reaches the service. Close all tabs before handing over a shared device.

The [browser session store](https://developer.mozilla.org/en-US/docs/Web/API/Window/sessionStorage) is scoped to the tab and origin. The practice port has separate storage from the original drive. Reconnect using the original port, account and browser profile. A saved report that is already 24 hours old when the original volunteer signs back in stays paused until they review it and select **Try now**.

## Storage boundaries

- [Network and session code](../apps/web/data.ts) keeps access tokens in memory. Sign-in state may retain an allowlisted internal hash. The server authorizes every command. Each attempt checks the current session against the original organization and subject. The local adapter also checks the expected actor when dispatching a cookie-backed request.
- [Persistence](../apps/web/persistence.ts) opens IndexedDB lazily. A 2.5 second deadline covers opening and transaction completion. A blocked open, failed read or aborted transaction resolves to a degraded state. A malformed record requires deliberate recovery. No request is authorized by a successful individual IndexedDB write alone. The code awaits [transaction completion](https://developer.mozilla.org/en-US/docs/Web/API/IDBTransaction/complete_event).
- Session storage keeps one pending online action per actor under `pending/<organization>/<subject>`. It survives same-tab reloads and sign-in redirects. Keep that tab open until the outcome is known. These actions are never auto-replayed. The controller rechecks the pending slot before dispatch and only clears a matching operation after a definitive response.
- IndexedDB database `warmrelay`, version 1, keeps two stores keyed by organization and subject. The optional `instructions` snapshot contains one collected handoff, its lot, accepted need, collection point and receiving site. It excludes proposals, unrelated missions, activity and incidents. The current tab records the expected mission, destination and versions to reject older instructions if a later cache write fails. The required `reports` outbox keeps one delivery report per volunteer. Coordinator and receiving actions do not depend on this volunteer outbox.
- Both the original unversioned action and the version 1 envelope are validated against command schemas, allowed routes, actor, key and storage kind. Only delivery reports belong in the outbox. Migration adds metadata while retaining the command, path, body, creation time, actor and key. Invalid values remain in place until explicitly moved under a unique `quarantine/<organization>/<subject>/…` key. The interface never renders the invalid payload or submits it.
- Browser data is local to the origin and profile. It can be lost through [quota, eviction or user action](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria). Session storage and its quarantined entries also end with the tab session. The app provides no remote backup for an unsent report. Use a trusted profile and sign out before handing over a device.

## Retry behavior

[The foreground controller](../apps/web/useSync.tsx) distinguishes storage, authentication, server rejection and uncertain transport outcomes. The app retries when a visible board refreshes and when retry timers become due. An online event triggers a fresh API read. Browser connectivity flags alone cannot enable collection.

A single read/write transaction captures or claims a report. A second tab cannot overwrite it or discard it during a live 30 second sending lease. Only the current attempt can complete the record. A crashed tab’s lease expires. Transport ambiguity can still cause repeated network attempts, so the API’s idempotency record remains essential.

A retryable failure starts at 1.5–2 seconds, doubles with jitter and caps at two minutes. The sync metadata keeps the attempt count, last attempt, classification, optional service code and next attempt. HTTP 401 pauses until a fresh authenticated session as the original actor. Business conflicts including destination change, changed custody and key reuse stop automatic replay. Reports at least 24 hours old require human review. Closing the app stops foreground retry. No background delivery is promised.

### Previously affected reports

Open the updated app in the same browser profile and origin, using the original volunteer account. Leave site data in place. The first successful outbox read repairs matching records in the same IndexedDB transaction. If prompted, sign in again. Confirm any disputed destination or expired retry with the coordinator before using **Try now**. An already quarantined entry stays set aside for review.

During `sending`, `lastAttempt` is claim time and `nextAttempt` is lease expiry 30 seconds later. After a failure, `lastAttempt` is the time the failure was observed. The writer sets `nextAttempt` from that timestamp and validates the interval before committing it. Only `retry` uses the backoff deadline for automatic sending. An `auth` claim, including a manual attempt from another tab, requires a session started after the failure. The service separately checks the original actor on every send. A `rejected` record always requires explicit action. The 24-hour limit still uses original creation time. A late outcome must match the sending attempt and original operation.

The previous writer started the clock at claim and ended it after both the request and backoff. The compatibility check only accepts a fully validated version 1 delivery report for this actor in `retry`, `auth` or `rejected`, at attempt seven or later. The start must fall between creation and the current time. The interval must exceed 120 seconds but fit within one lease plus maximum backoff (150 seconds), with at most 120 seconds remaining. Capped backoff was 90–120 seconds. The missing failure time is conservatively bounded by the earlier of the first read and the deadline minus 90 seconds. This bound is saved once so it cannot drift on later reads.

Only that timestamp changes. The deadline, classification, attempt count, code, original key, path, actor, creation time, destination and request body remain intact. The repair sends no new command itself. Unrecognized timing, damaged commands and foreign actors still require review. A failed repair transaction leaves the old record in place. See [paired observations](../EVIDENCE.md#two-repairs) and the [native IndexedDB tests](../tests/e2e/outbox.spec.ts).

## Verification

Run `npm run db` in a separate terminal if DynamoDB Local is not already running. Then run `npx vitest run tests/integration/storage.test.ts`. The suite uses disposable local tables for authenticated projection and lost-response recovery. It separately checks invalid and legacy records, account isolation, denied storage, quarantine, lease age, backoff and pause conditions.

Run the browser suite described in [the project README](../README.md) for real IndexedDB, offline reload, failed open and quota injection, cross-tab capture, actor switching, and exact-key recovery against the local API. Fault injection checks failure paths. It does not establish cloud behavior.
