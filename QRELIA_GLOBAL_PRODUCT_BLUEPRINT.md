# QRelia — Global Product Blueprint and End-to-End Delivery Roadmap

**Purpose:** Define the path from discovery and source audit to a reliable, globally competitive hospitality guest-service platform. This is a product/engineering blueprint, not an implementation claim or production-change authorisation.

## 1. Vision and positioning

QRelia is a guest-to-operations service platform for restaurants, boutique hotels, resorts and multi-outlet hospitality groups. It is more than a QR menu, but is not initially a replacement for a full POS, PMS or accounting system.

**Core service loop:** Guest request → correct location → validated order → staff acknowledgement → kitchen/service fulfilment → guest-visible status → completion → operational insight.

Win through operational reliability, ease of use, fast setup, clear service context, safe upgrades and trustworthy support—not feature count.

**Promise:** no guest app install/account; correct menu/location/price; reliable staff handoff; clear status; manager self-service; QR and receiver continuity; recoverable operation; exportable customer data.

## 2. Customers, personas and journeys

**Initial segments:** independent restaurants/cafés, boutique/business hotels, resorts with room service and multiple venues. Later: groups and enterprise properties.

| Persona | Required outcome |
|---|---|
| Guest | Correct location/menu, clear total, quick confirmation and status |
| Service staff | No missed ticket; correct location; simple fulfilment |
| Kitchen | Readable KOT, quantities, notes, priority and cancellation clarity |
| Supervisor | Accurate live board, exceptions and shift handover |
| Owner/manager | Menu control, reports, safe settings and dependable data |
| Property admin | Location setup and verified QR printing |
| IT/support | Diagnostics, backup, rollback and controlled access |

Journey: scan QR; resolve property/outlet/location; browse menu; select supported items and notes; review location and charges; server revalidates; create exactly one order with immutable snapshots; notify correct receiver; staff progress allowed states; guest sees own status; manager reviews history and reports.

Every journey must cover loading, empty, validation, timeout, retry, offline, duplicate, cancellation and permission-denied states.

## 3. Product capability map

### Core guest
- Tokenised QR entry, location resolution and property/outlet identity.
- Categories, search, item details, images, prices and availability.
- Quantity, basket, item/order notes and location confirmation.
- Server-authoritative service/tax calculation and total.
- Duplicate-safe submission, order reference and guest-safe status.
- Paused service and unavailable-item handling.

### Staff and kitchen
- Existing paired receiver model initially; no forced re-pair.
- Live KDS with full ticket context, elapsed/late indicators.
- New-order chime on/off/test.
- Explicit lifecycle and valid transitions.
- Cancellation/rejection acknowledgement.
- KOT print/reprint, printer guidance, active ticket search/history.
- Reconnect and restart recovery.

### Management
- Dashboard with real, reconcilable figures.
- Menu/category/item maintenance and safe image upload.
- Import/export preview, validation and row-level errors.
- Separate room and dining table/service-point masters where required.
- Stable QR mapping and print studio.
- Order history, basic reports/export, pause/resume and supported settings.
- Change history for important configuration.

### Deferred until core acceptance
Staff identities/roles; complex modifiers/combos/allergen governance; seat/course assignment; payment/tips/refunds; POS/PMS/accounting integrations; reservations/waitlists; loyalty/marketing; feedback/reviews; forecasting/AI; native apps; multi-property enterprise controls. Add only with validated demand and complete workflows.

## 4. Domain model and data rules

Separate tenant/property, outlet, service location (room/table/terrace/cabana), QR credential/mapping, menu/category/item, later modifier group/option, order, immutable order-line snapshot, append-only order events, receiver/device, printer profile, versioned billing/tax configuration and audit event.

Rules:
- Stable IDs, not display names.
- Money as integer minor units plus ISO currency; no floating-point billing.
- UTC timestamps rendered in configured IANA timezone.
- Preserve order-time item/price snapshots.
- Server owns price, availability, permission and state transitions.
- Idempotency keys protect order/payment creation.
- Tenant/outlet scope enforced in database and API.
- Define retention, export, deletion and backup; minimise guest personal data.

## 5. Architecture target

Logical components: lightweight guest web client; separate staff/KDS and management workspaces; authoritative API/database contracts; minimal metadata-only realtime notifications; validated object storage; narrowly scoped privileged server/edge functions; separate development, CI, staging, acceptance and production environments; structured observability.

Boundaries:
- UI does not own billing or lifecycle rules.
- Treat client input as untrusted.
- Explicit grants, RLS and fixed search paths for privileged functions.
- No broad anonymous table access or service-role secret in browser.
- Realtime failure falls back safely to polling.
- Validate upload size/content/ownership.
- Version and test migrations against production-like copies.
- Never use production as a test fixture.

## 6. Security, privacy and trust

Threat-model QR guessing/replay, spam, scraping, stolen receiver credentials, privilege escalation, cross-tenant access, malicious uploads and data leakage.

