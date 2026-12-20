# The Warmth Atlas

[Opening film](../evidence/atlas/after/intro.mp4) · [Recorded handoff](../evidence/atlas/after/walkthrough.mp4) · [Editable asset pipeline](atlas-assets.md) · [Test record](../EVIDENCE.md)

The blanket carries two stories. First it opens into a fictional Delhi winter drive. Once the place names appear, the viewer can select a real request or a bundle using the same scene. The hall is where blankets are needed. The canopy is where inspected stock waits. A knot marks a statement that needs review. Positions are symbolic and the scene has no location feed.

## Entering the drive

A new online public visitor can play the introduction once the session and local work checks succeed. **Enter drive**, **Skip intro** and Escape end it immediately, even while geometry is loading. **Pause motion** freezes the narrative clock. Tap the fabric or use **Touch the weave** and **Shift view** to explore without dragging. Sound starts off. It uses short synthesized notes, with no music samples.

Returning visitors and signed-in staff see their work immediately. Deep links, recovery states, uncertain operations, queued reports, offline snapshots and inaccessible preference storage bypass automatic playback. The visit bit and chosen quality live in local storage, apart from the command records. A cross-actor pending check only counts stored reports. Reduced motion starts in Flat. Use **Watch the opening · 16s** on an idle public or coordinator overview. **Experience settings** also offers replay and quality selection. The Flat and reduced-motion action is **View the opening story**. Flat replay advances through still compositions using **Next still**.

## Five shots

| Approximate time | Composition and interaction |
| --- | --- |
| 0–3.4 s | A single orange fiber catches the light above a field of woven strands. Pointer influence decays after contact. The large cream headline follows the supplied three-line concept. |
| 3.4–6.3 s | Follow the rising fiber as the camera pulls out. A stitched edge and folded panels establish the blanket's silhouette. |
| 6.3–10 s | The two side folds turn out, the middle rises and the pleats reveal collection and receiving structures. |
| 10–13.65 s | A labelled illustration shows a bundle available, collected and awaiting receipt. The arrival stitch stays open. No command or domain event is generated. |
| 13.65–16 s | The illustration leaves the scene. The camera settles on the actor-visible drive and object controls appear. |

The deep ink field uses slate shadows with oat cloth and linen type. Amber is reserved for light, selection and custody. Rust supplies the high-contrast form actions on opaque paper. Fraunces handles display type and italic pins. Instrument Sans carries instructions and inputs. Plex Mono distinguishes short instrument readings.

## Doing the work

- **Coordinator**. Choose a canopy and then a lot to inspect availability, record stock or correct an available quantity. Select a hall to see requested, committed and received quantities and the complete receiving window. The highest ranked `decisions()` entry is reachable without exploring. The register beneath the scene gives the complete counts, alternatives sharing stock and live assignments.
- **Volunteer**. Step through eligible bundles. Selecting one opens review. Only an acknowledged claim reserves stock, and collection requires an online confirmation. The active mission shows the current holder and accepted site. If the request changes, compare the solid accepted thread and the pale dashed proposal. Selecting either branch updates the comparison only. The volunteer must explicitly accept while the target is still eligible.
- **Receiving team**. Inspect an incoming bundle, count it and explicitly confirm the full quantity. The holding outline means a report is pending on a device. The open arrival means independent confirmation is outstanding. A receipt and a return are mutually exclusive.
- **Evidence**. Inspect custody by range control or milestone buttons. A historical selection changes the highlight while the current status stays visible. An open incident knot leads to the statement and confirmation evidence. Resolving one statement leaves the physical counters alone.
- **Find or act** (Ctrl/Cmd+K) searches permitted actions, lots, places, requests, handoffs and incidents. Native dialogs own focus, restore the opener and stop background picking. Direct links and history use the existing hash routes. HTML owns all input, text and confirmation controls.

## Implementation boundaries

[Drive](../apps/web/main.tsx) still owns the existing query guards, actor boundary, route, editor and command flow. [projectBoard](../apps/web/experience/projectBoard.ts) derives stable slots for up to three receiving forms, two canopies and one selected bundle and knot. It prioritizes current endpoints before grouping. The launcher and register retain the records outside this view. [The renderer contract](../apps/web/experience/model.ts) carries anonymous slots, state, highlights and timing. Names, free text, keys, payloads and credentials never enter the 3D graph.

