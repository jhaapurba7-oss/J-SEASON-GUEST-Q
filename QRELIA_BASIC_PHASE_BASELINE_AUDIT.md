# QRelia Basic Phase — Repository Baseline Audit

**Audit date:** 2026-12-28  
**Repository:** `apurbazxa-png/restroOrder`  
**Application baseline:** `8253f4539097cafe6f1af98974fdf033435b5144`  
**Documentation scope merge:** `77148cbe6afa991cb0e75721e82f46a144f984b2`  
**Status:** Initial source review only; runtime and database acceptance not yet performed.

## 1. Architecture observed

- Static browser application under `web/` with guest and staff entry points.
- Supabase JavaScript client is bundled as `web/supabase.js`.
- Database schema and changes are represented by `setup.sql` and timestamped SQL migrations.
- Menu image upload is implemented as the `supabase/functions/menu-image` Edge Function.
- Vercel serves the web application; the restaurant receiver also has a local Windows launcher.
- Existing automated workflow runs JavaScript syntax checks, Deno type-check, Node core tests, CSV checks and static grep assertions.

The source tree has no root `package.json` or standard package scripts. The current workflow invokes Node and Deno commands directly.

## 2. Initial findings

### F-01 — CI does not yet provide complete Basic Phase evidence
**Evidence:** `.github/workflows/validate-qr-ordering.yml` runs Node syntax checks, `node --test tests/core.test.js`, Deno check for one Edge Function, CSV checks and grep-based source assertions.

**Gap:** The current workflow does not execute `tests/kds-lifecycle.sql`, does not start an isolated Supabase/Postgres database, and does not run browser end-to-end journeys for guest, receiver and management. A passing current workflow would therefore not prove the complete Basic Phase.

**Action:** Add a reproducible isolated database test job and browser tests for all critical workflows. Keep infrastructure allocation failures distinct from code/test failures.

### F-02 — Main test suite references an obsolete migration filename
**Evidence:** `tests/core.test.js` reads `supabase/migrations/20261228053000_restrict_rpc_execution_to_anon.sql`, while the current migration in the main tree is `20261228100944_restrict_rpc_execution_to_anon.sql`.

**Action:** Correct the test reference and verify it against the actual migration. PR #11 proposes this correction, along with the service-role-only item read grant already applied directly in production. Do not treat the PR as accepted until checks execute.

### F-03 — Menu editor can lose unsaved edits during receiver refresh
**Evidence:** Main `web/staff.js` refresh path redraws the setup/editor workspace on each successful refresh. PR #12 changes this to avoid rebuilding the editor while a child control has focus.

**Action:** Validate the proposed fix with a regression test that types a changed price, waits through multiple receiver refresh cycles, saves, reloads and confirms the database value. Also test blur behaviour and remote menu changes. PR #12's Vercel preview status is success, but a preview status alone is not functional acceptance.

### F-04 — Image upload permission fix needs end-to-end proof
**Evidence:** The Edge Function verifies receiver access, reads the item through the service role, uploads to the `menu-images` bucket and saves image metadata. The service-role SELECT grant is recorded in PR #11.

**Action:** Test with the existing paired receiver: upload a supported image, verify the Storage object, verify `image_url/image_path` metadata, reload Menu Studio and confirm the guest menu displays the image. Confirm anon/authenticated still cannot directly read the item table.

### F-05 — Realtime change-signal proposal requires database review
**Evidence:** PR #13 and PR #14 both add `app_change_events`, an anon-readable metadata-only signal table, Realtime publication membership and triggers on items/orders/settings.

**Risk/review:** This is a new production database migration and changes Realtime publication membership. Review topic visibility, RLS, trigger permissions, event volume, publication state, migration rollback and behaviour when Realtime is unavailable before any production application.

**Action:** Do not apply this migration to production until isolated DB tests pass and the owner explicitly approves it. Polling fallback must remain reliable.

### F-06 — PR #14 combines in-scope billing work with explicitly deferred feedback
**Evidence:** PR #14 adds billing columns and replaces guest order RPCs, and also adds guest ratings/comments, feedback storage, feedback RPCs and a staff feedback panel.

**Decision:** Do not merge PR #14 as-is. Guest feedback is explicitly outside the Basic Phase. Audit the billing changes independently for inclusive/exclusive tax, service charge, rounding, historical orders, idempotency and backward compatibility. Retain only independently verified Basic Phase requirements.

### F-07 — Management master-data coverage needs completion audit
**Evidence:** Existing staff/settings UI includes menu setup, room settings, QR output and reports. The main source tree does not show a distinct dining-table master module or table-specific persistent master-data migration.

**Action:** Map current room/service-point data and QR resolution first. Design a separate table master only if required by real hotel operations; preserve existing room IDs, QR tokens and room mappings. Any schema addition must be additive, isolated-tested and separately approved before production.

### F-08 — Deployment previews are not a substitute for CI or restaurant-PC testing
**Evidence:** Recent PR status checks include Vercel build-rate-limit failures for PR #11/#13/#14 and a successful Vercel status for PR #12. A Vercel status reports deployment/build outcome, not complete functional acceptance.

**Action:** Do not bypass Vercel plan limits. Use an available preview only for controlled browser smoke testing. Complete the Windows receiver copy-install test and rollback test before release.

## 3. Current PR triage

| PR | Proposed change | Basic Phase disposition |
|---|---|---|
| #11 | Service-role item read grant + obsolete test path correction | Candidate for isolated test and review; do not accept on source inspection alone |
| #12 | Avoid Menu Studio redraw while editor control has focus | Candidate defect fix; add/execute persistence regression test |
| #13 | Realtime signal table + guest/staff redraw/reconnect changes | Review as one migration-bearing candidate; isolated DB and multi-browser tests required |
| #14 | PR #13 changes + billing + guest feedback | Do not merge as-is; feedback is deferred, billing must be separated and audited |
| #15 | Earlier product plan | Superseded by merged Basic Phase scope |
| #16 | Product plan and complete Basic Phase acceptance scope | Merged documentation-only; no app or production changes |

PRs #13 and #14 overlap substantially. Do not merge both or combine them blindly.

## 4. Test evidence required before implementation acceptance

1. JavaScript syntax and unit tests.
2. CSV import/export round-trip tests with malformed rows and unchanged item identity.
3. SQL lifecycle tests on a disposable database, including invalid transitions, cancellation, recall and receiver authorization.
4. Guest browser test: existing QR → correct menu → cart → price validation → one order → status tracking.
5. Staff browser test: existing paired receiver → notification → KDS progression → cancellation → KOT print/reprint.
6. Management browser test: menu edit/image upload/import/export, room/table management, QR decode and settings save.
7. Recovery tests: refresh, reconnect, offline/online, receiver restart and repeated submission.
8. Mobile/tablet/desktop viewport and accessibility checks.
9. Windows copy-install and rollback test.
10. Production invariant comparison proving QR tokens, receiver key, room mappings and data are unchanged.

## 5. Current release position

- Basic Phase scope is documented and merged.
- This audit is based on repository source and PR diffs, not a local runtime build.
- No new production migration, pairing reset, QR rotation or production deployment was performed by this audit.
- No application PR is declared accepted or release-ready by this document.
- The complete current source ZIP is still required to perform local installation, run the full application/test suite and build a complete replacement ZIP in this environment.

**Release gate:** No production release until all Basic Phase acceptance IDs pass with recorded evidence and the owner approves the candidate.
