# QRelia Basic Phase — Frozen Scope and Acceptance Checklist

**Status:** Proposed implementation baseline  
**Repository:** apurbazxa-png/restroOrder  
**Phase policy:** Complete and accept this phase before planning or starting advanced features.  
**Production policy:** No production promotion, destructive operation, pairing reset, QR rotation, or database migration without separate review and explicit owner approval.

## 1. Basic Phase outcome

Deliver a complete, reliable, easy-to-use hotel/restaurant QR ordering system for everyday operations. A guest can scan an existing room/table QR, browse the correct menu, submit an order and follow its status. Staff can receive, prepare and deliver the order. A manager can maintain the menu and locations, print QR codes, control ordering and review orders.

This phase is successful only when the whole journey works across guest phone, staff receiver and management computer. A polished screen without reliable save, sync, recovery and operational behaviour is not accepted.

## 2. Included scope

### A. Guest QR ordering — mobile first
- Open directly in a mobile browser; no guest app installation or account creation.
- Existing QR URLs/tokens continue to work unchanged.
- Resolve and clearly display the correct hotel, room, table or service point.
- Show menu categories, item names, descriptions, current prices, photos when available and availability.
- Category navigation and simple menu search.
- Item quantity, remove item, cart review, clear cart and edit cart.
- Item-level guest notes and order-level special instructions.
- Show a clear location confirmation before placing an order.
- Show subtotal, configured service charge/tax and total using server-authoritative pricing rules.
- Warn and ask the guest to review if a price or availability changed before submission.
- Prevent accidental double submission and duplicate orders on retry/timeout.
- Show clear order confirmation/reference and accurate current status.
- Restore order status after refresh/reopen where supported by the existing secure order lookup contract.
- Clear loading, empty, unavailable, validation, success and recoverable error states.
- Responsive layout, accessible labels, keyboard focus and practical touch targets.

**Basic-phase limit:** Do not display unsupported modifiers, allergy guarantees, per-guest assignment or multi-course scheduling unless the current data model and complete kitchen workflow support them. Do not imply an allergen is safe based on missing data.

### B. Staff receiver and kitchen display
- Continue using the existing paired receiver model. Do not introduce staff accounts/passwords in this phase.
- Preserve the current receiver key and `restroorder.receiverKey` local storage contract.
- Clear receiver connection state: connected, reconnecting and offline.
- New order notification with chime on/off and test sound.
- Display complete ticket essentials: order reference, room/table/service point, time received, elapsed time, items, quantities and notes.
- KDS stages: New/Received → Preparing → Ready → Delivered/Completed. If existing server contract uses equivalent labels, map them consistently without changing historical records.
- Only permit valid state transitions; show a useful reason when an action is rejected.
- Display late tickets clearly using the configured threshold.
- Cancel/reject handling with an unmistakable warning and acknowledgement so kitchen staff do not prepare cancelled orders.
- Duplicate protection, safe retry, automatic reconnect and recovery after browser refresh.
- Print/reprint KOT using browser print and the selected restaurant printer.
- Keep active tickets visible and make older active tickets findable.
- Basic filters by status/location and a simple search if supported without destabilising the board.
- Preserve scroll and focused controls during background refresh; never erase an unsaved menu or setting edit.

### C. Management — basic operations workspace
- Simple navigation and consistent page layout on desktop and tablet.
- **Dashboard:** real totals for current orders, active orders and status counts; no fabricated analytics.
- **Live Orders:** operational view of active tickets with the same authoritative states as the receiver.
- **Order History:** list/search/filter and inspect completed, cancelled and rejected orders; preserve historical order and price snapshots.
- **Menu Studio:** create/edit menu item, name, description, category, price, availability and image; validation; safe archive/restore where supported.
- **Menu image upload:** clear upload progress and errors; verify stored image and guest rendering.
- **Menu import/export:** template, preview, validation, row-level errors and safe import; never silently overwrite unrelated fields or item IDs.
- **Room/location management:** view and maintain existing rooms/service points; preserve IDs and QR mappings. Add only the minimum table/service-point capability needed for actual QR ordering after schema review.
- **QR Print Studio:** print one or multiple existing location QR codes with readable labels. Decode and verify generated QR targets against existing mappings before acceptance.
- **Settings:** hotel/venue identity, ordering enabled/paused, late threshold and only those service/tax settings that are already supported and verified.
- Clear save feedback based on server confirmation, not optimistic claims.
- Basic change history for menu and settings where existing audit support permits; do not claim a history exists if it is not stored.