[useExperience](../apps/web/experience/useExperience.ts) owns a scoped GSAP clock, pauses on hidden tabs and kills playback on exit. [RelayScene](../apps/web/experience/RelayScene.tsx) owns one lazy, demand-driven React Three Fiber canvas. [Studio](../apps/web/experience/render/studio.ts) composes camera framing with bounded angle and pointer input, drives the shape keys and projects label positions. Transforms and highlights use frame-local values. React receives discrete shot changes. Scroll and raycasts cannot issue operational commands.

The camera, geometry and materials are original. The traditional WebGL2 renderer, Three GLTFLoader, instanced scenery and renderer counters cover the needed loading, batching and measurements directly. We omitted an extra Drei runtime dependency after trying the integration. Rich caps DPR at 1.5, Balanced starts at 1 and omits optional details. Two sustained slow sample windows can reduce resolution. An explicit tier change resets that decision. A missing asset, parser error, shader failure, context loss or 15-second graphics timeout leaves the HTML usable with [the flat projection](../apps/web/experience/Still.tsx). No new command controller is created.

The receipt effect requires a newly observed matching receipt event, a transition from collected or reported to delivered, and a matching confirmation timestamp. The command callback and board observer share the previous board and observed IDs within the actor boundary. Historical hydration stays quiet. The selected mission must match the receipt target to animate. A clipped activity history may suppress a flourish. The authoritative receipt remains visible in the mission. A visual error never resets a form or clears the outbox.

The service worker installs the operational shell without fetching optional art or fonts. On controlled pages, eligible static responses from the build allowlist enter the cache on demand. The model starts alongside the lazy scene for an eligible view. Direct task entry defers both. API, identity, private, no-store and query-bearing traffic stay outside the cache. The local server permits static responses to be stored with revalidation. Unavailable art can still require the Flat view. The previously installed shell, actor-scoped snapshot and durable outbox remain the recovery path.

## Reference study

The [supplied concept](https://chatgpt.com/s/m_6b26c0de27f48191ab28364c509dc209) guided typography, material scale and placement. I inspected the reference records, studio material and sampled published motion examples. Live rendering of every historical award build was unavailable. The observations about motion below come from the linked clips. No reference assets were shipped.

| Reference | Design decision |
| --- | --- |
| [Igloo Inc](https://www.awwwards.com/sites/igloo-inc) and [studio site](https://www.igloo.inc/) | Keep an environment coherent across the change from exposition to work. |
| [Lusion v3 record](https://www.cssdesignawards.com/blog/2023-website-of-the-year-winners/394/) and [framing clip](https://assets.awwwards.com/awards/element/2023/09/6516c112a166e447899126.mp4) | Reserve a quiet part of the screen for text as the subject changes scale. |
| [Immersive Garden case study](https://www.awwwards.com/case-study-immersive-gardens-new-website.html) and [depth clip](https://assets.awwwards.com/awards/element/2024/12/675b27f773d2a418391147.mp4) | Use shallow relief and recurring sculptural anchors so a change of view preserves orientation. |
| [Bruno Simon today](https://bruno-simon.com/) and [2019 record](https://www.cssdesignawards.com/woty/bruno-simon-portfolio/36090/) | Provide discoverable movement and quality controls. Treat the versions separately. |
| [Unseen Studio](https://www.awwwards.com/sites/unseen-studio) and [transition clip](https://assets.awwwards.com/awards/element/2023/01/63b499c8dc02d708434341.mp4) | Keep one layer legible as the next arrives. |
| [Matt Huynh on The Boat](https://www.matthuynh.com/stories/theboat-9rw43) | Tie each change in material and sound to one understandable action. |

Implementation references include the [GSAP skills](https://github.com/greensock/gsap-skills), [GSAP React lifecycle](https://gsap.com/resources/React/), [R3F performance guidance](https://r3f.docs.pmnd.rs/advanced/scaling-performance) and [GLTFLoader](https://threejs.org/docs/pages/GLTFLoader.html). Runtime terms and attributions are in [third-party notices](../THIRD_PARTY_NOTICES.md).
