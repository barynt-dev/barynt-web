#!/bin/sh
# Tests for install.sh's own logic — configuration, .env handling, versions,
# argument parsing. No Docker, no network: the functions are loaded with
# BARYNT_SOURCED=1 and called directly. The full install runs end-to-end in
# .github/workflows/installer.yml.
#
#   sh tests/installer/test.sh        (also: dash …, bash …)

# The globals below are read by the sourced install.sh, not by this file.
# shellcheck disable=SC2034,SC2329
# shellcheck source-path=SCRIPTDIR

set -eu

ROOT=$(cd "$(dirname "$0")/../.." && pwd)
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

FAILED=0
PASSED=0

pass() { PASSED=$((PASSED + 1)); }
fail() {
  FAILED=$((FAILED + 1))
  printf 'FAIL: %s\n' "$*" >&2
}
# eq NAME EXPECTED ACTUAL
eq() {
  if [ "$2" = "$3" ]; then pass; else fail "$1: expected [$2], got [$3]"; fi
}
# matches NAME REGEX VALUE
matches() {
  if printf '%s' "$3" | grep -Eq "$2"; then pass; else fail "$1: [$3] doesn't match $2"; fi
}

BARYNT_SOURCED=1
# Never touch a real /usr/local/bin/barynt on the machine running the tests.
BARYNT_BIN_DIR="$WORK/bin"
mkdir -p "$BARYNT_BIN_DIR"
# shellcheck source=../../install.sh
. "$ROOT/install.sh"

# The defaults `main` would set.
reset() {
  COMMAND='' DIR="$WORK/$1" VERSION=1.0.0 DOMAIN='' FILES_DOMAIN='' SOURCE='' IMAGE='' OUTPUT='' CHANNEL=''
  ASSUME_YES=1 DRY_RUN=0 NO_START=0 NO_BACKUP=0 PURGE=0 FORCE=0 INSTALL_DOCKER=0
  DOCKER='' CLI=barynt OS='' ARCH='' TMP="$WORK/tmp-$1"
  ACCESS='' OPT_HOST='' OPT_PORT='' OPT_S3_PORT='' EXTRA_ENV='' BUSY_PORTS='' PORT_KEY=''
  smtp_host='' smtp_port='' smtp_user='' smtp_pass='' smtp_from='' SMTP_TEST_TO=''
  ADMIN_EMAIL='' PORTS_FIXED='' PORTS_MOVED='' SMTP_STATUS=off PROJECT_NAME=barynt LINK_MINUTES=''
  for k in $PORT_KEYS; do unset "PORT_$k"; done
  mkdir -p "$DIR" "$TMP"
}

# ─── write_env: server ───────────────────────────────────────────────────────

reset server
DOMAIN="https://Issues.example.com/"
write_env >/dev/null
eq "domain is cleaned of scheme and path, lower-cased" "issues.example.com" "$(env_get DOMAIN)"
eq "files domain defaults to files.<domain>" "files.issues.example.com" "$(env_get FILES_DOMAIN)"
eq "AUTH_URL is https" "https://issues.example.com" "$(env_get AUTH_URL)"
eq "S3 public endpoint is the files domain" "https://files.issues.example.com" "$(env_get COMPOSE_S3_PUBLIC_ENDPOINT)"
eq "version pinned" "1.0.0" "$(env_get BARYNT_VERSION)"
matches "AUTH_SECRET is 64 hex" '^[0-9a-f]{64}$' "$(env_get AUTH_SECRET)"
matches "POSTGRES_PASSWORD is 64 hex" '^[0-9a-f]{64}$' "$(env_get POSTGRES_PASSWORD)"
matches "S3 secret is 64 hex" '^[0-9a-f]{64}$' "$(env_get S3_SECRET_ACCESS_KEY)"
if [ "$(env_get AUTH_SECRET)" != "$(env_get POSTGRES_PASSWORD)" ]; then pass; else fail "secrets must differ"; fi
eq "own Compose project, not the checkout's" "barynt" "$(env_get COMPOSE_PROJECT_NAME)"
eq ".env is private" "600" "$(stat -c %a "$DIR/.env" 2>/dev/null || stat -f %Lp "$DIR/.env")"

# ─── write_env: local ────────────────────────────────────────────────────────

reset local
write_env >/dev/null
eq "local AUTH_URL" "http://localhost:3000" "$(env_get AUTH_URL)"
eq "local S3 endpoint" "http://localhost:9000" "$(env_get COMPOSE_S3_PUBLIC_ENDPOINT)"
eq "local has no domain" "" "$(env_get DOMAIN)"

# ─── write_env: explicit files domain, test image ────────────────────────────

reset custom
DOMAIN=barynt.example.org FILES_DOMAIN=cdn.example.org IMAGE=barynt
write_env >/dev/null
eq "explicit files domain" "cdn.example.org" "$(env_get FILES_DOMAIN)"
eq "test image recorded" "barynt" "$(env_get BARYNT_IMAGE)"

# ─── Compose project name (BARY-267) ─────────────────────────────────────────

# An installation from before COMPOSE_PROJECT_NAME was written keeps the
# project its volumes belong to.
reset legacy
printf 'BARYNT_VERSION="1.1.2"\nAUTH_SECRET="x"\n' >"$DIR/.env"
(unset COMPOSE_PROJECT_NAME; ensure_project_name)
eq "legacy install stays on orbit" "orbit" "$(env_get COMPOSE_PROJECT_NAME)"
ensure_project_name
eq "a written name is never changed" "orbit" "$(env_get COMPOSE_PROJECT_NAME)"

reset legacyexported
printf 'BARYNT_VERSION="1.1.2"\n' >"$DIR/.env"
(COMPOSE_PROJECT_NAME=mybarynt && export COMPOSE_PROJECT_NAME && ensure_project_name)
eq "a name exported in the shell is kept" "mybarynt" "$(env_get COMPOSE_PROJECT_NAME)"

reset newproject
write_env >/dev/null
(COMPOSE_PROJECT_NAME=other && export COMPOSE_PROJECT_NAME && ensure_project_name)
eq "a new install keeps barynt" "barynt" "$(env_get COMPOSE_PROJECT_NAME)"

# ─── .env quoting ───────────────────────────────────────────────────────────
# Each form was checked against `docker compose run … printenv`: Compose reads
# \' as an escape inside single quotes, so a quote or a backslash means double
# quotes. env_get has to undo exactly what env_quote wrote.

reset envquote
: >"$DIR/.env"
# shellcheck disable=SC1003,SC2016 # literal values on purpose
for v in 'pa$HOMEw"x\n#y' "it's \"q\" \\ \$HOME" 'a b # c' "x'y\$z\\\\w" 'end\' 'a\\b' 'x\"y' '$$a$' 'q\$' ' sp '; do
  env_set A "$v"
  eq "round trip [$v]" "$v" "$(env_get A)"
done
eq "plain value in single quotes" "A='a b # c'" "$(env_line A 'a b # c')"
# shellcheck disable=SC1003
eq "trailing backslash in double quotes" 'A="end\\"' "$(env_line A 'end\')"
eq "quote escapes \$ and \"" "A=\"it's \\\"q\\\" \\\$x\"" "$(env_line A "it's \"q\" \$x")"
# shellcheck disable=SC2016
printf 'A="x$$y"\n' >"$DIR/.env"
# shellcheck disable=SC2016
eq "legacy \$\$ is read as \$" 'x$y' "$(env_get A)"
eq "a line break is refused" 10 "$(
  (env_quote "$(printf 'a\nb')" >/dev/null 2>&1) || echo $?
)"

