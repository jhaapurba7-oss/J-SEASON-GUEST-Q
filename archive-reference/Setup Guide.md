# RestroOrder — live installation and operations guide

## Important: this is an existing live installation

The production Supabase project and printed universal QR codes are already in use. An application-file update is **not** a new hotel setup.

- Keep the existing production domain: `https://restroorder.vercel.app`.
- Keep the already-printed universal QR URL and its existing token unchanged. Do not generate new QR codes, rotate room tokens, change room assignments, or print a Vercel preview URL.
- Keep the existing paired restaurant receiver. Do not reset the pairing PIN, revoke the receiver, clear browser site data, or switch the browser profile as part of a normal update.
- Do not run `setup.sql`, re-seed the menu, truncate tables, or replay old migrations against the live database.
- Menu, room, receiver and order records live in Supabase, not in the downloaded application folder.

## Permanent guest QR workflow

The same universal QR is placed in guest rooms and all ordering areas. It opens the production guest menu. Guests enter their room number or current area (for example, Room 203, Lobby, Garden or Outside) before placing an order. The location is shown to the restaurant receiver and on the kitchen ticket.

The current production QR URL is:

`https://restroorder.vercel.app/index.html?t=00000000-0000-4000-8000-000000000001`

**Preserve this exact URL and token.** A new Vercel deployment on the same production project/domain does not require reprinting the QR. Never print a preview URL.

## Updating the restaurant PC application files

The Windows receiver is a static web app served locally. The root-level `Start on Windows.bat` starts Python's local web server and opens `http://localhost:8000/staff.html`. The launcher disables automatic sleep and hibernation **while on AC power** so Windows can lock and turn off the display without suspending the receiver. It does not prevent screen lock or display timeout. Keep the PC plugged into power. On battery, Windows may still sleep to protect battery life.

1. Back up the current RestroOrder folder before replacing anything.
2. Keep the restaurant PC connected to its power adapter. The receiver cannot process orders or send heartbeats while Windows is asleep/hibernating; the launcher prevents automatic sleep on AC power.
2. On the restaurant PC, close the RestroOrder browser tab and stop the old `Start on Windows.bat` terminal/server.
3. Extract the new release into the same application folder (or replace the folder contents while retaining the new release's `web/config.js`). Do not edit the Supabase project URL or publishable key. Never put a secret/service-role key in browser code.
4. Keep using the same browser profile and the exact local address `http://localhost:8000/staff.html`. The paired receiver key is stored in that browser's local storage under `restroorder.receiverKey`, not in the application folder. Replacing application files does not remove it; clearing browser site data, changing browser profile, hostname or port can make the receiver appear unpaired.
5. Run `Start on Windows.bat`. A previously paired receiver should reconnect automatically and show **Connected to Supabase**. Do not enter a new pairing code when automatic reconnection succeeds.
6. Confirm the receiver heartbeat is current (the backend considers it online for 90 seconds after its last heartbeat), then open the public guest QR on a phone and confirm the menu says the restaurant is online.
7. If the receiver says **Connection needed**, first check internet, that the local server is running, the same browser profile and `localhost:8000`. Do not reset pairing or revoke a device to troubleshoot a normal file update. Only perform a separately approved recovery if the PC was actually replaced or its receiver was revoked.

The local application folder does not contain the live orders or menu database. Do not delete browser site data or the backup folder. Keep the same local origin so the existing browser pairing and preferences continue to work.

## Production website deployment

The public QR opens the existing Vercel production domain; the restaurant PC's local staff page connects to the same Supabase backend. Replacing local PC files alone does **not** update the public guest website. A public release must be deployed to the existing Vercel project and existing production domain after CI and acceptance checks pass. Do not change domains or QR tokens as part of that deployment.

## Guest ordering and menu safety rules

- Guest menu data is loaded from Supabase; the CSV file in this repository is a catalogue/import source, not the live database itself.
- Rates are stored as integer paisa (for example, NPR 180 = 18000).
- A guest cart keeps the selected item name and price. If staff changes the live menu before checkout, the guest is shown the change and must explicitly accept the new price. The app must never silently reprice the cart.
- Once an order is accepted, its line items and total are historical snapshots. Menu edits, sold-out changes, archive/restore and later imports must not rewrite that ticket.
- Marking an item sold out prevents new orders but retains it in the catalogue. Archiving hides it from the guest menu but retains historical order data and allows restoration.
- Use import preview and download a catalogue backup before bulk changes. Only select “complete active menu” when the uploaded file is truly the full active menu.
- The same client reference is used for safe retry; a lost response must not create a duplicate order.

## Restaurant settings and room management

The receiver's **Settings** tab is protected by the already-paired receiver key and saves to the same Supabase project.

- Edit the hotel / restaurant name and phone shown to guests.
- Pause or resume new guest orders. Paused ordering is reflected by the guest menu; it does not delete existing tickets.
- Set the late-order threshold from 1 to 120 minutes. The KDS uses this value for its late-ticket alert.
- Add room numbers or ranges in Room Master. Existing room IDs and QR tokens are retained; newly added room numbers receive new tokens.
- Deactivate a room only when its printed QR should stop accepting orders. Deactivation does not delete its row or rotate its token. Adding the same room number again reactivates that room.

Guest phones receive the active room / location suggestions from the existing menu RPC. A numeric room that is not in the active list is flagged for confirmation, but guests can still enter other valid locations such as Lobby, Garden or Outside. The guest page also retains recent order status locally and displays when status was last checked.

The additive `receiver_settings_controls` migration has already been applied to the existing Supabase project. Do not create another Supabase project or run `setup.sql` to enable these controls.

## Restaurant receiver workflow

1. Keep the receiver browser page open on the restaurant PC. Keep the PC powered, awake, connected to the internet and audible.
2. The receiver refreshes its heartbeat and order board every four seconds.
3. Check guest-entered location, items, quantities, notes and total before processing.
4. Progress tickets through Received → Preparing → Ready → Delivered (and use rejection/cancellation controls only when appropriate).
5. Print the KOT using the browser print dialog and verify the selected kitchen printer. Silent automatic printing is not provided by the browser-only release.
6. If the receiver is offline, new guest orders are rejected rather than queued for later. Take urgent orders by phone until the receiver reconnects.

## Release acceptance checklist

- [ ] Production QR URL and token are unchanged.
- [ ] Existing receiver key reconnects without a new pairing.
- [ ] Restaurant heartbeat is current and guest menu reports online.
- [ ] Test guest order appears once with the correct location, items and total.
- [ ] Staff can move the test ticket through the KDS lifecycle and guest tracking updates.
- [ ] A menu price edit changes the guest menu but does not silently reprice an existing cart or rewrite a placed order.
- [ ] Sold-out, archive, restore and CSV import/export behave correctly.
- [ ] KOT output is checked on the actual printer.
- [ ] Browser restart, restaurant PC restart and internet reconnect are tested.
- [ ] CI passes and the exact production build is verified before promoting it.

For a new Supabase project, use a separately reviewed provisioning procedure. Do not use this live-upgrade guide to recreate or reset the existing production database.
