# Supabase migration status

The Han Hotel production database already has 17 migrations recorded, applied through the Supabase integration. Their recorded versions/names do not match the historical filenames in the RestroOrder source archive.

To prevent accidental reapplication, the historical SQL files are kept in `migrations-reference/`, outside the Supabase CLI migration directory. The directory `supabase/migrations/` is intentionally not populated by this source import.

Before adding or applying future schema changes:
1. Export and inspect the current Supabase migration ledger.
2. Reconcile each already-applied schema change to a canonical migration file and version.
3. Add only genuinely new, reviewed migrations under `supabase/migrations/`.
4. Apply one reviewed migration at a time and verify its result.

Do not run `supabase db push`, `setup.sql`, the archived The Han migrations, or the legacy deployment SQL against the production project. The database's current `set_menu_item_image` function already validates a generic Supabase Storage URL rather than the old RestroOrder project URL.


Production data was populated non-destructively through the Supabase SQL editor: 82 J season CSV items plus 30 The Han Chinese menu items (112 listed total). The Han room list contains 26 PMS rooms plus the universal QR entry (27 active locations). Existing menu items were matched by item code where available. The original The Han menu replacement and VAT migrations remain reference-only; the replacement clause was not run.