if grep -q '^[[:space:]]*container_name:' "$ROOT/docker-compose.yml"; then
  fail "docker-compose.yml must not set container_name (collides with a checkout)"
else pass; fi

# ─── wizard: input checks (BARY-269) ─────────────────────────────────────────

for p in 1 80 3000 65535; do
  if valid_port "$p"; then pass; else fail "$p is a port"; fi
done
for p in 0 65536 abc "" 3000x -1 0080000; do
  if valid_port "$p"; then fail "[$p] isn't a port"; else pass; fi
done
for d in issues.example.com a.b xn--bcher-kva.example; do
  if valid_domain "$d"; then pass; else fail "$d is a domain"; fi
done
for d in localhost devserver 192.168.1.2 "-bad.example.com" "a..b" "has space.com" "x_y.com"; do
  if valid_domain "$d"; then fail "[$d] isn't a public domain"; else pass; fi
done
for h in devserver nas.local 192.168.1.20 10.0.0.1; do
  if valid_lan_host "$h"; then pass; else fail "$h is a LAN host"; fi
done
for h in localhost 256.1.1.1 "bad host" "" "http//x"; do
  if valid_lan_host "$h"; then fail "[$h] isn't a LAN host"; else pass; fi
done
if valid_email "a@b.example"; then pass; else fail "a@b.example is an address"; fi
if valid_email "Barynt <a@b>"; then fail "a display name isn't a bare address"; else pass; fi
eq "address out of a sender" "barynt@example.com" "$(mail_address "Barynt <barynt@example.com>")"
eq "bare sender stays" "a@b.example" "$(mail_address "a@b.example")"

# Without a terminal a bad value given by flag stops the install …
if (ASSUME_YES=1; x=nope; ask_valid x "Port" "nope" valid_port "Not a port" >/dev/null 2>&1); then
  fail "ask_valid without a terminal must stop on a bad value"
else pass; fi
# … and choose takes the default.
reset choose
picked=''
choose picked "Q" lan "public|A" "lan|B" "local|C"
eq "choose without a terminal takes the default" "lan" "$picked"

# ─── wizard: access modes ────────────────────────────────────────────────────

reset accessflags
DOMAIN="https://issues.example.com/x" && resolve_access
eq "a domain means public" "public" "$ACCESS"
eq "the domain is cleaned" "issues.example.com" "$DOMAIN"
reset accesshost
OPT_HOST="http://devserver:3000/" && resolve_access
eq "a host means lan" "lan" "$ACCESS"
eq "the host is cleaned" "devserver" "$OPT_HOST"
reset accessnone
resolve_access
eq "nothing means local" "local" "$ACCESS"
if (ACCESS=cloud; resolve_access >/dev/null 2>&1); then fail "unknown access must fail"; else pass; fi

reset lan
OPT_HOST=devserver OPT_PORT=3100
write_env >/dev/null
eq "lan AUTH_URL" "http://devserver:3100" "$(env_get AUTH_URL)"
eq "lan S3 endpoint" "http://devserver:9000" "$(env_get COMPOSE_S3_PUBLIC_ENDPOINT)"
eq "lan app binds everywhere" "0.0.0.0" "$(env_get APP_BIND)"
eq "lan S3 binds everywhere" "0.0.0.0" "$(env_get S3_BIND)"
eq "moved app port recorded" "3100" "$(env_get APP_PORT)"
eq "default ports aren't written" "" "$(env_get S3_PORT)"
eq "lan has no domain" "" "$(env_get DOMAIN)"

reset lannohost
if (ACCESS=lan; write_env >/dev/null 2>&1); then fail "lan without a host must fail"; else pass; fi
if (ACCESS=public; write_env >/dev/null 2>&1); then fail "public without a domain must fail"; else pass; fi

reset localport
OPT_PORT=3001 OPT_S3_PORT=9100
write_env >/dev/null
eq "local AUTH_URL follows the port" "http://localhost:3001" "$(env_get AUTH_URL)"
eq "local S3 follows the port" "http://localhost:9100" "$(env_get COMPOSE_S3_PUBLIC_ENDPOINT)"
eq "local stays on loopback" "" "$(env_get APP_BIND)"

reset portstays
OPT_PORT=3000 && resolve_access && port_set APP_PORT 3001
write_env >/dev/null
eq "a port moved after the flag stays moved" "http://localhost:3001" "$(env_get AUTH_URL)"

reset extraenv
add_env DB_PORT=5433
add_env 'SMTP_FROM=Barynt <x@y.example>'
write_env >/dev/null
eq "--env port recorded once" "1" "$(grep -c '^DB_PORT=' "$DIR/.env")"
eq "--env port" "5433" "$(env_get DB_PORT)"
eq "--env value with spaces" "Barynt <x@y.example>" "$(env_get SMTP_FROM)"
if (add_env "lower=1" 2>/dev/null); then fail "--env needs an upper-case key"; else pass; fi
if (add_env "NOEQUALS" 2>/dev/null); then fail "--env needs KEY=VALUE"; else pass; fi

reset smtp
smtp_host=smtp.example.com smtp_port=465 smtp_user=me smtp_pass='p"w' smtp_from="Barynt <me@example.com>"
write_env >/dev/null
eq "smtp host" "smtp.example.com" "$(env_get SMTP_HOST)"
eq "465 is TLS" "true" "$(env_get SMTP_SECURE)"
eq "smtp from" "Barynt <me@example.com>" "$(env_get SMTP_FROM)"
eq "smtp password" 'p"w' "$(env_get SMTP_PASS)"
reset nosmtp
write_env >/dev/null
eq "no smtp unless asked for" "" "$(env_get SMTP_HOST)"

# ─── wizard: ports ───────────────────────────────────────────────────────────

reset ports
BUSY_PORTS=$(printf '3000\n3001\n')
port_set S3_PORT 3002
eq "next free skips busy and our own" "3003" "$(next_free_port 2999 APP_PORT)"
PORT_KEY=APP_PORT
if free_port 3000; then fail "a busy port isn't free"; else pass; fi
if free_port 3002; then fail "a port another service has isn't free"; else pass; fi
if free_port 3004; then pass; else fail "3004 is free"; fi

# check_ports: a taken default just moves (and is listed); a port asked
# for by flag stops a run without a terminal and says how to move it.
# shellcheck disable=SC2329
busy_ports() { printf '5432\n3000\n'; }
reset ports
out=$( (check_ports; printf 'APP=%s DB=%s MOVED=%s\n' "$(port_get APP_PORT)" "$(port_get DB_PORT)" "$PORTS_MOVED") 2>&1) && status=0 || status=$?
eq "taken defaults don't stop the install" "0" "$status"
matches "taken defaults move to the next free port" 'APP=3001 DB=5433' "$out"
matches "moved ports are listed" 'MOVED=Barynt 3001 \(instead of 3000\), database 5433 \(instead of 5432\)' "$out"
busy_ports() { printf '80\n443\n'; }
reset portsproxy
ACCESS=lan && resolve_access
out=$( (check_ports; printf 'HTTP=%s MOVED=[%s]\n' "$(port_get HTTP_PORT)" "$PORTS_MOVED") 2>&1)
matches "outside public, Caddy's moved ports are listed too" 'HTTP=81 MOVED=\[Caddy HTTP 81 \(instead of 80\), Caddy HTTPS 444' "$out"
busy_ports() { printf '5432\n3000\n'; }

