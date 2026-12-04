#!/usr/bin/env bash
# Runs the RLS tests against a throwaway local Postgres (no Docker, no Supabase CLI):
# initdb in a temp dir → shim → every migration in order → every supabase/tests/*.test.sql.
# Usage: scripts/test-rls.sh        (needs initdb/pg_ctl/psql on PATH, e.g. brew install postgresql@16)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TMP="$(mktemp -d)"
PORT="${PGPORT_TEST:-54329}"
cleanup() { pg_ctl -D "$TMP/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$TMP"; }
trap cleanup EXIT
initdb -D "$TMP/data" -U postgres --auth=trust >/dev/null
pg_ctl -D "$TMP/data" -o "-p $PORT -k $TMP -c listen_addresses=''" -l "$TMP/log" start -w >/dev/null
PSQL=(psql -h "$TMP" -p "$PORT" -U postgres -d postgres -v ON_ERROR_STOP=1 -q -X)
"${PSQL[@]}" -c "create extension if not exists pgcrypto" >/dev/null
"${PSQL[@]}" -f "$ROOT/supabase/tests/local-shim.sql" >/dev/null
for f in "$ROOT"/supabase/migrations/*.sql; do
  echo "migrate  $(basename "$f")"
  "${PSQL[@]}" -f "$f" >/dev/null
done
for f in "$ROOT"/supabase/tests/*.test.sql; do
  echo "test     $(basename "$f")"
  "${PSQL[@]}" -t -f "$f" | grep -v '^[[:space:]]*$' | sed 's/^/         /'
done
