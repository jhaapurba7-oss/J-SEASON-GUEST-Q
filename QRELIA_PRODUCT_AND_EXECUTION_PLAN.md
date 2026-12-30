# QRelia Product Upgrade — Engineering Plan & Acceptance Specification

**Repository:** `apurbazxa-png/restroOrder`  
**Integrated baseline:** `main` at `d282a1263ea47d22451043a11daccd7c2e380f75`, plus the Basic Phase fixes consolidated in PR #21.  
**Plan branch:** `qrelia/product-plan-and-acceptance-20261228`  
**Release policy:** staging and local restaurant-PC validation first; production remains unchanged until explicit owner approval.

## 1. Product outcome

Evolve RestroOrder into QRelia: a dependable hotel and restaurant QR ordering and service platform. Guests order from a mobile browser without installing an app or creating an account. Staff receive complete, actionable tickets on the existing paired receiver. Managers maintain the menu, locations, QR printouts and service settings, and can review order history and operational performance.

The product must be simple under real service pressure. Every visible action must work, save, and show a truthful outcome. Reliability, backward compatibility and data integrity take priority over decorative features.

## 2. Non-negotiable preservation rules

- Keep every existing QR token, QR URL, Universal QR, room ID and room-to-token mapping unchanged.
- Keep the existing receiver pairing and localStorage key `restroorder.receiverKey`; do not rotate, reset, revoke or replace a working receiver key.
- Preserve production orders, menu records, item IDs, prices, image metadata, hotel settings and audit history.
- Do not clear browser site data, replay `setup.sql`, reseed menu data, recreate the database, or replay migrations already recorded as applied.
- Do not promote or alias a preview to production without successful acceptance and explicit owner approval.
- Database changes must be additive, documented, reviewed and disclosed before production application. Prefer existing tables/RPCs when they can safely meet the requirement.
- Keep the existing production deployment available as rollback.

## 3. Agreed first-release scope

### Guest experience
- Correct venue and room/table/service-point context from the existing QR.
- Fast, responsive menu with categories, search, dietary/allergen information, item photos, clear unavailable states and accurate prices.
- Item detail and choice controls only where supported by a validated data model; do not display fake modifiers.
- Cart quantity controls, itemised subtotal, applicable service charge/VAT, total, notes, location confirmation and price-change confirmation.
- Idempotent order submission, clear confirmation/reference, live status timeline and recovery after reload/network interruption.
- Guest-facing language that is clear, polite and unambiguous.

### Staff and kitchen operations
- Existing paired receiver remains the access model; do not introduce staff accounts or email/password login in this release.
- Live KDS with explicit stage progression: new → received → preparing → ready → out for delivery → delivered.
- Full ticket context: order reference, location, time, age, item names, quantities, item codes/UOM where available, notes and any supported guest choices.
- Chime on/off and test sound; late-order and cancellation alerts; visible connection/offline state.
- Duplicate protection, safe reconnect, cancellation acknowledgement, recall controls with clear feedback and KOT print/reprint.
- Search/filter live and recent tickets without losing the current scroll or focused edit.

### Management workspaces
- Dashboard with real order counts, active/waiting work and service indicators.
- Order history with search/filter and immutable historical order snapshots.
- Menu Studio: create/edit, price, category, description, availability, image upload, archive/restore, import/export, validation preview and row-level errors.
- Room master: add/edit/deactivate/restore room labels and status without changing existing room IDs, QR tokens, QR URLs or printed QR codes.
- Dining table master: separate stable table records with number/name, dining area/section and active status; table ordering must be distinct from room-service ordering and must not overload room records.
- Publish/change history: confirmed save/publish feedback, last-published timestamp/version, per-change audit history, validation and actionable failure/retry states.
- QR Print Studio: one or batch location-aware printable sheets; verify generated destinations against existing mappings before printing.
- Settings: venue details, ordering pause/resume, service/tax configuration and late threshold.
- Clear loading, empty, success and error states in every workspace.

### Explicitly deferred
Reviews/ratings, forecasting, weather, staff accounts, ambient-device management and unrelated payroll/HR features. Do not merge feedback features into the first release. Guest/guest-course assignment and complex modifiers must not be advertised until their persistence, kitchen-ticket rendering and end-to-end behaviour are implemented and tested.

## 4. Current case register (known evidence as of 2026-12-28)