reset portsfixed
OPT_PORT=3000 && resolve_access
add_env DB_PORT=5432
out=$( (check_ports) 2>&1) && status=0 || status=$?
eq "a taken port asked for by flag stops the install" "18" "$status"
matches "names the database port" '5432 \(database\) — pick another with --env DB_PORT=N' "$out"
matches "names the app port" '3000 \(Barynt\) — pick another with --port N' "$out"
matches "says nothing was changed" 'nothing was changed' "$out"
reset portsfixed2
add_env DB_PORT=5432
eq "--env DB_PORT doesn't go to EXTRA_ENV" "" "$EXTRA_ENV"
eq "--env DB_PORT is fixed" " DB_PORT" "$PORTS_FIXED"
# shellcheck disable=SC2329
busy_ports() { :; }

# A port asked for by flag that one of the defaults has: the default moves.
reset portsflagdefault
OPT_PORT=9000 && resolve_access
out=$( (check_ports; printf 'APP=%s S3=%s\n' "$(port_get APP_PORT)" "$(port_get S3_PORT)") 2>&1) && status=0 || status=$?
eq "--port 9000 on a free machine doesn't stop" "0" "$status"
matches "--port 9000 is kept, file storage moves" 'APP=9000 S3=9002' "$out"

reset portzero
if valid_port 08; then fail "08 isn't a port"; else pass; fi
if valid_port 0; then fail "0 isn't a port"; else pass; fi
if valid_port 65536; then fail "65536 isn't a port"; else pass; fi
if valid_port 443; then pass; else fail "443 is a port"; fi
if (add_env HTTP_PORT=080 >/dev/null 2>&1); then fail "--env HTTP_PORT=080 must fail"; else pass; fi

reset publicports
DOMAIN=issues.example.com
add_env HTTPS_PORT=8443
if (resolve_access >/dev/null 2>&1); then fail "public with HTTPS_PORT=8443 must fail"; else pass; fi
reset publicdup
DOMAIN=issues.example.com
port_set HTTP_PORT 443
if (resolve_access >/dev/null 2>&1); then fail "public with HTTP_PORT=443 must fail"; else pass; fi

# ─── wizard: flags that contradict each other ────────────────────────────────

reset conflict1
ACCESS=local DOMAIN=issues.example.com
if (resolve_access >/dev/null 2>&1); then fail "--access local with --domain must fail"; else pass; fi
reset conflict2
DOMAIN=issues.example.com OPT_HOST=nas
if (resolve_access >/dev/null 2>&1); then fail "--domain with --host must fail"; else pass; fi
reset samedomain
DOMAIN=issues.example.com FILES_DOMAIN=issues.example.com
if (resolve_access && check_domains) >/dev/null 2>&1; then fail "files domain = domain must fail"; else pass; fi
reset lanhost
ACCESS=lan
out=$( (resolve_access; configure_access >/dev/null 2>&1; printf '%s' "$OPT_HOST") 2>/dev/null)
if [ -n "$out" ]; then pass; else fail "lan without --host picks an address"; fi

# ─── confirm_yes / confirm without a terminal ────────────────────────────────

reset confirms
eq "confirm_yes without a terminal is yes" "yes" "$( (ASSUME_YES=0; can_ask() { return 1; }; confirm_yes "Go?" && echo yes || echo no) )"
eq "confirm without a terminal is no" "no" "$( (ASSUME_YES=0; can_ask() { return 1; }; confirm "Go?" && echo yes || echo no) )"

# ─── directories ─────────────────────────────────────────────────────────────

# shellcheck disable=SC2088 # a literal ~ as typed, on purpose
eq "~ is expanded" "$HOME/barynt" "$(normalize_dir '~/barynt')"
eq "trailing slashes go" "/opt/barynt" "$(normalize_dir '/opt/barynt//')"
eq "/ stays /" "/" "$(normalize_dir /)"
if valid_dir /; then fail "/ isn't an installation directory"; else pass; fi
if valid_dir relative/dir; then fail "a relative directory isn't valid"; else pass; fi
if valid_dir /opt/barynt; then pass; else fail "/opt/barynt is valid"; fi

reset notinstall
printf 'OTHER=1\n' >"$DIR/.env" && : >"$DIR/docker-compose.yml"
if is_installation "$DIR"; then fail "a foreign .env isn't an installation"; else pass; fi
printf 'BARYNT_VERSION="1.0.0"\n' >"$DIR/.env"
if is_installation "$DIR"; then pass; else fail "BARYNT_VERSION marks an installation"; fi

# `curl | sh` runs as "sh" in some project directory: never take that one.
reset curlpipe
mkdir -p "$WORK/project" && printf 'BARYNT_VERSION="1"\n' >"$WORK/project/.env" && : >"$WORK/project/docker-compose.yml"
DIR=''
out=$(cd "$WORK/project" && sh -c 'BARYNT_SOURCED=1; . "$1"; OS=linux DIR=""; resolve_dir; printf "%s" "$DIR"' sh "$ROOT/install.sh")
eq "curl | sh ignores the current directory" "/opt/barynt" "$out"

# ─── wizard: a dry run end to end, without a terminal ────────────────────────

# The stubs stand in for Docker; everything else is the real install path.
install_stubs() {
  detect_docker() { DOCKER=docker; }
  dk() { case "$1" in --version) printf 'Docker version 99.0.0, build x\n' ;; esac; }
  busy_ports() { :; }
}

reset dryinstall
rmdir "$DIR"
out=$( (install_stubs; SOURCE=$ROOT DRY_RUN=1 OPT_HOST=nas.local; cmd_install) 2>&1) && status=0 || status=$?
eq "dry-run install exits 0" "0" "$status"
matches "summary shows the LAN address" 'Address +http://nas\.local:3000' "$out"
matches "summary says who reaches it" 'devices in your network' "$out"
matches "summary shows the files address" 'Files +http://nas\.local:9000' "$out"
matches "summary says email is off" 'Email +off' "$out"
matches "summary: CLI setup without --admin-email" 'Administrator +create after installation with .*login-link' "$out"
if [ -e "$DIR" ]; then fail "dry-run install created $DIR"; else pass; fi

reset dryadmin
rmdir "$DIR"
out=$( (install_stubs; SOURCE=$ROOT DRY_RUN=1 ADMIN_EMAIL=me@example.com; cmd_install) 2>&1) && status=0 || status=$?
eq "dry-run local install exits 0" "0" "$status"
matches "summary: local is this computer only" 'Address +http://localhost:3000 — this computer only' "$out"
matches "summary names the administrator" 'Administrator +me@example\.com' "$out"
reset dryadminbad
out=$( (install_stubs; SOURCE=$ROOT DRY_RUN=1 ADMIN_EMAIL=nope; cmd_install) 2>&1) && status=0 || status=$?
eq "a bad --admin-email stops" "10" "$status"

reset foreign
printf 'x\n' >"$DIR/notes.txt"
out=$( (install_stubs; SOURCE=$ROOT DRY_RUN=1; cmd_install) 2>&1) && status=0 || status=$?
eq "a non-empty foreign directory stops" "12" "$status"
matches "says why" "isn't empty and isn't a Barynt installation" "$out"

