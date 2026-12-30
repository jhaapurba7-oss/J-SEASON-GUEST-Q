# QRelia Basic Phase — test candidate instructions

This package is a **test candidate**, not a production release. Work through the checks in order and record PASS / FAIL with a screenshot or exact error. Do not skip a failed gate.

## Safety before testing

1. Extract this ZIP into a new folder. Do not overwrite or delete the currently working installation.
2. Keep the current installation folder and its backup unchanged for rollback.
3. Do not run `setup.sql`, reseed data, reset Supabase, clear browser site data, rotate QR tokens, or clear `restroorder.receiverKey`.
4. Do not re-pair the existing receiver. Existing printed QR codes and the receiver pairing must remain intact.
5. The included `web/config.js` contains the project's browser-safe publishable configuration. It is not a service-role key. Because this configuration identifies the existing backend, avoid test orders against live operations; use an isolated staging backend for end-to-end order tests.
6. The new service-role grant migration is included as source only. Do not apply it to production as part of this test. It is additive and intended for controlled migration review.

## Gate 0 — package and startup

- Confirm the ZIP opens without archive errors.
- Confirm the extracted folder contains `web/index.html`, `web/staff.html`, `web/config.js`, `supabase/migrations`, `supabase/functions`, and `tests`.
- On Windows, run `Start on Windows.bat`.
- Open the local staff URL shown by the launcher. Confirm there is no blank page, JavaScript error, or missing-file error.
- Open the guest page using an existing QR only in a safe staging environment.
- Record browser, Windows version, startup message and any console error.

## Gate 1 — Menu Studio unsaved-edit protection

1. Open Menu Studio on the paired staging receiver.
2. Change an existing item's name, price, category, description and a checkbox.
3. Click outside the edited field and wait at least two receiver refresh cycles.
4. Confirm every unsaved value remains visible and the unsaved indicator remains visible.
5. Change the search/filter and confirm the draft is retained when the item remains in the result set.
6. Click Discard and confirm the server values return.
7. Edit again, save, wait for a successful server refresh, then reload and confirm the saved values persist.
8. Simulate a failed save or network interruption in staging. Confirm the draft remains and no false success is shown.
9. Confirm bulk import, archive, availability and restore actions do not silently discard drafts.

**Important:** draft values are now stored locally in the browser under `qrelia.menuDrafts.v1`, restored after a reload, and removed only after a confirmed save or explicit discard. Browser storage can be unavailable or full; in that case the editor remains usable in memory and the unsaved-changes warning still applies. This recovery behaviour must pass the automated persistence tests and the manual reload test before acceptance.

## Gate 2 — menu image upload

- Upload one supported JPG, PNG or WebP image under the documented size limit.
- Confirm the UI reports the actual result.
- Confirm the Storage object exists and item image metadata is saved.
- Reload Menu Studio and verify the image remains.
- Open the guest menu and verify the correct image renders.
- Test an unsupported file and a failed network request; verify clear errors and no false success.

## Gate 3 — guest order

- Scan an existing staging QR and confirm the expected location/menu opens.
- Add and remove items; verify quantities and totals.
- Change the menu price in a second staff session; confirm the guest is warned and must accept the updated price.
- Submit one order and record the order reference.
- Simulate a timeout and retry with the same pending order. Confirm only one order exists.
- Refresh the guest page and confirm the order status can be recovered using the same QR/client reference.
- Verify a paused venue blocks a new order with a clear message.

## Gate 4 — receiver and kitchen lifecycle

- Use the already paired staging receiver; do not reset pairing.
- Submit a guest order and verify exactly one receiver ticket appears.
- Verify chime preference and test sound.
- Move the ticket through the supported sequence: New → Received → Preparing → Ready → Out for delivery → Delivered.
- Verify invalid/skipped transitions are rejected.
- Verify cancellation/rejection and recall behaviour where supported by the configured server contract.
- Print and reprint a KOT; verify the ticket contains the correct location, items, quantities and notes.
- Reload/restart the receiver and confirm active tickets remain available.

## Gate 5 — reports, settings and recovery

- Run a date-filtered ticket report and compare totals to stored test orders.
- Export CSV and open it in a spreadsheet.
- Change a supported receiver setting, refresh, and verify it persists.
- Pause and resume ordering in staging.
- Disconnect and reconnect the network. Confirm the receiver shows its connection state and resumes polling.
- Verify no duplicate order, missing accepted order, lost saved edit or incorrect status appears.

## Gate 6 — SQL and deployment checks

- Run `tests/kds-lifecycle.sql` only against a disposable/staging database whose schema and seed data are known. It is designed as a rollback-only integration test; do not run it against production.
- Apply migrations to a fresh isolated Supabase database in chronological order and record each result. Do not reapply them to production.
- Validate the Vercel preview separately from the local Windows package.
- Compare QR token values, receiver key, room mappings and existing order history before and after any staging upgrade.
- Test rollback by returning to the preserved previous installation and deployment.

## Reporting template

For each gate, report:

- Gate and step:
- Result: PASS / FAIL / BLOCKED
- Exact error text:
- Screenshot or browser console details:
- Environment: local / staging / preview
- Order reference (staging only):
- What you expected:
- What actually happened:

A source-level or automated test pass does not replace these real browser, receiver, printer, storage and database checks. Do not label the candidate production-ready until every required gate has evidence.
