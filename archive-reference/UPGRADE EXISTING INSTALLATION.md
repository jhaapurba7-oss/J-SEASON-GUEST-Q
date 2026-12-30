# Updating the existing RestroOrder installation

This checklist is for the live restaurant installation only. It preserves the printed QR codes, the paired restaurant PC and all Supabase records.

## Before replacing files
- Confirm the current production URL is still `https://restroorder.vercel.app`.
- Make a copy of the current RestroOrder folder.
- Do not run database setup scripts or migrations as part of a normal application-file update.
- Do not clear browser history/site data, local storage, or change browser profile.

## Keep the receiver running while Windows is locked
- Windows **Lock** is supported: the local server and staff browser page continue running while the screen is locked, provided the PC stays awake and connected to the internet.
- The launcher disables automatic sleep/hibernation on AC power. The monitor can still turn off; this is separate from system sleep.
- Actual Sleep or Hibernate suspends Python, the browser and network activity. No local app can keep its live heartbeat or receive/print orders during that state. Keep the PC plugged in and awake; do not choose Sleep or close the server window.
- The receiver is still a browser-based client, not a Windows service. Keep the staff page open in the same browser profile. A reboot, user logoff, browser exit, network outage or power loss interrupts the receiver until it is started/reconnected.

## Replace the application folder
1. Close the restaurant receiver tab.
2. Stop the old `Start on Windows.bat` command window so port 8000 is released.
3. Replace the old application files with the new release. Keep the release's `web/config.js` pointing to the existing Supabase project.
4. Start the new `Start on Windows.bat`.
5. Use the same browser profile and `http://localhost:8000/staff.html`. The saved receiver key is browser local storage at the same origin; it is not a file in the application folder.
6. Wait for **Connected to Supabase**. Do not re-pair if it reconnects automatically.
7. Verify the backend heartbeat is current (less than 90 seconds old), then scan the existing printed QR on a phone.

## QR and pairing must not change
- Keep the existing production QR URL and token exactly as printed.
- Never generate or print a QR from a preview deployment.
- Never reset the pairing PIN, revoke the current receiver or delete `restroorder.receiverKey` during an ordinary upgrade.
- Only use a separately approved receiver-recovery procedure if the physical PC was replaced or its device was intentionally revoked.

## New settings and guest usability controls
- Open the receiver's **Settings** tab. Confirm the hotel name, restaurant phone, order pause state and late threshold load from the existing database.
- Save settings only after checking the values. The late threshold controls KDS priority alerts.
- Confirm active room suggestions appear on a guest phone. An unknown numeric room should show a warning, not silently rewrite the entered location.
- Confirm recent orders and the last-checked timestamp appear on the guest page.
- The `receiver_settings_controls` migration is additive and is already applied to the connected Supabase project. Do not run `setup.sql` or recreate the database.

## Verify the upgrade
- Guest menu loads and reports restaurant online.
- One test order reaches the restaurant PC once, with the correct location and total.
- Existing tickets still show their original line items and prices after a menu edit.
- Staff menu edit, sold-out, archive/restore and CSV preview/import/export work.
- KDS state changes and guest tracking work.
- Print a KOT and verify it on the actual kitchen printer.
- Restart the browser and PC; verify automatic receiver reconnection.
- Confirm the public site is deployed to the same Vercel production project/domain before considering the guest experience updated.

## Rollback
If the local receiver fails after replacing files, stop its server, restore the backed-up application folder, and start the original `Start on Windows.bat` again. Keep the same browser profile and local address. Do not roll back or reset Supabase data to recover from a front-end file issue.
