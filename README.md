# JSeason Guest Ordering

Independent guest QR ordering, restaurant receiver and kitchen display application.

## Deployment safety
- Production Supabase project: `fpkibouzfgojxecsacgi` (Mumbai, `ap-south-1`).
- Production web project: `jseason-guest-ordering`.
- Guest ordering remains intentionally paused until security and operational acceptance checks pass.
- Historical SQL is retained under `supabase/migrations-reference/`; it is not a runnable Supabase migration directory.
- Do not run `supabase db push`, `setup.sql`, or legacy RestroOrder/The Han deployment scripts against the production project.
- The browser config contains only the public Supabase publishable key. Never place service-role credentials in `web/`.

See `DEPLOYMENT.md` and `supabase/MIGRATION-STATUS.md` before changing production.