reset taken
rmdir "$DIR"
# shellcheck disable=SC2329
out=$( (install_stubs; dk() { case "$1 $2" in "--version "*) printf 'Docker version 99\n' ;; "ps -a") printf '/srv/other\n' ;; esac; }; SOURCE=$ROOT DRY_RUN=1; cmd_install) 2>&1) && status=0 || status=$?
eq "a project running elsewhere stops" "12" "$status"
matches "names where it runs" 'already running from /srv/other' "$out"
reset leftover
rmdir "$DIR"
# shellcheck disable=SC2329
out=$( (install_stubs; dk() { case "$1 $2" in "--version "*) printf 'Docker version 99\n' ;; "volume ls") printf 'barynt_orbit-db\n' ;; esac; }; SOURCE=$ROOT DRY_RUN=1; cmd_install) 2>&1) && status=0 || status=$?
eq "left-over volumes stop" "12" "$status"
matches "says what the volumes are" 'earlier Barynt installation' "$out"
reset otherproject
rmdir "$DIR"
add_env COMPOSE_PROJECT_NAME=barynt2
eq "--env COMPOSE_PROJECT_NAME sets the project" "barynt2" "$PROJECT_NAME"
if (add_env COMPOSE_PROJECT_NAME=Bad/Name >/dev/null 2>&1); then fail "a bad project name must fail"; else pass; fi

reset smtpfail
rmdir "$DIR"
out=$( (install_stubs; send_test_mail() { return 1; }; SOURCE=$ROOT DRY_RUN=1 smtp_host=smtp.example.com smtp_from="B <b@example.com>" SMTP_TEST_TO=me@example.com; cmd_install) 2>&1) && status=0 || status=$?
eq "a failed --smtp-test stops" "20" "$status"
if [ -e "$DIR" ]; then fail "a failed --smtp-test created $DIR"; else pass; fi
reset smtpto
out=$( (SMTP_TEST_TO=nope smtp_host=smtp.example.com; configure_smtp) 2>&1) && status=0 || status=$?
eq "a bad --smtp-test address stops" "10" "$status"

# ─── SMTP test mail: TLS ─────────────────────────────────────────────────────

reset tls
DRY_RUN=1
out=$(smtp_host=smtp.example.com smtp_port=587 smtp_user=me smtp_from=me@example.com send_test_mail you@example.com)
matches "with a user, TLS is required" 'curl --ssl-reqd' "$out"
out=$(smtp_host=relay.lan smtp_port=25 smtp_user='' smtp_from=me@example.com send_test_mail you@example.com)
matches "a relay without a user may go plain" 'curl --ssl --url' "$out"
DRY_RUN=0

# ─── wizard: in a terminal ───────────────────────────────────────────────────

# `script` runs the wizard on a pseudo-terminal, so /dev/tty is real and the
# answers below are typed into it. Docker and the port scan are stubbed;
# --dry-run keeps the system untouched either way, and --dir keeps it away
# from a real /opt/barynt.
if has script && script -qec true /dev/null >/dev/null 2>&1; then
  cat >"$WORK/wizard.sh" <<'DRIVER'
BARYNT_SOURCED=1
. "$1"
detect_docker() { DOCKER=docker; }
dk() { case "$1" in --version) printf 'Docker version 99.0.0, build x\n' ;; esac; }
busy_ports() { printf '3000\n'; }
unset SSH_CONNECTION SSH_TTY DISPLAY WAYLAND_DISPLAY
BARYNT_SOURCE=$2 main install --dry-run --version 1.0.0 --dir "$3"
DRIVER
  # wizard ANSWERS… — runs it, prints what the terminal showed.
  wizard() {
    printf '%s\n' "$@" | BARYNT_BIN_DIR="$WORK/bin" script -qec "sh '$WORK/wizard.sh' '$ROOT/install.sh' '$ROOT' '$WORK/wiz'" /dev/null 2>&1 | tr -d '\r' | sed "s/$(printf '\033')\[[0-9;]*m//g"
  }

  # Access 2 (LAN), a bad address and then a good one, the administrator,
  # no email, and "n" in the summary. Port 3000 is taken: it just moves.
  out=$(wizard 2 "bad host" devbox me@example.com n n)
  matches "wizard asks where Barynt is opened" 'Where will you open Barynt' "$out"
  if printf '%s' "$out" | grep -q 'Installation directory\|Update channel'; then fail "wizard asks no directory or channel"; else pass; fi
  matches "wizard rejects a bad address" 'Not a host name or IPv4 address: bad host' "$out"
  matches "wizard summary has the LAN address" 'Address +http://devbox:3001' "$out"
  matches "wizard summary lists the moved port" 'taken, so moved: Barynt 3001 \(instead of 3000\)' "$out"
  matches "wizard summary names the administrator" 'Administrator +me@example\.com' "$out"
  matches "n in the summary cancels" 'Cancelled — nothing was changed' "$out"
  if [ -e "$WORK/wiz" ]; then fail "a cancelled wizard created its directory"; else pass; fi

  # Same answers, "y" this time: the (dry) install goes ahead.
  out=$(wizard 2 devbox me@example.com n y)
  matches "confirmed wizard installs" 'Dry run finished' "$out"
  matches "confirmed wizard writes the LAN address" 'write .*/wiz/\.env \(http://devbox:3001' "$out"

  # Anything but y/n is asked again; Ctrl+D (end of input) cancels.
  out=$(wizard 1 me@example.com n maybe n)
  matches "an unclear answer is asked again" 'Please answer y or n' "$out"
  matches "then n cancels" 'Cancelled — nothing was changed' "$out"
  out=$(wizard 1 me@example.com n)
  matches "Ctrl+D at the summary cancels" 'Cancelled — nothing was changed' "$out"

  # Email: a bad port is asked again; Enter sends the test mail to the
  # administrator (a dry run only prints the curl call).
  out=$(wizard 1 me@example.com y smtp.example.com 99999 587 "" "Barynt <b@example.com>" "" y)
  matches "wizard rejects a bad SMTP port" 'Not a port \(1–65535\): 99999' "$out"
  matches "test mail goes to the administrator" 'mail-rcpt me@example\.com' "$out"
  matches "summary shows tested email" 'Email +smtp\.example\.com, from Barynt <b@example\.com> \(test mail sent\)' "$out"
else
  printf 'skip: no script command, the terminal tests of the wizard did not run\n' >&2
fi

# ─── line breaks never reach .env ────────────────────────────────────────────

