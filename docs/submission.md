# WarmRelay · Winter Hacks 2026

A shelter asks for twelve blankets before morning. A volunteer messages “delivered” just as the connection drops. Should the next shift cross the request off its list?

WarmRelay gives the coordinator, volunteer and receiving desk a shared answer. Its Warmth Atlas turns a blanket into a map of collection points and shelters. In our fictional Delhi drive, three sites request 32 blankets and only 20 are ready. Asha claims 12 for Site A and confirms collection online. Her offline delivery report survives a reload. When it syncs, the blankets stay in transit until Leela at Site A confirms all 12. The final stitch closes on that acknowledgement.

The AWS SDK for JavaScript v3 writes the handoff, stock, demand, activity and retry record together in DynamoDB Local. Reconciliation found 8 available, 12 received and zero discrepancies. AWS SAM CLI validated the template and built both Lambda packages locally. Managed deployment is pending.

OpenAI Codex assisted design, engineering, testing, documentation and video production. OpenAI image generation supplied textile artwork. Kokoro generated the narration. Credits and licences are in AI_USE.md and THIRD_PARTY_NOTICES.md.

## Reproduce the local handoff

Follow the [local setup](../README.md#try-it-locally) with a fresh drive. The roles below are fictional local sessions. The example uses a new practice namespace on port 5198. If that port has been seeded, choose another unused practice port throughout. Never reset another drive to replay this example.

| Step | Action | What the recording showed |
| --- | --- | --- |
| 00:00 | Watch the opening, then sign in as Mira | The introductory handoff is an illustration. The operational overview reads the drive. |
| 00:17 | Inspect Site A and compare both sources | 12 needed at A. North has 12. West has 8. Looking holds no stock. |
| 00:36 | As Asha, open the North bundle, claim 12 and confirm collection online | 12 reserved, then 12 in transit. 8 still available. |
| 01:04 | After the service worker is ready, go offline, report delivery, reload and reconnect as Asha | The device retains the report. One report reaches the server. No receipt yet. |
| 01:26 | As Leela at A, review the arrival, attest to all 12 and confirm | The server acknowledges the receipt. The last stitch closes. |
| 01:50 | As Mira, inspect the remaining stock | 8 available, 12 received, 0 reserved, 0 in transit. |
| 01:59 | Read the records using the [SDK store](../services/api/store.ts) and run reconciliation | One delivered mission, two lots, three needs and no discrepancies. |
| 02:19 | Inspect the [SAM template](../infra/template.yaml), validate and build | The local build produced the API and maintenance bundles. |

The demo used the application and tests at `7d8f2edf2d4440066bc8ff8df5928e3b0d4e0bc0` on `experience/opening-and-origins`. The opening footage comes from the [earlier local qualification](../EVIDENCE.md). The recorded handoff ran separately on 20 December 2026. Playwright drove Chromium with desktop and emulated mobile viewports. Browser offline mode simulated a connection loss. These were local sessions, with no live Cognito or hosted service involved.

### Check the ledger and build locally

Use the port for the drive you just exercised. The repository's reconciliation command reads through the same AWS SDK. The video also shows a small recording-time readout of those rows from a separate process. Its path under `.local` is outside the repository.

```powershell
npm.cmd run reconcile -- --practice 5198
node infra/build.mjs
sam validate --lint --template-file infra/template.yaml --region ap-south-1
sam build --template-file infra/template.yaml --region ap-south-1
```

The run used a region-only local SAM configuration with telemetry off. The validation and build both exited 0. The generated template and two prebundled function entry points matched the earlier local package byte for byte. No upload or stack creation is necessary for this demonstration.

[AI assistance](../AI_USE.md) · [Attribution and licences](../THIRD_PARTY_NOTICES.md) · [Event brief](https://www.wemakedevs.org/aws/winter) · [Rules](https://www.wemakedevs.org/aws/winter/rules)
