#!/usr/bin/env bash
# Build a NEW database (test, QA or disaster recovery). Never run against the live database.
# Usage: scripts/fresh-install.sh "postgresql://...new-empty-project..."
#
# The order matters: 20261227_jseason_universal_qr.sql must run first. Sorting by file name puts
# it after the 20261227HHMMSS files, so `supabase db push` on an empty project fails. The file is
# not renamed, because a new version number would make the live project run it again.
set -euo pipefail
db=${1:?Give the connection string of a new, empty database}
cd "$(dirname "$0")/.."
run() { echo "== $1"; psql "$db" -X -q -v ON_ERROR_STOP=1 -f "$1"; }
existing=$(psql "$db" -XAtc "select to_regclass('public.orders') is not null")
[ "$existing" = f ] || { echo "This database already has an orders table. Stopping."; exit 1; }
run setup.sql
run supabase/migrations/20261227_jseason_universal_qr.sql
for f in $(ls supabase/migrations/*.sql | grep -v _jseason | LC_ALL=C sort); do run "$f"; done