Controls: high-entropy credentials and controlled revocation; rate/payload limits; verify receiver for every mutation; least privilege/RLS/grant tests; XSS/SQL injection/open-redirect protection; safe text rendering; TLS/security headers; dependency and secret scanning; safe audit logs; incident/patch/customer-notification process; independent penetration testing before enterprise claims.

Map applicable privacy, tax, consumer and data-residency rules for each market. Never claim GDPR, PCI DSS, SOC 2 or ISO certification without evidence and appropriate assessment. Use qualified payment providers; avoid storing raw card details.

## 7. Internationalisation and accessibility

Translation-ready UI; locale-aware dates/numbers/currency; ISO currency with correct minor-unit handling; IANA property timezone; long-string and RTL readiness; WCAG 2.2 AA product target; semantic controls, labels, keyboard/focus and screen-reader feedback; contrast and non-colour status cues; readable KDS; touch-friendly controls; reduced-motion support. Test real translations and assistive technologies.

## 8. Performance and resilience targets

Proposed targets to validate—not current claims:

| Measure | Target |
|---|---|
| Guest first load | p75 <2.5s on representative mobile network |
| Interaction | p75 INP <200ms |
| Layout shift | CLS ≤0.1 |
| Order submit | p95 <2s when healthy |
| Staff notification | p95 <3s on normal connected network |
| Availability | Begin at 99.5% monthly; pursue 99.9% after maturity |
| Duplicate accepted orders | Zero under tested retries |
| Acknowledged order loss | Zero in tested restart/reconnect scenarios |
| Recovery | Restore and rollback drills at least quarterly |

Design for bounded retry/backoff, idempotency, clear offline state, realtime-to-polling fallback, refresh/restart recovery, backups, restore drills, health checks and incident runbooks. Never show an unconfirmed order as accepted.

## 9. Design system and usability

Create reusable tokens/components for typography, colour, spacing, status, buttons, forms, validation, empty states, confirmations, tables, cards and dialogs. Guest: few steps and clear total. KDS: glanceable, high contrast and low cognitive load. Management: predictable navigation and safe destructive actions. Protect unsaved edits; preserve focus/scroll during refresh; show server-confirmed save state. Conduct usability sessions with guests, service, kitchen and managers.

## 10. Quality engineering

Test pyramid:
1. Unit: calculations, validation, formatting and transitions.
2. API/RPC contracts and permission tests.
3. Database: transactions, RLS, grants, idempotency, triggers and migrations.
4. Browser: guest, staff and management.
5. Multi-client end-to-end.
6. Visual/accessibility.
7. Load/performance.
8. Security/abuse and tenant isolation.
9. Upgrade, backup, restore and rollback.
10. Controlled customer acceptance.

Required scenarios: simultaneous orders; price changes while basket open; duplicate taps/timeouts; background receiver; reconnect/restart; realtime outage; cancellation racing preparation; invalid QR; cross-tenant attempts; invalid/oversized upload; malformed import; printer failure/reprint; timezone/tax rounding; backup restore and schema upgrade.

Feature done means: criteria first; UI/API/database implemented; permissions and validation tested; all UI states; tests actually executed; manual evidence where needed; responsive/accessibility review; monitoring/support notes; docs; no critical/high defect; rollback/disable path.

## 11. Observability and metrics

Measure QR-to-menu load, menu-to-order conversion, submission success/failure, submit-to-acknowledgement, received-to-ready/delivered time, cancellations/reasons, receiver uptime/reconnect, menu publish/image upload success and support incidents. Use correlation-ID structured logs, latency/error metrics, DB/realtime health, actionable alerts and incident communication. Never log receiver keys, service-role secrets or unnecessary guest details.

## 12. Integrations

Potential later adapters: POS, PMS/room charge, payment, accounting, printers, messaging, identity and webhooks. Each must define source of truth, authentication/rotation, idempotency/retry, reconciliation, conflict resolution, degraded mode, monitoring, versioning, support and commercial terms. CSV export is not a two-way integration.

## 13. Customer administration and support

Before commercial scale: onboarding checklist; menu/location templates; QR verification; receiver recovery guide; staff quick-start; severity-based support; release notes/known issues; customer-authorised secret-redacted diagnostics; backup/restore; data export/account closure; status/incident communication; audited support access.

## 14. Commercial readiness

Pricing aligned with property/outlets/devices; synthetic demo/trial; transparent onboarding/support terms; appropriate terms/privacy/data-processing documents; subscription lifecycle only when supported; customer export/exit path; truthful sales materials. Validate willingness to pay and measurable service improvement with pilot customers.

## 15. Roadmap from scratch to global maturity

### Stage 0 — Discovery
Interview guests, staff, kitchen, owners and IT; observe peak service; map ordering, printer, location and cancellation; select first segment; define outcomes and market requirements.
**Gate:** validated problem, personas, workflows, scope and success metrics.

