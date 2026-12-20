# The working cloth

[The public continuation](../evidence/opening/README.md) adds a visible opening action, point-by-point stock inspection, an illustrated explanation when no handoff is active, a five-event excerpt and a final request link. The coordinator keeps the compact index described below. The measurements in this document cover the earlier working-cloth release.

The first question below the city is “Which blankets could fill this request?” The lighter cloth carries the available quantity at one end of a loose thread. At the other end is a receiving request. The thread points at one possibility at a time. Its caption makes the reservation state explicit. All quantities and controls are HTML.

[Before, desktop](../evidence/cloth/before/working-1440.png) · [After, desktop](../evidence/cloth/after/practice-1440.png) · [Before, portrait](../evidence/cloth/before/working-390.png) · [After, portrait](../evidence/cloth/after/practice-390.png) · [Inspect the sources](../evidence/cloth/after/source-1024.png) · [Walkthrough](../evidence/cloth/after/walkthrough.mp4)

## Try a request

1. Open the [practice preview](http://127.0.0.1:5175/) on a running local server. The opening plays on an eligible first public visit. Use Experience settings to replay it. Skip, reduced motion and the flat view all lead to the same controls.
2. Scroll past the textile city. Inspect a request with a pointer, touch or Enter. The request stays in place while its eligible lots open below it. A second request can use the same lot. Closing the comparison returns to the original field and scroll position.
3. Review a quantity to open the existing match dialog. Escape goes back to that source. Escape again closes the comparison. Inspection leaves the stock available. Only an eligible volunteer can claim, through the existing explicit review. Options depend on current opening times, remaining need and valid confirmations.
4. Inspect stock to see the full authorized list. Use [local accounts](http://127.0.0.1:5175/__local) to see how responsibilities differ. The walkthrough uses a separate disposable drive so it can demonstrate real changes without altering either saved drive.

## Content and authority

- **Shared stock.** The larger number is available stock across the authorized drive. The next line gives the amount ready for collection. Search keeps that scope. A result count or subtotal is labeled separately. The illustration is decorative. Neither folds nor stitches count units.
- **Requests.** The lead request has room for a textile edge. Its neighbors are set directly into the common ground. The layout becomes a vertical reading order in portrait. Use the status, priority, full IST window, confirmation age, unassigned, requested, committed and received amounts directly. Coverage uses each request separately, including distinct active and received excess. A surplus at one request cannot fill another. The warp supplements these figures.
- **Sources.** [The selector and components](../apps/web/cloth.tsx) use the full authorized Board, tasks, sorted needs, coverage and totals. They index locations, lots, pairings and work by actual IDs. Only suggestions enter the source comparison. Matches, eligible lots, collection points, requests and sites count different things. New snapshots reevaluate eligibility using server time. StableList holds order while a pointer or keyboard focus is inside, while updated facts continue to flow. The small anonymous scene projection stays separate.
- **Inventory.** An opened lot shows inspected, available, reserved, in transit, delivered and written off, plus lot and point hours, readiness and supplied notes. Coordinator correction sits beside available stock. Zero, closed and unmatched lots remain visible. In transit already includes reports awaiting receipt. The custody edge separates these reports from the moving count. Its stage counts describe responsibility. Use the inventory ledger for the full accounting.
- **Custody.** The coordinator sees ranked decisions and the relevant records. A volunteer starts at the [available bundle](../evidence/cloth/after/bundle-3d.png) or goes directly to the held bundle. A receiving account sees its incoming work and own requests without an invented drive total. Public inspection keeps the redacted projection. A solid strand is a real handoff, with no claim about distance or travel. [Accepted and proposed](../evidence/cloth/after/proposal-390.png) remain separate until the holder accepts the entire change. [Compare the fork](../evidence/cloth/after/fork-3d.png) before acting. The existing milestone and command dialogs own the consequential steps.
- **Evidence.** The [device-saved report](../evidence/cloth/after/offline-360.png), [reported delivery](../evidence/cloth/after/reported-390.png) and [confirmed receipt](../evidence/cloth/after/final-stitch-1440.png) are different states. Only newly observed confirmed receipt closes the [final stitch](../evidence/cloth/after/received-3d.png). The activity folio is a recent slice. Use authoritative totals, never a sum of that slice. Return, expiry and cancellation remain separate outcomes. Reviewing an incident changes its statement alone.

## Why the arrival moved

The reviewed tree already kept the canvas. [Desktop samples](../evidence/cloth/before/arrival-1440.json) show its actual height stepping from 900 to 810 CSS pixels. [Portrait samples](../evidence/cloth/before/arrival-390.json) show the top moving from 454 to 133.234 and height from 390 to 366.594. The first site also painted with an empty projected x property before moving to its projected position. The layout swap and late projection were independently visible. Code inspection found a shared skip/completion reset and a renderer initialization branch tied to the end of the film.

[ExperienceShell](../apps/web/experience/ExperienceShell.tsx) reserves the responsive home layout from the start. The real controls stay mounted and inert. The outgoing copy occupies its own layer. A measured portrait translation brings the world from the opening position to that existing rectangle. There is no size or positioning mode change at commit. The stitched hem survives in static mode.

[useExperience](../apps/web/experience/useExperience.ts) distinguishes intro, arriving and ready. The last shot drives the translation and crossfade on the existing 16-second timeline. During development a scoped GSAP revert could briefly send the clock back to zero. A monotonic playback cursor now isolates that cleanup from the shared rendering clock. Replay starts its own cursor. Explicit bypass signals a cut and moves disappearing keyboard focus to the wordmark. Natural completion keeps the angle and leaves focus alone.

[Studio](../apps/web/experience/render/studio.ts) owns the camera. The home projection starts before the labels fade in. The pullback settles by 15.42 seconds. Only initialization, a requested cut or a paused pose uses the immediate alignment branch. The board, drafts, authentication and durable sync stay above the presentation boundary. No new provider, renderer, database, command or background ticker was added for the cloth.

## Design sources and materials

The supplied [concept study](https://chatgpt.com/s/m_6b26ecbe58148191b8afc0d4900768e0) informed the hem, asymmetric scale and quiet center. The full three-request view and actual state determine the final arrangement. The four local WebP textures came from new generated artwork, separated and compressed for the hem, linen, folded blankets and request edging. No rendered reference interface, text, controls or external site assets ship in them. The Atlas model, fonts and base material system stay in place.

| Source inspected | Decision for WarmRelay |
| --- | --- |
| [Vitra finder interview](https://www.buildinamsterdam.com/article/creating-the-perfect-product-finder) and [creator case](https://www.buildinamsterdam.com/case/vitra-gift-finder), written accounts | Keep the object and neighbors visible when comparison opens. |
| [Foam Talent](https://www.webbyawards.com/crafted-with-code/foam-talent-2021/), written case | Give inventory, evidence and custody different compositions. Recompose the first action for portrait. |
| [Moooi Paper Play](https://www.webbyawards.com/crafted-with-code/moooi-paper-play/), written case | Let opening a fold expose the useful action. |
| [Age of Union](https://ageofunion.com/) and [creator case](https://locomotive.ca/en/work/age-of-union), live page content and written account | A prominent subject leads into quieter related items. |
| [Editorial New](https://editorialnew.com/) and [creator case](https://locomotive.ca/en/work/editorial-new), live page content and written account | Use display type for the numbers a person must compare and keep precise facts in the existing sans. |

These references inform interaction decisions. No historical live animation is claimed as reproduced. See [local qualification and limits](../EVIDENCE.md) for the measured results.