reset linebreak
printf "A='1'\n" >"$DIR/.env"
if (env_set A "x
y" >/dev/null 2>&1); then fail "env_set with a line break must fail"; else pass; fi
eq "env_set with a line break keeps the old value" "1" "$(env_get A)"
if (add_env "FOO=a
b" >/dev/null 2>&1); then fail "--env with a line break must fail"; else pass; fi

# ─── compose: .env wins over the shell ───────────────────────────────────────

reset composeenv
printf "COMPOSE_PROJECT_NAME='barynt'\n" >"$DIR/.env"
# shellcheck disable=SC2030,SC2031
out=$( (dk() { printf 'APP_PORT=[%s] APP_BIND=[%s] args=%s\n' "${APP_PORT-}" "${APP_BIND-}" "$*"; }
  APP_PORT=4000 APP_BIND=0.0.0.0 && export APP_PORT APP_BIND && compose ps) 2>&1)
matches "exported ports and addresses don't reach Compose" 'APP_PORT=\[\] APP_BIND=\[\] args=compose -p barynt --profile app ps' "$out"
# shellcheck disable=SC2031
out=$( (dk() { printf 'APP_BIND=[%s]\n' "${APP_BIND-}"; }; FIRST_START_BIND=127.0.0.1 compose up -d app) 2>&1)
matches "the first start keeps Barynt on this machine" 'APP_BIND=\[127\.0\.0\.1\]' "$out"

# ─── claim_admin: nobody reaches Barynt before the administrator exists ──────

claim_stubs() {
  wait_healthy() { :; }
  compose() { printf 'compose[%s] %s\n' "${FIRST_START_BIND-}" "$*" >>"$WORK/calls.log"; }
  request_login_link() {
    printf 'link %s %s\n' "$1" "$2" >>"$WORK/calls.log"
    LINK_URL='http://nas:3000/login/link?token=t' LINK_ADMIN=$CLAIM_ADMIN
  }
}
reset claim
out=$(public_url() { echo http://localhost; }; install_access() { echo local; }; ADMIN_EMAIL=a@example.com ADMIN_LINK="http://localhost/login/link?token=retry" print_done)
matches "resumed setup prints the issued admin link" "token=retry" "$out"
: >"$WORK/calls.log"
(claim_stubs; ADMIN_EMAIL=a@example.com CLAIM_ADMIN=true claim_admin; printf 'status=%s link=%s\n' "$ADMIN_LINK_STATUS" "$ADMIN_LINK" >>"$WORK/calls.log")
eq "claim_admin: app alone on 127.0.0.1, then the link, then everything" "compose[127.0.0.1] up -d --remove-orphans app
link a@example.com 1440
compose[] up -d --remove-orphans
status=0 link=http://nas:3000/login/link?token=t" "$(cat "$WORK/calls.log")"
: >"$WORK/calls.log"
status=0
(claim_stubs; ADMIN_EMAIL=a@example.com CLAIM_ADMIN=false claim_admin) 2>/dev/null || status=$?
eq "non-admin stops setup" 17 "$status"
eq "no public restart" 2 "$(wc -l <"$WORK/calls.log" | tr -d " ")"

# ─── SMTP test address ───────────────────────────────────────────────────────

if valid_test_mail_to -; then pass; else fail "- skips the test mail"; fi
if valid_test_mail_to a@example.com; then pass; else fail "an address is a test mail target"; fi
if valid_test_mail_to ''; then fail "empty isn't a test mail target (Enter takes the default)"; else pass; fi
reset smtptestnohost
out=$( (SMTP_TEST_TO=a@example.com configure_smtp) 2>&1) && status=0 || status=$?
eq "--smtp-test without --smtp-host stops" "10" "$status"

# ─── env_set / env_get ───────────────────────────────────────────────────────

reset envset
printf '# comment\nA="1"\nB=plain\n' >"$DIR/.env"
env_set A 2
eq "replaces a quoted value" "2" "$(env_get A)"
env_set B "two words"
eq "replaces an unquoted value" "two words" "$(env_get B)"
env_set SMTP_FROM "Barynt <barynt@example.com>"
eq "appends with <> and spaces" "Barynt <barynt@example.com>" "$(env_get SMTP_FROM)"
env_set URL "https://a.example/x?y=1&z=2"
eq "keeps & and /" "https://a.example/x?y=1&z=2" "$(env_get URL)"
eq "comments survive" "# comment" "$(head -n 1 "$DIR/.env")"
eq "no duplicate keys" "1" "$(grep -c '^A=' "$DIR/.env")"
eq "missing key is empty" "" "$(env_get NOPE)"

# ─── versions ────────────────────────────────────────────────────────────────

if valid_version 1.0.0; then pass; else fail "1.0.0 is a version"; fi
if valid_version 1.0; then fail "1.0 isn't a version"; else pass; fi
if valid_version v1.0.0; then fail "v1.0.0 isn't (the v is stripped earlier)"; else pass; fi
if valid_version "1.0.0; rm -rf /"; then fail "injection isn't a version"; else pass; fi
if valid_version 1.1.0-beta.3; then pass; else fail "1.1.0-beta.3 is a version"; fi
if valid_version 1.1.0-rc.1.x-y; then pass; else fail "dotted pre-release is a version"; fi
if valid_version 1.1.0-; then fail "empty pre-release isn't a version"; else pass; fi
if valid_version "1.1.0-beta 1"; then fail "a space isn't allowed"; else pass; fi
if valid_version "1.1.0-beta.1/../x"; then fail "a path isn't a version"; else pass; fi

eq "equal" "0" "$(version_cmp 1.0.0 1.0.0)"
eq "patch" "1" "$(version_cmp 1.0.10 1.0.9)"
eq "minor beats patch" "-1" "$(version_cmp 1.0.9 1.1.0)"
eq "beta below its release" "-1" "$(version_cmp 1.1.0-beta.5 1.1.0)"
eq "beta above the release before" "1" "$(version_cmp 1.1.0-beta.1 1.0.2)"
eq "beta.10 above beta.9" "1" "$(version_cmp 1.1.0-beta.10 1.1.0-beta.9)"
eq "rc above beta" "1" "$(version_cmp 1.1.0-rc.1 1.1.0-beta.9)"
eq "numeric below text" "-1" "$(version_cmp 1.1.0-1 1.1.0-beta)"
eq "longer pre-release above" "1" "$(version_cmp 1.1.0-beta.1.1 1.1.0-beta.1)"
eq "equal betas" "0" "$(version_cmp 1.1.0-beta.2 1.1.0-beta.2)"

eq "newest of a mix" "1.1.0-beta.10" "$(printf '1.0.2\n1.1.0-beta.9\n1.1.0-beta.10\n1.0.10\n' | newest_of)"
eq "a release beats its betas" "1.1.0" "$(printf '1.1.0-beta.10\n1.1.0\n1.0.2\n' | newest_of)"
eq "garbage is skipped" "1.0.0" "$(printf 'nightly\n1.0.0\n\n' | newest_of)"
eq "nothing valid" "" "$(printf 'x\n' | newest_of)"

if is_prerelease 1.1.0-beta.1; then pass; else fail "beta is a pre-release"; fi
if is_prerelease 1.1.0; then fail "1.1.0 isn't a pre-release"; else pass; fi

# ─── channels and images ─────────────────────────────────────────────────────

eq "beta runs on the beta image" "$BETA_IMAGE" "$(image_for 1.1.0-beta.1 "")"
eq "stable stays on the default" "" "$(image_for 1.1.0 "")"
eq "back from beta to the default" "" "$(image_for 1.1.0 "$BETA_IMAGE")"
eq "explicit stable image is cleared" "" "$(image_for 1.1.0 "$STABLE_IMAGE")"
eq "stable image to beta" "$BETA_IMAGE" "$(image_for 1.2.0-rc.1 "$STABLE_IMAGE")"
eq "a local test image is kept" "barynt" "$(image_for 1.1.0-beta.1 barynt)"

reset channel
write_env >/dev/null
eq "new install is on stable" "stable" "$(env_get BARYNT_CHANNEL)"
CHANNEL='' && resolve_channel
eq "channel read from .env" "stable" "$CHANNEL"
env_set BARYNT_CHANNEL beta
CHANNEL='' && resolve_channel
eq "switched channel read back" "beta" "$CHANNEL"
CHANNEL=stable && resolve_channel
eq "flag wins over .env" "stable" "$CHANNEL"
if (CHANNEL=nightly && resolve_channel 2>/dev/null); then fail "unknown channel must fail"; else pass; fi

reset betainstall
CHANNEL=beta VERSION=1.1.0-beta.2 IMAGE=$(image_for 1.1.0-beta.2 "")
write_env >/dev/null
eq "beta install records the channel" "beta" "$(env_get BARYNT_CHANNEL)"
eq "beta install records the image" "$BETA_IMAGE" "$(env_get BARYNT_IMAGE)"

reset channelcmd
write_env >/dev/null
: >"$DIR/docker-compose.yml"
ASSUME_YES=0
eq "channel shows the current one" "stable" "$(cmd_channel </dev/null 2>/dev/null)"
cmd_channel beta </dev/null >/dev/null 2>&1
eq "channel beta is stored" "beta" "$(env_get BARYNT_CHANNEL)"
cmd_channel stable </dev/null >/dev/null 2>&1
eq "channel stable is stored" "stable" "$(env_get BARYNT_CHANNEL)"
if (cmd_channel nightly >/dev/null 2>&1); then fail "channel nightly must fail"; else pass; fi

# ─── fetch_release from a local source ───────────────────────────────────────

reset fetch
SOURCE=$ROOT
fetch_release 1.0.0 "$DIR" >/dev/null
for f in docker-compose.yml Caddyfile example.env install.sh; do
  if [ -f "$DIR/$f" ]; then pass; else fail "fetch_release copies $f"; fi
done

# ─── uninstall --purge: the directory goes, also under a root-owned parent ───

# Stubs for the parts that need Docker or root. `as_root` records the call and
# runs it with the parent made writable — what sudo would allow.
# The stubs replace install.sh functions and are called from there.
# shellcheck disable=SC2329
uninstall_stubs() {
  detect_docker_or_die() { DOCKER=docker; }
  compose() { printf 'compose %s\n' "$*" >>"$WORK/calls.log"; }
  as_root() {
    printf 'as_root %s\n' "$*" >>"$WORK/calls.log"
    chmod 755 "$(dirname "$DIR")"
    "$@"
  }
}

reset purge
DIR="$WORK/opt-writable/barynt" && mkdir -p "$DIR"
: >"$DIR/.env" && : >"$DIR/docker-compose.yml" && : >"$WORK/calls.log"
out=$( (uninstall_stubs; PURGE=1 cmd_uninstall) 2>&1) && status=0 || status=$?
eq "purge exits 0" "0" "$status"
if [ -e "$DIR" ]; then fail "purge leaves $DIR behind"; else pass; fi
matches "purge reports success" 'Barynt removed' "$out"
if grep -q '^as_root' "$WORK/calls.log"; then fail "writable parent needs no root"; else pass; fi
matches "purge removes the volumes" 'down --volumes' "$(cat "$WORK/calls.log")"

reset purgeroot
DIR="$WORK/opt-readonly/barynt" && mkdir -p "$DIR"
ln -s "$DIR/barynt" "$BIN_DIR/barynt"
: >"$DIR/.env" && : >"$DIR/docker-compose.yml" && : >"$WORK/calls.log"
chmod 555 "$WORK/opt-readonly"
if [ -w "$WORK/opt-readonly" ]; then
  # Running as root (a container): every directory is writable, nothing to test.
  pass
else
  out=$( (uninstall_stubs; PURGE=1 cmd_uninstall) 2>&1) && status=0 || status=$?
  eq "purge under a read-only parent exits 0" "0" "$status"
  if [ -e "$DIR" ]; then fail "purge under a read-only parent leaves $DIR behind"; else pass; fi
  matches "purge under a read-only parent reports success" 'Barynt removed' "$out"
  matches "purge deletes with root" "as_root rm -rf $DIR" "$(cat "$WORK/calls.log")"
  if [ -L "$BIN_DIR/barynt" ]; then fail "purge leaves the barynt link behind"; else pass; fi
fi
chmod 755 "$WORK/opt-readonly"

# ─── two installations: each keeps its own barynt link (BARY-274) ────────────

reset otherlink
DIR="$WORK/second/barynt" && mkdir -p "$DIR" "$WORK/first/barynt"
: >"$WORK/first/barynt/barynt"
rm -f "$BIN_DIR/barynt" && ln -s "$WORK/first/barynt/barynt" "$BIN_DIR/barynt"
eq "a link to another installation is someone else's" "other" "$(cli_link)"
: >"$DIR/install.sh"
out=$(install_cli 2>&1; printf 'CLI=%s\n' "$CLI")
eq "install leaves another installation's link alone" "$WORK/first/barynt/barynt" "$(readlink "$BIN_DIR/barynt")"
matches "install names its own command instead" "CLI=$DIR/barynt" "$out"
matches "install says why" 'belongs to another installation' "$out"
: >"$DIR/.env" && : >"$DIR/docker-compose.yml" && : >"$WORK/calls.log"
out=$( (uninstall_stubs; cmd_uninstall) 2>&1) && status=0 || status=$?
eq "uninstall of the second exits 0" "0" "$status"
eq "uninstall keeps the first installation's link" "$WORK/first/barynt/barynt" "$(readlink "$BIN_DIR/barynt")"

reset danglinglink
rm -f "$BIN_DIR/barynt" && ln -s "$WORK/gone/barynt" "$BIN_DIR/barynt"
eq "unknown target remains reserved" "other" "$(cli_link)"
: >"$DIR/install.sh"
install_cli >/dev/null 2>&1
eq "keep inaccessible links" "$WORK/gone/barynt" "$(readlink "$BIN_DIR/barynt")"
ln -sfn "$DIR/./barynt" "$BIN_DIR/barynt"
eq "canonical parent" ours "$(cli_link)"
rm -f "$BIN_DIR/barynt"

# The link is optional: no terminal and no sudo means $DIR/barynt, not a stop.
reset linknosudo
mkdir -p "$WORK/ro-bin" && chmod 555 "$WORK/ro-bin"
if [ -w "$WORK/ro-bin" ]; then
  pass # running as root: nothing to test
else
  out=$( (BIN_DIR="$WORK/ro-bin"; has() { [ "$1" != sudo ] && command -v "$1" >/dev/null 2>&1; }; sudo_steps) 2>&1)
  eq "without a way to root the link isn't a sudo step" "" "$out"
fi
chmod 755 "$WORK/ro-bin"

# ─── dry run changes nothing ─────────────────────────────────────────────────

reset dry
DRY_RUN=1 DOMAIN=example.org
rmdir "$DIR"
write_env >/dev/null
if [ -e "$DIR/.env" ]; then fail "dry run wrote .env"; else pass; fi

# ─── backup and restore (BARY-273) ───────────────────────────────────────────

# make_backup NAME [FILES…] — a backup archive with these files in it.
make_backup() {
  mb_name=$1 && shift
  mkdir -p "$WORK/mb/$mb_name"
  for mb_f in "$@"; do printf 'x' >"$WORK/mb/$mb_name/$mb_f"; done
  if [ -f "$WORK/mb/$mb_name/files.tar.gz" ]; then tar czf "$WORK/mb/$mb_name/files.tar.gz" -T /dev/null; fi
  tar czf "$WORK/$mb_name.tar.gz" -C "$WORK/mb" "$mb_name"
  printf '%s' "$WORK/$mb_name.tar.gz"
}
backup_stubs() {
  detect_docker_or_die() { DOCKER=docker; }
  compose() { printf 'compose %s\n' "$*" >>"$WORK/calls.log"; }
  dk() { printf 'dk %s\n' "$*" >>"$WORK/calls.log"; }
  wait_healthy() { :; }
}

reset listing
fake=$(make_backup barynt-other filesXtarXgz)
status=0
(backup_listing "$fake") 2>/dev/null || status=$?
eq "literal archive members only" 10 "$status"
bk=$(make_backup barynt-1.0.0-20260101-000000 database.dump files.tar.gz env manifest)
backup_listing "$bk"
eq "listing finds the backup's directory" "barynt-1.0.0-20260101-000000" "$BK_TOP"
eq "listing sees database, files, env, manifest" "yes yes yes yes" "$BK_HAS_DB $BK_HAS_FILES $BK_HAS_ENV $BK_HAS_MANIFEST"
printf 'not a tar' >"$WORK/junk.tar.gz"
out=$( (backup_listing "$WORK/junk.tar.gz") 2>&1) && status=0 || status=$?
eq "listing refuses a file that isn't an archive" "10" "$status"
other=$(make_backup something-else database.dump)
out=$( (backup_listing "$other") 2>&1) && status=0 || status=$?
eq "listing refuses an archive that isn't a Barynt backup" "10" "$status"

# restore --dry-run used to look for extracted files it never extracted.
reset restoredry
: >"$DIR/.env" && : >"$DIR/docker-compose.yml" && : >"$WORK/calls.log"
out=$( (backup_stubs; DRY_RUN=1 ASSUME_YES=0; cmd_restore "$bk") 2>&1) && status=0 || status=$?
eq "restore --dry-run of a good backup exits 0" "0" "$status"
matches "restore --dry-run shows what's in it" 'database yes, uploaded files yes, \.env yes' "$out"
matches "restore --dry-run plans the database restore" 'pg_restore' "$out"
if grep -Eq 'compose (stop|up|exec|down)' "$WORK/calls.log"; then fail "restore --dry-run must not change anything"; else pass; fi

reset restorepartial
: >"$DIR/.env" && : >"$DIR/docker-compose.yml"
: >"$WORK/calls.log"
bad=$(make_backup barynt-partial files.tar.gz manifest)
printf 'complete=no\n' >"$WORK/mb/barynt-partial/manifest"
tar czf "$bad" -C "$WORK/mb" barynt-partial
status=0
(backup_stubs; cmd_restore "$bad") >/dev/null 2>&1 || status=$?
eq "incomplete manifest blocks restore" 21 "$status"
printf 'complete=yes\n' >"$WORK/mb/barynt-partial/manifest"
printf 'truncated' >"$WORK/mb/barynt-partial/files.tar.gz"
tar czf "$bad" -C "$WORK/mb" barynt-partial
status=0
(backup_stubs; cmd_restore "$bad") >/dev/null 2>&1 || status=$?
eq "truncated storage blocks restore" 10 "$status"
eq "invalid payloads never stop services" "" "$(cat "$WORK/calls.log")"

reset restorebad
: >"$DIR/.env" && : >"$DIR/docker-compose.yml" && : >"$WORK/calls.log"
out=$( (backup_stubs; cmd_restore "$other") 2>&1) && status=0 || status=$?
eq "restore of something else stops" "10" "$status"
if grep -q 'stop app' "$WORK/calls.log"; then fail "a wrong file must not stop Barynt"; else pass; fi

# No file storage volume: the backup is written, but marked incomplete.
reset backupnofiles
printf "BARYNT_VERSION='1.0.0'\nCOMPOSE_PROJECT_NAME='barynt'\n" >"$DIR/.env" && : >"$DIR/docker-compose.yml" && : >"$WORK/calls.log"
out=$( (backup_stubs; compose() { :; }; storage_volume() { :; }; OUTPUT="$WORK/bk-out"; cmd_backup_only) 2>&1) && status=0 || status=$?
eq "backup without the files exits 21" "21" "$status"
matches "backup without the files says so" 'INCOMPLETE backup' "$out"
bk_new=$(find "$WORK/bk-out" -name 'barynt-*.tar.gz' | head -n 1)
matches "the incomplete backup's manifest says so" 'complete=no' "$(tar -xzOf "$bk_new" --wildcards '*/manifest' 2>/dev/null)"

# An upgrade doesn't go on with an incomplete backup.
reset upgradeincomplete
printf "BARYNT_VERSION='1.0.0'\nCOMPOSE_PROJECT_NAME='barynt'\n" >"$DIR/.env" && : >"$DIR/docker-compose.yml" && : >"$WORK/calls.log"
out=$( (backup_stubs; detect_platform() { :; }
  cmd_backup() { BACKUP_COMPLETE=no BACKUP_MISSING=' uploaded files'; }
  fetch_release() { printf 'fetch %s\n' "$1" >>"$WORK/calls.log"; }
  VERSION=1.1.0; cmd_upgrade) 2>&1) && status=0 || status=$?
eq "upgrade with an incomplete backup exits 21" "21" "$status"
if grep -q '^fetch' "$WORK/calls.log"; then fail "upgrade must not fetch after an incomplete backup"; else pass; fi
eq "upgrade with an incomplete backup leaves the version" "1.0.0" "$(env_get BARYNT_VERSION)"

# ─── no terminal: asking just says no ────────────────────────────────────────

# Without a usable /dev/tty (CI, cloud-init) can_ask must answer "no", not
# take the whole script down (dash exits on a failed redirection of `:`).
eq "can_ask survives a missing terminal" "alive" "$(ASSUME_YES=0; can_ask </dev/null >/dev/null 2>&1 || :; echo alive)"

# ─── barynt config: switching the access mode (BARY-272) ─────────────────────

# config_stubs — our own stack publishes 3000/9000 (and Caddy on 83/446);
# something else holds whatever FOREIGN lists.
config_stubs() {
  listening_addresses() { :; }
  detect_docker_or_die() { DOCKER=docker; }
  dk() { case "$1" in ps) printf '0.0.0.0:3000->3000/tcp\n0.0.0.0:9000->9000/tcp, 127.0.0.1:9001->9001/tcp\n127.0.0.1:83->80/tcp, 127.0.0.1:446->443/tcp\n' ;; esac; }
  busy_ports() { printf '3000\n9000\n9001\n83\n446\n%s' "${FOREIGN-}" | grep -E '^[0-9]+$'; }
  compose() { printf 'compose %s\n' "$*" >>"$WORK/calls.log"; }
  wait_healthy() { :; }
  public_ready() { return 0; }
}
# a_local_install — the .env of a local install whose Caddy moved to 83/446.
a_local_install() {
  write_env >/dev/null
  env_set HTTP_PORT 83 && env_set HTTPS_PORT 446
  : >"$DIR/docker-compose.yml" && : >"$WORK/calls.log"
  ACCESS='' DOMAIN='' FILES_DOMAIN='' OPT_HOST=''
  for k in $PORT_KEYS; do unset "PORT_$k"; done
}

reset configrollback
a_local_install
cp "$DIR/.env" "$WORK/original"
status=0
(config_stubs; OPT_HOST=nas.local; wait_healthy() { exit 15; }; cmd_config) >/dev/null 2>&1 || status=$?
eq "failed health check stops config" 15 "$status"
eq "failed switch restores settings" "$(cat "$WORK/original")" "$(cat "$DIR/.env")"
status=0
(config_stubs; OPT_HOST=nas.local; cmd_config X=1) >/dev/null 2>&1 || status=$?
eq "mixed settings rejected" 10 "$status"

reset settingslan
ACCESS=lan OPT_HOST=nas.local && resolve_access
eq "access_settings for the network" "BARYNT_ACCESS=lan
DOMAIN=
FILES_DOMAIN=
AUTH_URL=http://nas.local:3000
COMPOSE_S3_PUBLIC_ENDPOINT=http://nas.local:9000
APP_BIND=0.0.0.0
S3_BIND=0.0.0.0
PROXY_BIND=127.0.0.1:" "$(access_settings)"

reset cfglan
a_local_install
out=$( (config_stubs; OPT_HOST=nas.local; cmd_config) 2>&1) && status=0 || status=$?
eq "config --host exits 0" "0" "$status"
eq "config --host: access lan" "lan" "$(env_get BARYNT_ACCESS)"
eq "config --host: the new address" "http://nas.local:3000" "$(env_get AUTH_URL)"
eq "config --host: files on the network" "http://nas.local:9000" "$(env_get COMPOSE_S3_PUBLIC_ENDPOINT)"
eq "config --host: Barynt on every address" "0.0.0.0" "$(env_get APP_BIND)"
case "$out" in *"so moved"*) fail "config --host: our own ports must not move: $out" ;; *) pass ;; esac
matches "config --host warns about passkeys" "Passkeys belong to an address" "$out"
matches "config --host applies it" 'compose up -d --remove-orphans' "$(cat "$WORK/calls.log")"

reset cfgpublic
a_local_install
out=$( (config_stubs; DOMAIN=issues.example.com; cmd_config) 2>&1) && status=0 || status=$?
eq "config --domain exits 0" "0" "$status"
eq "config --domain: access public" "public" "$(env_get BARYNT_ACCESS)"
eq "config --domain: https address" "https://issues.example.com" "$(env_get AUTH_URL)"
eq "config --domain: files domain" "https://files.issues.example.com" "$(env_get COMPOSE_S3_PUBLIC_ENDPOINT)"
eq "config --domain: Caddy back on 80" "80" "$(env_get HTTP_PORT)"
eq "config --domain: Caddy back on 443" "443" "$(env_get HTTPS_PORT)"
eq "config --domain: Caddy on every address" "" "$(env_get PROXY_BIND)"
eq "config --domain: Barynt itself behind Caddy only" "" "$(env_get APP_BIND)"

# Something else on port 80: nothing is changed.
reset cfgpublicbusy
a_local_install
before=$(cat "$DIR/.env")
out=$( (config_stubs; FOREIGN='80'; DOMAIN=issues.example.com; cmd_config) 2>&1) && status=0 || status=$?
eq "config --domain with port 80 taken stops" "18" "$status"
eq "config --domain with port 80 taken changes nothing" "$before" "$(cat "$DIR/.env")"

reset cfgbacklocal
ACCESS=lan OPT_HOST=nas.local && resolve_access && write_env >/dev/null
: >"$DIR/docker-compose.yml" && : >"$WORK/calls.log"
ACCESS='' OPT_HOST='' && for k in $PORT_KEYS; do unset "PORT_$k"; done
out=$( (config_stubs; ACCESS=local; cmd_config) 2>&1) && status=0 || status=$?
eq "config --access local exits 0" "0" "$status"
eq "config --access local: localhost again" "http://localhost:3000" "$(env_get AUTH_URL)"
eq "config --access local: Barynt on this machine only" "" "$(env_get APP_BIND)"

# ─── login-link (BARY-270) ───────────────────────────────────────────────────

ll_json='{"url":"http://nas:3000/login/link?token=abc_D-1","email":"a@example.com","created":true,"admin":false,"expiresAt":"2026-01-01T00:00:00.000Z"}'
eq "json_field reads a string" "http://nas:3000/login/link?token=abc_D-1" "$(json_field "$ll_json" url)"
eq "json_field reads true" "true" "$(json_field "$ll_json" created)"
eq "json_field reads false" "false" "$(json_field "$ll_json" admin)"
eq "json_field: missing field is empty" "" "$(json_field "$ll_json" nope)"

login_link_stubs() {
  detect_docker_or_die() { DOCKER=docker; }
  health_ok() { return 0; }
  compose() {
    printf 'compose %s\n' "$*" >>"$WORK/calls.log"
    case "$LL_MODE" in
      ok) printf '%s\n' "$ll_json" ;;
      old) printf 'UNSUPPORTED\n'; return 3 ;;
      gone) printf '{"error":"This account is deactivated"}\n'; return 2 ;;
    esac
  }
}