### Stage 1 — Technical baseline
Inventory source, schema, RPCs, Edge Functions, storage, hosting and dependencies; record deployment/rollback; map visible controls to handlers and persistence; reproduce defects; establish isolated CI/staging.
**Gate:** repeatable build/test environment and documented baseline.

### Stage 2 — Basic operational product
Complete guest QR/menu/cart/order/status; receiver/alerts/KDS/cancellation/KOT; management menu/location/QR/settings/history; basic reporting/export; safe install/upgrade/backup/rollback.
**Gate:** all Basic acceptance tests pass on a copy installation with real multi-client workflows.

### Stage 3 — Reliability and pilot
Load/failure/recovery, security/privacy, accessibility/usability, observability, support runbooks and a small consenting-property pilot.
**Gate:** pilot outcomes met, no critical/high defects, support/recovery proven.

### Stage 4 — Multi-property foundation
Tenant isolation, outlet/device management, entitlements, repeatable onboarding, audit, export, account closure and support.
**Gate:** independent tenant-security tests and repeatable onboarding.

### Stage 5 — Advanced service
Modifiers/combos/allergen governance, seat/course workflows, staff identities/roles, advanced routing and qualified-provider payment flows.
**Gate:** complete workflows accepted by kitchen, operations and finance.

### Stage 6 — Integrations
Prioritised POS/PMS/payment/accounting adapters, versioned API/webhooks, reconciliation and degraded modes.
**Gate:** contract tests and customer acceptance per integration.

### Stage 7 — Intelligence
Operational analytics, configurable reports, forecasting only with adequate data, feedback/service recovery with privacy controls.
**Gate:** measurable customer benefit and safe, explainable behaviour.

### Stage 8 — Global enterprise maturity
Independent security assessment, formal compliance where justified, regional/data-residency design, enterprise identity/audit, disaster recovery, localisation and regional support.
**Gate:** independently evidenced security, resilience, compliance and customer readiness.

Dates and estimates follow source audit, customer interviews and technical sizing—not guesses.

## 16. Release governance and protected production

Every release needs scoped criteria, reviewed diff/DB impact, executed CI, manual evidence, security/privacy review, migration compatibility, rollback, staging acceptance, release notes, owner approval for production changes, monitoring and post-release review.

For current RestroOrder installation:
- Never rotate existing QR URLs/tokens without an approved migration.
- Never reset/revoke paired receiver or saved key.
- Never reset production data, replay setup SQL or reseed menu.
- Never apply production migration without disclosure and explicit approval.
- Preserve historical orders and price snapshots.
- Preserve production domain/deployment and rollback until approval.
- No secrets in commits, logs or ZIPs.

Severity: Critical = data loss, tenant exposure, order corruption, compromise or unusable service; High = major guest/staff path broken or unsafe price/state; Medium = degraded with safe workaround; Low = cosmetic. Critical/high block release.

Maintain living PRD, architecture decisions, data dictionary, threat model, defect register, test evidence, migration ledger, compatibility matrix, release/rollback runbook, known limitations and customer feedback.

## 17. Global launch checklist

- [ ] Guest, staff and management journeys complete.
- [ ] Tenant isolation and authorisation verified.
- [ ] Secure QR and credential lifecycle.
- [ ] Idempotent ordering and immutable price snapshots.
- [ ] Backup/restore and disaster recovery drill.
- [ ] Load/performance tested at declared capacity.
- [ ] WCAG 2.2 AA target assessed.
- [ ] Currency/timezone/localisation tested.
- [ ] Privacy, retention and export workflows.
- [ ] Independent security assessment and vulnerability process.
- [ ] Monitoring, alerts and incident runbooks.
- [ ] Onboarding, training and support.
- [ ] Upgrade compatibility and rollback proven.
- [ ] Legal/compliance/integration claims evidenced.
- [ ] Pilot outcomes and customer value measured.

## 18. Immediate execution order for this repository

1. Obtain and inspect latest complete source ZIP.
2. Reconfirm main, PRs, CI and production baseline.
3. Establish runnable local/isolated database/browser tests.
4. Reproduce/fix price persistence and image upload.
5. Verify guest pricing, idempotency, order and status.
6. Verify existing receiver, alerts, KDS, cancellation and KOT.
7. Complete menu, room/table, QR, settings, history and reports.
8. Add end-to-end, security, accessibility, recovery and load tests.
9. Build and verify complete replacement ZIP on a copy installation.
10. Pilot and accept Basic Phase.
11. Only then progress to later stages.

## 19. Evidence boundary

The Basic Phase scope and source-level audit have been recorded. This blueprint is a plan, not proof of implementation. A complete current source ZIP and runnable test environment are still required for local build, full execution and verified replacement packaging.

**Global competitiveness is earned through trustworthy operations, security, usability, measurable service improvement and disciplined delivery—not unsupported claims or premature feature expansion.**
