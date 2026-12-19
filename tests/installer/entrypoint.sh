#!/bin/sh
# Run with a stub migration command and distinct application and DDL roles.
set -eu
root=$(cd "$(dirname "$0")/../.." && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
sed "s|cd /opt/migrate|cd '$work'|" "$root/docker/entrypoint.sh" >"$work/start"
cat > "$work/bun" <<'STUB'
#!/bin/sh
set -eu
[ "$DATABASE_URL" = ddl ]
echo "$*" >> calls
STUB
chmod +x "$work/bun"
export DATABASE_URL=app MIGRATE_DATABASE_URL=ddl PATH="$work:$PATH"
for mode in true false; do
  MIGRATE_ON_START=$mode sh "$work/start" sh -ec '
    [ "$DATABASE_URL" = app ]
    [ -z "${MIGRATE_DATABASE_URL+x}" ]'
done
[ "$(cat "$work/calls")" = "$(printf 'prisma migrate deploy\nprisma/bootstrap.ts')" ]
