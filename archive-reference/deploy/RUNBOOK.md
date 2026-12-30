# Go-live runbook: Supabase + Vercel

Do this outside meal service, with the phone ready for orders.

## Before the day
- [ ] Vercel: team `apurba8` was on Hobby on 30 Dec 2026. Upgrade to Pro (Hobby is for non-commercial use).
- [ ] Supabase: plan is Pro (Free projects pause when idle and have no automatic backups).
- [ ] Live on 30 Dec 2026: commit `c37acee` of `apurbazxa-png/restroOrder` `main`, deployment
      `dpl_HS8hG9KencaZZhTdUH2koct5mxd4`. This is the rollback target. Pushing `main` deploys to production.
- [ ] Supabase: project `umwlxbmgsbyvduttfqqr` (same as the live `config.js`).

- [ ] Until this release is live, do not press Deactivate on "Universal QR" in Settings: it stops every QR.

## 1. Back up
- [ ] Supabase > Database > Backups: confirm a backup from today, or export with `pg_dump`.
- [ ] Staff screen > Menu & items > Export full catalogue CSV. Keep the file.

## 2. Database (SQL Editor)
- [ ] Run `deploy/1_preflight.sql`. Any `MISSING - STOP` row: stop and send the result for review.
- [ ] Run `deploy/2_upgrade.sql`. One transaction: an error means nothing changed.
- [ ] Run `deploy/3_verify.sql`. All rows `PASS`.
- [ ] Do not run `setup.sql`, older migrations or `supabase db push` on the live project.
- Already open guest phones keep working: the old screens were tested against the new database.

## 3. Website (Vercel)
- [ ] Commit to a branch and open a pull request. Wait for CI to pass.
- [ ] Preview deployments use the LIVE database (`web/config.js`). Look, but do not order or pair from a preview.
- [ ] Merge to `main`. Vercel project settings: Root Directory = repository root (`vercel.json` serves `web/`).
- [ ] `main` also syncs to Hugging Face through GitHub Actions.
- [ ] Never print a QR from a preview address.

## 4. Restaurant PC
- [ ] The PC runs its own copy from `localhost:8000`, so Vercel does not update it.
      Follow `UPGRADE EXISTING INSTALLATION.md`: replace the folder, same browser profile. Do not clear site data.
- [ ] Press the red sound button if it shows.
- The image-upload Edge Function is unchanged: no redeploy.

## 5. Smoke test (10 minutes)
- [ ] Android and iPhone: scan the printed QR, place one order each.
- [ ] PC beeps; accept, kitchen, ready, out, delivered; phone follows.
- [ ] Print one kitchen ticket.
- [ ] Settings: pause ordering, phone shows paused; resume.
- [ ] Call waiter and request bill appear on the PC.
- [ ] Change one price, check the phone, change it back.
- [ ] Check dishes for display order 0 or wrong "sold out".

## If something is wrong
| Problem | Action |
| --- | --- |
| Website broken | Vercel > Deployments > previous > Instant Rollback |
| Menu or staff screen errors after step 2 | Run `deploy/4_rollback.sql` |
| Orders not arriving | Pause ordering, take orders by phone |

## Every week
- Export the menu CSV and confirm the latest database backup.