| Case | Known evidence | Required resolution / proof |
|---|---|---|
| Menu price edit disappears | Receiver refresh rebuilt Menu Studio every four seconds; PR #12 targets this | Focused edits must survive refresh, save, reload and a second receiver refresh; verify DB value changed |
| Menu image upload fails | Edge Function logs showed permission denied reading `public.items`; service_role SELECT grant applied in production and PR #11 records it | Upload through existing paired receiver; verify HTTP result, Storage object, item image_url/image_path and guest rendering |
| Realtime and redraw stability | PR #13 adds metadata-only change signals and redraw/scroll protections | Verify guest/staff updates across two browser sessions; fallback polling recovers after Realtime disconnect; no heartbeat refresh loop |
| KDS operational reliability | Existing stage rules and SQL lifecycle tests exist | Verify every legal transition, invalid/skipped transition rejection, recall, cancellation, duplicate event, timers, long-lived active tickets and KOT |
| Guest order integrity | Existing idempotency and price snapshot tests exist | Verify double tap/retry creates one order; server rejects stale prices/unavailable items; accepted ticket snapshots never change after menu edit |
| Billing / tax | PR #14 adds bill breakdown columns and server-side recalculation | Audit formula against existing settings, inclusive/exclusive tax rules and rounding; test with isolated DB; historical orders remain unchanged |
| Feedback scope conflict | PR #14 adds guest ratings/comments and staff feedback panel | Exclude from first release; do not apply its feedback migration or UI in the core release |
| CI failure | Latest Actions attempts failed; previous diagnostics reported no hosted runner allocation, but latest failed run must be inspected independently | Restore a reliable CI run; distinguish runner allocation failure from code/test failure; obtain logs/artifacts and green full suite |
| Incomplete management UX | Main has existing KDS, QR, reports, setup/settings; issue #7 specifies restaurant profile, menu master, room master, separate dining-table master and publish/change history | Map each existing screen/RPC to a workspace; add separate table storage only after migration review; fill proven gaps; remove inert controls; test all visible actions |
| Deployment quota | Previous Vercel create-deployment attempt returned 402 payment_required | Do not bypass limits; use existing ready preview if suitable, otherwise wait for quota/reset or user-approved plan change |

PR #11: image upload permission migration and migration-test filename correction.  
PR #12: Menu Studio edit-loss fix.  
PR #13: Realtime/KDS/guest redraw stability.  
PR #14: consolidated PR #13 work plus billing and feedback; feedback conflicts with the agreed first-release exclusions.  
Issue #7: master setup for restaurant, menu, rooms and tables.  
PRs are proposals until their current checks, diffs and merge state are verified. PR #21 is the active consolidated working branch; its CI and runtime acceptance gates remain open.

## 5. Execution phases

### Phase A — Baseline and forensic audit
1. Read all current source, migrations, test suites, setup/upgrade instructions and open PR diffs.
2. Record the exact main SHA, deployment SHA, Supabase migration ledger and current production invariants.
3. Map every UI action to its JS handler, RPC/Edge Function, database object and user-visible result.
4. Build a defect register with severity, reproducibility, root cause, owner, fix and acceptance test.
5. Identify duplicate/overlapping PR changes; do not merge branches blindly.

**Exit:** baseline inventory and case register reviewed; no production mutations.

### Phase B — Reliability foundation
1. Repair CI and make the workflow fail for real defects while surfacing runner infrastructure failures separately.
2. Add/repair deterministic unit tests for cart, pricing, validation, KDS transitions, retry/idempotency and menu CSV import/export.
3. Add isolated database tests that use synthetic records and always roll back/clean up.
4. Add browser tests with a fake backend for guest, receiver and manager journeys.
5. Fix race conditions, refresh-induced data loss, duplicate actions, unsafe errors, reconnect behaviour and accessibility basics.

**Exit:** repeatable green CI, with test artifacts and no live production writes.

### Phase C — Guest journey
1. Verify old QR route and exact room/location resolution.
2. Verify mobile menu, search, category/filter, item details, unavailable state and images.
3. Verify cart price snapshots, stale-price confirmation and tax/service breakdown.
4. Verify submit/retry/idempotency, order confirmation, status timeline and refresh recovery.
5. Test Android-sized viewport, iPhone-sized viewport, tablet and desktop; no horizontal overflow or blocked controls.

**Exit:** guest journey passes on browser preview and local test backend.

### Phase D — Staff and kitchen journey
1. Verify existing receiver key works without re-pairing.
2. Verify new-device pairing separately without disrupting the existing receiver.
3. Verify alerts, chime preference, offline indicator, automatic reconnect and duplicate protection.
4. Verify all KDS transitions, cancellation handling, recall, elapsed timers and history.
5. Verify KOT print/reprint and printer layout on the restaurant PC.

**Exit:** real paired receiver test passes, including a test order and complete delivery lifecycle.

