#!/bin/sh
# A read-only logical backup. Configure libpq through PGSERVICE / PGPASSFILE
# or PGHOST, PGDATABASE, PGUSER and a protected PGPASSFILE.
set -eu
umask 077
if [ "$#" -ne 1 ]; then
  echo "Usage: backup-postgres.sh <private-backup-directory>" >&2
  exit 2
fi
if [ -z "${PGSERVICE:-}" ] && { [ -z "${PGHOST:-}" ] || [ -z "${PGDATABASE:-}" ] || [ -z "${PGUSER:-}" ]; }; then
  echo "Set an explicit libpq service or PGHOST, PGDATABASE and PGUSER." >&2
  exit 2
fi
command -v pg_dump >/dev/null
command -v pg_restore >/dev/null
destination=$1
mkdir -p "$destination"
tmp=$(mktemp "$destination/.zirba-backup.XXXXXX")
trap 'rm -f -- "$tmp"' EXIT HUP INT TERM
pg_dump --no-password --format=custom --file="$tmp"
pg_restore --list "$tmp" >/dev/null
final="$destination/zirba-$(date -u +%Y%m%dT%H%M%SZ)-${tmp##*.}.dump"
# Do not overwrite another backup. Both files are on the same filesystem.
ln "$tmp" "$final"
rm -f -- "$tmp"
trap - EXIT HUP INT TERM
printf '%s\n' "$final"
