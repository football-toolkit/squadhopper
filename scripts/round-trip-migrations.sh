#!/usr/bin/env bash
# Round-trips migrations against the temporary Supabase that CI starts, for
# the CI job `migrations`. Usage: bash scripts/round-trip-migrations.sh <version>…
#
# For each version V, in the order given (newest first):
#   1. reset to just before V and dump the schema ("before");
#   2. reset to just after V and dump it ("after");
#   3. run V's rollback; the schema must equal "before";
#   4. run V's migration again; the schema must equal "after".
# Rules for migrations and rollbacks: supabase/AGENTS.md.
set -euo pipefail

if [ "$#" -eq 0 ]; then
  echo "::error::No versions given. Usage: bash scripts/round-trip-migrations.sh <version>…" >&2
  exit 1
fi

work="${RUNNER_TEMP:-$(mktemp -d)}/round-trip"
mkdir -p "$work"

db_containers="$(docker ps --filter 'name=^supabase_db_' --format '{{.Names}}')"
if [ "$(printf '%s\n' "$db_containers" | grep -c .)" -ne 1 ]; then
  echo "::error::Expected one running supabase_db_* container, found: ${db_containers:-none}. Did Supabase start?" >&2
  exit 1
fi
db="$db_containers"

# Dumps the local schema. The CLI drops comment lines, which include the
# \restrict lines with a random key that recent pg_dump versions write.
dump() {
  supabase db dump -f "$1"
}

# Runs a SQL file in one transaction, stopping at the first error, as the
# postgres role, like the CLI's migration runner. "postgres" is the local
# stack's fixed development password, not a secret. On an error, fails with
# the given message after psql's own.
run_sql() {
  local file="$1" message="$2"
  if ! docker exec -i -e PGPASSWORD=postgres "$db" \
    psql -h 127.0.0.1 -U postgres -d postgres \
    -v ON_ERROR_STOP=1 --single-transaction -q -f - < "$file"; then
    echo "::error file=$file::$message" >&2
    exit 1
  fi
}

# Fails with the diff when two dumps differ.
compare() {
  local expected="$1" actual="$2" message="$3"
  if ! diff -u "$expected" "$actual"; then
    echo "::error::$message" >&2
    exit 1
  fi
}

all_versions=()
for file in supabase/migrations/*.sql; do
  [ -e "$file" ] || continue
  name="$(basename "$file")"
  all_versions+=("${name:0:14}")
done

for version in "$@"; do
  matches=(supabase/migrations/"${version}"_*.sql)
  if [ "${#matches[@]}" -ne 1 ] || [ ! -e "${matches[0]}" ]; then
    echo "::error::Expected one file supabase/migrations/${version}_*.sql." >&2
    exit 1
  fi
  migration="${matches[0]}"
  rollback="supabase/rollbacks/$(basename "$migration")"

  # The number of migrations from this one on, so the reset stops just before it.
  count=0
  for other in "${all_versions[@]}"; do
    if [[ ! "$other" < "$version" ]]; then
      count=$((count + 1))
    fi
  done

  echo "::group::Round trip of $migration"
  supabase db reset --last "$count"
  dump "$work/$version-before.sql"
  supabase db reset --version "$version"
  dump "$work/$version-after.sql"

  run_sql "$rollback" \
    "Running the rollback failed: $rollback stopped at the SQL error above. Fix the rollback."
  dump "$work/$version-rolled-back.sql"
  compare "$work/$version-before.sql" "$work/$version-rolled-back.sql" \
    "$rollback doesn't undo $migration: the schema after the rollback differs from the schema before the migration (diff above). Fix the rollback."

  run_sql "$migration" \
    "The second apply failed: $migration stopped at the SQL error above when applied again after its rollback. Usually the rollback left behind something the migration creates: make the rollback remove it."
  dump "$work/$version-reapplied.sql"
  compare "$work/$version-after.sql" "$work/$version-reapplied.sql" \
    "$migration doesn't apply cleanly after its rollback: the schema differs from the first apply (diff above). Fix the rollback so it removes everything the migration adds."
  echo "::endgroup::"
  echo "Round trip passed: $migration"
done