### Phase E — Management and master data
1. Audit menu editor save paths, validation, upload and guest propagation.
2. Audit import/export round trips, archived item behaviour and historical order immutability.
3. Audit room CRUD and prove QR identity never changes.
4. Audit separate dining-table CRUD, location/section uniqueness and room/table KDS + KOT labels.
5. Audit publish/change history and verify server-confirmed saves.
6. Audit QR Print Studio output by decoding every test QR and comparing its target to the database mapping.
7. Audit settings, pause/resume and service/tax calculations.
8. Build/complete dashboard and searchable order history using real data only.

**Exit:** every workspace action passes a test; no fake data or inert controls.

### Phase F — Integrated staging and restaurant-PC acceptance
1. Apply only reviewed additive migrations to an isolated/staging database first.
2. Test guest phone + paired receiver + manager browser concurrently.
3. Test menu edit/image upload while a guest cart is open.
4. Test network loss/recovery, browser reload, receiver restart and duplicate submission.
5. Test long service sessions, older active tickets, multiple simultaneous orders and print/reprint.
6. Test installation/upgrade package on a copy of the restaurant PC without removing the current working install.

**Exit:** signed acceptance checklist and verified rollback path.

### Phase G — Release candidate and owner approval
1. Produce a complete replacement ZIP with version, checksum, upgrade instructions and rollback instructions.
2. Confirm all source migrations are ledger-synchronised and no already-applied migration will replay.
3. Verify preview deployment and exact source commit.
4. Present unresolved risks and evidence; request explicit production approval.
5. Only after approval, schedule quiet-hour promotion and immediately run smoke checks. Keep previous deployment ready to restore.

**Exit:** production promotion and post-release verification only after owner approval.

## 6. Test matrix

| ID | Test | Pass condition |
|---|---|---|
| G-01 | Existing universal and room QR | Same token/URL resolves the correct existing location |
| G-02 | Menu load and image | Correct live menu, price, availability and image |
| G-03 | Cart price changes | Guest is clearly prompted; no silent price change |
| G-04 | Duplicate submit | One order only, including retry after timeout |
| G-05 | Guest order status | Accurate server state after reload and network recovery |
| S-01 | Existing receiver | Connects with saved key; no pairing reset |
| S-02 | New receiver | Pairing succeeds without revoking existing receiver |
| S-03 | New order alert | One actionable ticket and expected chime |
| S-04 | KDS progression | Only legal stages; audit timestamps correct |
| S-05 | Cancellation | Staff sees warning and can acknowledge it |
| S-06 | KOT | Correct location, order, items, quantities and notes print |
| M-01 | Menu price edit | Survives refresh and reload; server value verified |
| M-02 | Image upload | Storage object and item metadata persist; guest image loads |
| M-03 | CSV import/export | Round-trip preserves IDs/codes, price, UOM and metadata |
| M-04 | Room/QR update | Existing QR tokens and URLs unchanged |
| M-05 | QR print | Every printed QR decodes to its intended mapping |
| M-06 | Settings | Pause/resume and threshold persist and affect operations |
| R-01 | Realtime | Changes propagate; fallback polling recovers |
| R-02 | Long session | No edit loss, duplicate ticket or unbounded refresh loop |
| R-03 | Security | Public data access remains restricted; receiver-gated RPCs remain gated |
| R-04 | Restart/recovery | Data persists and receiver recovers without clearing browser storage |
| A-01 | Accessibility/responsive | Keyboard focus, labels, touch targets and mobile layouts pass |
| A-02 | UI action audit | Every visible button/control has a tested action and truthful result |

## 7. Engineering and release rules

- No secrets, service-role keys or receiver private keys in client code, logs, test fixtures or ZIP documentation.
- Never broadcast order/menu contents over the Realtime signal channel; broadcast only invalidation metadata and refetch through existing protected RPCs.
- Use server-authoritative prices and totals; client totals are previews only.
- Use idempotency for order submission and safe retries for network failures.
- Preserve immutable order-line and price snapshots.
- Avoid hard deletes for menu items referenced by historical orders; archive/restore instead.
- Keep polling as a recovery fallback if Realtime is unavailable.
- Report each change as **planned**, **committed**, **tested**, **merged**, **deployed** or **accepted**—never conflate these states.
- A green CI run is necessary but not sufficient for production acceptance.

## 8. Current release gate

**Production release is blocked** until:
- CI is green with useful logs/artifacts.
- The existing paired receiver passes real-device acceptance.
- Menu price save and image upload are proven end-to-end.
- Guest order lifecycle, server pricing, KDS progression and KOT printing pass.
- QR mapping and all existing production invariants are verified.
- Replacement package is built and tested on a copy of the restaurant PC.
- Owner explicitly approves promotion.

**No production database migration or deployment is authorised by this plan.**