### D. Basic operational reporting
- Date-filtered order list and totals using stored order data.
- Counts by order status and location where data supports it.
- Print-friendly order/service summary.
- CSV export for basic order records where safe and useful.
- Reports must respect the same server permissions and must not expose receiver secrets or guest private information unnecessarily.
- No forecasting, business intelligence or predictive metrics in this phase.

### E. Reliability, security and installation
- Server validates item availability, prices, quantities, location and order payload.
- Order submission is idempotent; retries must not create duplicate tickets.
- Historical order lines retain their original item/price snapshots after menu changes.
- Public guest access is restricted to the intended QR/order operations; receiver operations remain credential-gated.
- Never expose Supabase service-role keys or private receiver keys in browser assets, logs or the release ZIP.
- Handle slow network, temporary API failure, browser reload and receiver restart without data loss or unsafe duplicate actions.
- Polling fallback must recover if Realtime is disconnected.
- Preserve current production project, domain, configuration, data and previous deployment for rollback.
- Provide a clear installation/upgrade guide, configuration checklist, backup/restore instructions and rollback steps.
- Replacement ZIP must be complete, versioned, contain no secrets, and be tested on a copy of the restaurant PC before release.

## 3. Explicitly out of scope until Basic Phase acceptance

- Guest ratings, reviews and feedback collection.
- Forecasting, AI recommendations and demand prediction.
- Weather or ambient context.
- Staff accounts, complex roles, payroll or HR.
- Device fleet management.
- Loyalty, coupons, memberships and marketing automation.
- Payment gateway, online card payment, split tender and POS/accounting integrations unless already implemented and specifically validated as part of the existing contract.
- Advanced table reservations, waitlists and seating optimisation.
- Multi-property enterprise management.
- Advanced guest identity, per-person tabs and multi-course orchestration.
- Native mobile applications.
- Advanced BI dashboards and custom report builder.

Do not add out-of-scope features merely because they appear in promotional copy or a proposed branch. Keep the Basic Phase focused.

## 4. End-to-end basic workflows that must pass

1. **QR to menu:** scan an existing QR → correct venue/location appears → correct menu and prices load.
2. **Menu to order:** select items → edit quantities → add notes → review location and total → submit once → receive confirmation.
3. **Order to kitchen:** receiver gets one complete ticket → chime plays according to preference → staff accepts and prepares it.
4. **Kitchen to guest:** staff marks ready and delivered → guest status reflects the server state → history retains the completed ticket.
5. **Cancellation:** authorised existing flow cancels/rejects → receiver clearly warns staff → acknowledgement is recorded → no false delivered state.
6. **Menu maintenance:** manager edits item/price/availability → server confirms save → guest sees the correct update → existing order snapshots remain unchanged.
7. **Image maintenance:** manager uploads image → storage and item metadata persist → guest menu displays it.
8. **Location/QR maintenance:** manager views or creates an allowed location mapping → printed QR resolves correctly → all pre-existing QR codes remain valid.
9. **Ordering control:** manager pauses ordering → new guest submissions are safely blocked with an explanatory message → manager resumes → ordering works again.
10. **Recovery:** disconnect/reconnect or reload guest/receiver → no lost accepted order, duplicate order or lost saved edit.
11. **Reporting:** manager searches date/location/status → displayed results match stored records → print/export is usable.
12. **Installation:** deploy/test the replacement on a copy of the restaurant PC → verify configuration and restart persistence → current production install remains available for rollback.

## 5. Acceptance matrix

