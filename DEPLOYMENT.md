# The Han Hotel Guest Ordering — deployment and release runbook

## Architecture
- Static guest and receiver web app: `web/`, served by Vercel from the repository root with `vercel.json` output directory `web`.
- Supabase project: `fpkibouzfgojxecsacgi`, Mumbai (`ap-south-1`).
- Guest URL: `https://the-han-guest-ordering.vercel.app/?t=00000000-0000-4000-8000-000000000001`
- Receiver URL: `https://the-han-guest-ordering.vercel.app/staff.html`

## Receiver availability and Windows sleep
- The hosted application and Supabase are not hosted on the restaurant PC. Vercel serves the pages and Supabase stores application data.
- The Windows launcher is an optional local static-file server for the receiver page. It is not the production backend and must not be treated as a 24/7 cloud server.
- A sleeping, hibernating, shut-down, or disconnected receiver PC cannot keep its browser session, live order board, audio alerts, or locally attached printer active. No batch file can override Windows sleep or keep a local browser working while the PC is asleep.
- If the receiver PC must sleep, use the hosted receiver URL from another awake, authorized device. When the original PC wakes, reopen/reload the hosted receiver and confirm its connection status before processing orders.
- If the restaurant needs orders to be actively monitored and printed while that PC sleeps, use a separate always-on, awake receiver/kitchen device or a properly configured server-side notification/printing integration. Do not assume a sleeping PC can print.
- When using the local launcher, keep the PC awake and plugged in; its launcher disables automatic sleep/hibernation timeouts on AC. The screen may turn off and Windows may be locked.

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
The Supabase project is healthy. The database baseline previously reported 117 menu records (112 listed), 27 active rooms, no persisted test orders, and `accepting_orders=false`. These facts do not constitute end-to-end acceptance.
