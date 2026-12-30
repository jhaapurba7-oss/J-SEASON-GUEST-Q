# The Han Hotel Guest Ordering — deployment and release runbook

## Architecture
- Static guest and receiver web app: `web/`, served by Vercel from the repository root with `vercel.json` output directory `web`.
- Supabase project: `fpkibouzfgojxecsacgi`, Mumbai (`ap-south-1`).
- Guest URL: `https://the-han-guest-ordering.vercel.app/?t=00000000-0000-4000-8000-000000000001`
- Receiver URL: `https://the-han-guest-ordering.vercel.app/staff.html`

## Release guardrails
1. Keep `settings.accepting_orders=false` until the receiver is paired, a controlled test is passed, and the restaurant confirms pricing and tax policy.
2. The current production tenant is The Han Hotel. Both menu source sets are retained together; do not re-run legacy menu replacement migrations.
3. Never expose a Supabase service-role key in browser files or GitHub.
4. Historical SQL is under `supabase/migrations-reference/`; do not move it into `supabase/migrations/` or run it with `supabase db push` until the live migration ledger is reconciled.
5. Production guest access must be public. Vercel SSO protection should apply to Preview only; staff actions remain protected by receiver pairing and server-side receiver-key checks.

## Verification before enabling orders
- Open the guest URL on a phone without a Vercel login and confirm the menu loads.
- Open `/staff.html`, pair only the authorized restaurant receiver, and confirm the device appears as active.
- Verify receiver board, kitchen routing/status transitions, print ticket, guest tracking, service requests, menu edits, image upload, and reconnect behavior.
- Place one controlled test order with restaurant authorization; verify one and only one ticket reaches the receiver and kitchen.
- Confirm order totals, service charge, VAT inclusion/exclusion and currency with the restaurant before enabling orders.
- Confirm pause/resume works. Keep ordering paused until all checks pass.

## Current baseline
The Supabase project is healthy. The database currently reports 117 menu records (112 listed), 27 active rooms, 0 orders, 0 active receiver devices, and `accepting_orders=false`. The browser publishable key and URL in `web/config.js` target this independent project. These facts do not constitute end-to-end acceptance.
