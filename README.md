# JSeason Guest Ordering

Independent guest QR ordering, restaurant receiver and kitchen display application.

## Deployment safety
- The production Supabase project is `fpkibouzfgojxecsacgi` (Mumbai).
- Guest ordering is intentionally paused until security and operational acceptance checks are complete.
- Do not apply the archived RestroOrder/The Han setup scripts or tenant-specific migrations.
- Reconcile the local migration filenames with the already-applied Supabase migration history before any future `supabase db push`.
- The browser configuration must contain only the public Supabase publishable key; never commit service-role credentials.