reset loginlink
: >"$DIR/.env" && : >"$DIR/docker-compose.yml" && : >"$WORK/calls.log"
out=$( (login_link_stubs; LL_MODE=ok LINK_MINUTES='' cmd_login_link a@example.com) 2>&1) && status=0 || status=$?
eq "login-link exits 0" "0" "$status"
matches "login-link prints the link" 'login/link\?token=abc_D-1' "$out"
matches "login-link says it's a new account" 'new account' "$out"
matches "login-link passes the address by environment" 'BARYNT_LINK_EMAIL=a@example.com' "$(cat "$WORK/calls.log")"
if grep -q 'a@example.com' "$WORK/calls.log" && ! grep -q 'bun -e' "$WORK/calls.log"; then fail "login-link must run bun in the container"; else pass; fi

out=$( (login_link_stubs; LL_MODE=old LINK_MINUTES='' cmd_login_link a@example.com) 2>&1) && status=0 || status=$?
eq "login-link on an old version exits 19" "19" "$status"
matches "login-link on an old version says to upgrade" 'upgrade' "$out"

out=$( (login_link_stubs; LL_MODE=gone LINK_MINUTES='' cmd_login_link gone@example.com) 2>&1) && status=0 || status=$?
eq "login-link failure exits 19" "19" "$status"
matches "login-link failure shows the reason" 'deactivated' "$out"

