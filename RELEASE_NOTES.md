# Release: premium build

## Changes
- Guest: menu first, order tracker, favourites, order again, cart +/-, Order more fix.
- Staff: kitchen summary, ticket search, dark mode, on-time late alerts, report counts and printing.
- Safety: default pairing code removed, waiting-order limit, CSV formula protection, security headers.

## Go live
1. Back up the database.
2. In Supabase SQL Editor run, in order: `20261231000000_disable_default_pairing_code.sql`, `20261231000100_limit_waiting_orders.sql`.
3. Check `restaurant_devices` for unknown devices.
4. Merge to `main`, then deploy.
5. Test on iPhone, Android and the restaurant PC: order to delivered, cancel, sound, KOT, offline and back.

Paired receivers, rooms and QR tokens are unchanged. The SQL above has not been run against a database.

## Stability pass
- One ticket search (the original one); kitchen summary stays on the Orders page only.
- Opened kitchen panels stay open during live updates.
- Guest status ignores late replies and shows the delivery step.

## Guest additions
- English / Nepali / Chinese key labels (have native speakers check them), dish details, order confirmation, call button, printable summary.

## Service and motion
- Call waiter, request bill, star feedback; staff alert panel. Run `20261231000200_service_requests.sql` (not yet run against a database).
- Scroll reveal, button ripple, fly-to-cart, back to top (off when the phone asks for reduced motion).

## QA fixes (30 Dec 2026)
Deploy with `deploy/RUNBOOK.md` (it replaces the manual SQL steps above).

Fixed:
- Saving any menu item reset its display order to 0.
- Restoring a menu by import (for example after "Archive all") brought every item back sold out.
- Guest menu repeated category headings; paused ordering and room suggestions never reached guests.
- "Order more" lost the status of the earlier order, including a rejection.
- The universal QR could be deactivated from the room list.
- "Add rooms" button stayed disabled; late-alert minutes needed a reload.
- Restaurant board used half the screen on wide displays.
- A fresh database could not be built; use `scripts/fresh-install.sh` (new, empty database only).
