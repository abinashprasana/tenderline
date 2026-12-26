#!/usr/bin/env bash
# Restore a backup into a running Postgres. DESTRUCTIVE: replaces the target database contents.
#   scripts/restore.sh tenderline /backups/tenderline-20261111T020000Z.dump
# Stop the app first (`docker compose stop app`) so nothing writes during the restore.
# On a new server set APP_DB_PASSWORD too: roles are not part of a dump, and the app logs in as its own.
set -euo pipefail

DB="${1:?usage: restore.sh <database> <dump-file>}"
FILE="${2:?usage: restore.sh <database> <dump-file>}"
[ -f "$FILE" ] || { echo "no such file: $FILE" >&2; exit 1; }

read -r -p "This will DROP and recreate '$DB'. Type the database name to continue: " confirm
[ "$confirm" = "$DB" ] || { echo "aborted"; exit 1; }

if ! psql -d postgres -tAc "SELECT 1 FROM pg_roles WHERE rolname = 'tenderline_app'" | grep -q 1; then
  : "${APP_DB_PASSWORD:?this server has no tenderline_app role yet: set APP_DB_PASSWORD to create it}"
  psql -d postgres -q -v ON_ERROR_STOP=1 -v pw="$APP_DB_PASSWORD" \
    <<<"CREATE ROLE tenderline_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD :'pw';"
fi

dropdb --if-exists --force "$DB"
createdb --owner="${PGUSER:-tenderline}" "$DB"
pg_restore --no-owner --role="${PGUSER:-tenderline}" --dbname="$DB" "$FILE"
echo "restored $DB from $FILE. Start the app again; it re-applies any newer migrations on boot."