| ID | Area | Required evidence |
|---|---|---|
| B-G01 | Existing QR | Existing URL/token resolves correct location without change |
| B-G02 | Guest menu | Correct live menu, categories, price and availability |
| B-G03 | Cart | Quantity, removal, notes and totals behave correctly |
| B-G04 | Pricing | Server rejects stale/invalid price; guest gets clear review prompt |
| B-G05 | Submission | Double tap and retry create exactly one order |
| B-G06 | Status | Status remains accurate after refresh and reconnect |
| B-S01 | Pairing | Existing paired receiver works without reset/re-pair |
| B-S02 | Alerts | One new ticket alert; chime setting persists |
| B-S03 | KDS | Valid lifecycle transitions; invalid transitions rejected |
| B-S04 | Cancel | Cancelled ticket is clearly marked and acknowledged |
| B-S05 | KOT | Correct ticket and location print/reprint |
| B-M01 | Menu edit | Price/details persist through refresh and reload |
| B-M02 | Image | Upload succeeds, metadata persists and guest image loads |
| B-M03 | Import/export | Validation and round-trip preserve supported fields |
| B-M04 | Locations | Existing IDs, QR tokens and mappings remain unchanged |
| B-M05 | QR print | Every generated QR decodes to correct destination |
| B-M06 | Settings | Pause/resume and supported settings persist |
| B-R01 | History | Completed/cancelled/rejected orders remain searchable |
| B-R02 | Reporting | Counts and exports reconcile to stored orders |
| B-R03 | Realtime | Live updates work; polling fallback recovers |
| B-R04 | Recovery | Browser/receiver restart does not lose data or duplicate work |
| B-Q01 | CI | Full unit, browser and isolated DB suites execute and pass |
| B-Q02 | UX | Mobile, tablet and desktop layout; no inert visible actions |
| B-Q03 | Security | No secrets in client/release; receiver-gated RPCs stay gated |
| B-Q04 | Upgrade | Copy installation tested; rollback instructions verified |

## 6. Execution order

### Basic 0 — Baseline and preservation
- Record source SHA, open PRs, deployment SHA, migration ledger and production invariants.
- Audit every visible UI control to its handler, RPC/Edge Function and database object.
- Reproduce known failures and record severity/root cause.
- Keep production unchanged.

### Basic 1 — Test and build foundation
- Restore a runnable CI environment and capture actionable logs.
- Run existing unit, SQL and browser tests; correct stale tests and distinguish infrastructure failure from code failure.
- Add deterministic fake-backend tests for guest, receiver and management workflows.
- Add isolated DB tests with guaranteed cleanup.

### Basic 2 — Critical defect repair
- Fix menu price edit loss and prove persistence.
- Fix image upload end-to-end and prove guest display.
- Fix realtime refresh/reconnect and fallback polling.
- Fix duplicate submission, cancellation and KDS state consistency.
- Fix every additional reproduced Basic Phase blocker before adding polish.

### Basic 3 — Complete guest experience
- Complete and test the mobile ordering journey and recovery states.
- Verify server pricing, order snapshots, idempotency and status.

### Basic 4 — Complete staff operations
- Complete receiver reliability, KDS lifecycle, chime, cancellation, KOT and history handoff.
- Test with the actual existing paired receiver without resetting its key.

### Basic 5 — Complete management
- Complete dashboard, order history, Menu Studio, room/location management, QR Print Studio, settings and basic reports.
- Ensure each visible action has a real save/result/error path.

### Basic 6 — Integrated acceptance
- Test guest phone, receiver and manager browser concurrently.
- Test multiple orders, menu changes during guest browsing, network loss, restart, long-running tickets, print/reprint and QR output.
- Test on a copy of the restaurant PC.

### Basic 7 — Basic release candidate
- Produce complete replacement ZIP, checksum, install/upgrade/rollback guide.
- Confirm no secrets and no migration replay.
- Provide test evidence and unresolved risk list.
- Request owner approval before production deployment.

## 7. Completion rule

Basic Phase is complete only when every mandatory acceptance ID passes, no critical/high severity defect remains, all visible actions work, the restaurant-PC copy test passes, and the owner accepts the release candidate.

A PR merged, a Vercel preview marked READY, or a successful unit test alone does not equal Basic Phase acceptance.

**Until then:** no advanced phase, no production promotion, no QR rotation, no receiver reset, no destructive database operation, and no unapproved production migration.