out=$( (login_link_stubs; LL_MODE=ok LINK_MINUTES='' cmd_login_link not-an-address) 2>&1) && status=0 || status=$?
eq "login-link rejects a bad address" "10" "$status"
out=$( (login_link_stubs; LL_MODE=ok LINK_MINUTES='ten' cmd_login_link a@example.com) 2>&1) && status=0 || status=$?
eq "login-link rejects bad --minutes" "10" "$status"
for ll_m in 0 1441; do
  out=$( (login_link_stubs; LL_MODE=ok LINK_MINUTES=$ll_m cmd_login_link a@example.com) 2>&1) && status=0 || status=$?
  eq "login-link rejects --minutes $ll_m" "10" "$status"
done

# ─── main: help and errors ───────────────────────────────────────────────────

out=$(main --help)
matches "help lists commands" 'upgrade' "$out"
matches "help lists the channel" 'channel \[stable\|beta\]' "$out"
matches "help lists login-link" 'login-link EMAIL' "$out"
if (main --bogus >/dev/null 2>&1); then fail "unknown option must fail"; else pass; fi
if (main frobnicate >/dev/null 2>&1); then fail "unknown command must fail"; else pass; fi

printf '%s passed, %s failed\n' "$PASSED" "$FAILED"
[ "$FAILED" = 0 ]
