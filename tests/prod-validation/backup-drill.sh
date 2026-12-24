#!/bin/sh
# Backup and restore drill for an environment's database.
#
#   DATABASE_URL=postgres://... tests/prod-validation/backup-drill.sh <out-dir>
#
# Reads only from the source: pg_dump of the application schema (public),
# restored into a throwaway local PostgreSQL 17 container, then compares the
# exact row count of every table and the Alembic revision. Run it while nothing
# writes to the source, or the counts taken after the dump can differ. Writes the dump size,
# the timings and the comparison to <out-dir>/db-backup-restore.txt. The dump
# itself and the connection string are never written to <out-dir>.
set -eu
OUT=${1:?output directory}
: "${DATABASE_URL:?set DATABASE_URL}"
IMAGE=postgres:17-alpine
WORK=$(mktemp -d)
NAME=securehub-restore-drill-$$
trap 'docker rm -f "$NAME" >/dev/null 2>&1 || true; rm -f "$WORK/dump" "$WORK/src.env"; rmdir "$WORK" 2>/dev/null || true' EXIT
umask 077
printf 'DATABASE_URL=%s\n' "$DATABASE_URL" > "$WORK/src.env"
mkdir -p "$OUT"
LOG="$OUT/db-backup-restore.txt"

{
  echo "# Database backup and restore drill - $(date -u +%FT%TZ)"
  echo "Source: the environment's PostgreSQL (connection string from the cluster secret, not recorded)"
  start=$(date +%s)
  docker run --rm --env-file "$WORK/src.env" -v "$WORK:/w" "$IMAGE" \
    sh -c 'pg_dump "$DATABASE_URL" --schema=public --no-owner --no-privileges --format=custom --file=/w/dump'
  dumped=$(date +%s)
  echo "Backup: pg_dump --schema=public --format=custom, $(du -k "$WORK/dump" | cut -f1) KiB in $((dumped - start)) s"

  docker run -d --name "$NAME" -e POSTGRES_PASSWORD=drill "$IMAGE" >/dev/null
  until docker exec "$NAME" pg_isready -U postgres >/dev/null 2>&1; do sleep 1; done
  docker cp "$WORK/dump" "$NAME:/tmp/dump"
  # An empty database without the default public schema, which the dump creates itself.
  docker exec "$NAME" createdb -U postgres drill
  docker exec "$NAME" psql -U postgres -d drill -qc "drop schema public"
  docker exec "$NAME" pg_restore -U postgres -d drill --no-owner --no-privileges /tmp/dump 2> "$WORK/restore.err" || true
  restored=$(date +%s)
  echo "Restore: pg_restore into a new PostgreSQL 17 container in $((restored - dumped)) s; $(grep -c 'error' "$WORK/restore.err" || true) restore errors"
  grep -i 'error' "$WORK/restore.err" | head -5 || true
  rm -f "$WORK/restore.err"

  echo
  echo "Row counts (source -> restored):"
  : > "$WORK/src.txt"
  for t in $(docker run --rm --env-file "$WORK/src.env" "$IMAGE" sh -c 'psql "$DATABASE_URL" -Atc "select tablename from pg_tables where schemaname='"'"'public'"'"' order by 1"'); do
    s=$(docker run --rm --env-file "$WORK/src.env" "$IMAGE" sh -c "psql \"\$DATABASE_URL\" -Atc 'select count(*) from public.\"$t\"'")
    r=$(docker exec "$NAME" psql -U postgres -d drill -Atc "select count(*) from public.\"$t\"")
    mark=OK; [ "$s" = "$r" ] || mark=DIFF
    printf '  %-34s %8s -> %8s  %s\n' "$t" "$s" "$r" "$mark"
    echo "$mark" >> "$WORK/src.txt"
  done
  src_rev=$(docker run --rm --env-file "$WORK/src.env" "$IMAGE" sh -c 'psql "$DATABASE_URL" -Atc "select version_num from public.alembic_version"')
  dst_rev=$(docker exec "$NAME" psql -U postgres -d drill -Atc "select version_num from public.alembic_version")
  echo
  echo "Alembic revision: source $src_rev, restored $dst_rev"
  tables=$(wc -l < "$WORK/src.txt" | tr -d ' ')
  diffs=$(grep -c DIFF "$WORK/src.txt" || true)
  rm -f "$WORK/src.txt"
  if [ "$diffs" = 0 ] && [ "$src_rev" = "$dst_rev" ]; then
    echo "Backup and restore drill: PASS ($tables tables, all row counts equal)"
  else
    echo "Backup and restore drill: FAIL ($diffs of $tables tables differ)"
  fi
} 2>&1 | tee "$LOG"
