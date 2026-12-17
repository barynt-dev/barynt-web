#!/bin/sh
# Barynt installer and management CLI.
#
# Install (newest release):
#   curl -fsSL https://github.com/barynt-dev/barynt-web/releases/latest/download/install.sh | sh
#
# Without questions, e.g. from cloud-init:
#   curl -fsSL .../install.sh | sh -s -- --domain issues.example.com --yes
#
# Read it first, then run it:
#   curl -fsSLO .../install.sh && less install.sh && sh install.sh
#
# Afterwards the same script is installed as `barynt`:
#   barynt status | upgrade | channel | backup | restore | logs | config | doctor | uninstall
#
# Betas: `barynt channel beta` (or `barynt upgrade --beta`) follows the
# pre-releases too; `barynt channel stable` goes back to releases only.
#
# Run `sh install.sh help` for every command and option.
#
# The whole script is wrapped in functions and only `main` at the very end
# runs anything: if the download breaks off halfway through `curl | sh`, the
# shell gets no call to `main` and does nothing at all.

set -eu

REPO="barynt-dev/barynt-web"
# The app image of a release; a beta (X.Y.Z-beta.N) has its own image, so a
# beta can never end up as a release's `latest` (.github/workflows/beta.yml).
STABLE_IMAGE="ghcr.io/barynt-dev/barynt"
BETA_IMAGE="ghcr.io/barynt-dev/barynt-beta"
# Every file a running installation needs. `barynt` is this script itself.
RELEASE_FILES="docker-compose.yml Caddyfile example.env install.sh"
HEALTH_TIMEOUT=300
# The Compose project of a new installation. docker-compose.yml says
# "orbit" (a checkout's dev stack); the installation's .env overrides it.
PROJECT_NAME=barynt
# What installations from before COMPOSE_PROJECT_NAME was written ran as:
# their volumes are orbit_orbit-db … and must stay theirs.
LEGACY_PROJECT_NAME=orbit
# Where the `barynt` command is linked (BARYNT_BIN_DIR moves it; the tests do).
BIN_DIR=${BARYNT_BIN_DIR:-/usr/local/bin}

# ─── Output ──────────────────────────────────────────────────────────────────

if [ -t 1 ]; then
  C_RESET=$(printf '\033[0m') C_BOLD=$(printf '\033[1m') C_DIM=$(printf '\033[2m')
  C_GREEN=$(printf '\033[32m') C_YELLOW=$(printf '\033[33m') C_RED=$(printf '\033[31m') C_CYAN=$(printf '\033[36m')
else
  C_RESET='' C_BOLD='' C_DIM='' C_GREEN='' C_YELLOW='' C_RED='' C_CYAN=''
fi

say() { printf '%s\n' "$*"; }
info() { printf '%s›%s %s\n' "$C_CYAN" "$C_RESET" "$*"; }
ok() { printf '%s✓%s %s\n' "$C_GREEN" "$C_RESET" "$*"; }
warn() { printf '%s!%s %s\n' "$C_YELLOW" "$C_RESET" "$*" >&2; }
# die MESSAGE [EXIT_CODE]
die() {
  printf '%s✗ %s%s\n' "$C_RED" "$1" "$C_RESET" >&2
  exit "${2:-1}"
}

# ─── Helpers ─────────────────────────────────────────────────────────────────

has() { command -v "$1" >/dev/null 2>&1; }

# Runs a command, or only prints it with --dry-run.
run() {
  if [ "$DRY_RUN" = 1 ]; then
    printf '%s[dry-run]%s %s\n' "$C_DIM" "$C_RESET" "$*"
    return 0
  fi
  "$@"
}

# A terminal to ask on. With `curl | sh` standard input is the script itself,
# so questions go to /dev/tty — and without one (CI, cloud-init) nobody is
# asked anything.
# The probe runs in a subshell: a failed redirection on `:` (a special
# built-in) would end the whole script in dash, not just the test.
can_ask() {
  [ "$ASSUME_YES" = 0 ] && [ -r /dev/tty ] && (: </dev/tty) 2>/dev/null
}

# ask VAR "Question" [default]
ask() {
  ask_default=${3-}
  if ! can_ask; then
    eval "$1=\$ask_default"
    return 0
  fi
  if [ -n "$ask_default" ]; then
    printf '%s%s%s [%s]: ' "$C_BOLD" "$2" "$C_RESET" "$ask_default" >/dev/tty
  else
    printf '%s%s%s: ' "$C_BOLD" "$2" "$C_RESET" >/dev/tty
  fi
  ask_answer=''
  IFS= read -r ask_answer </dev/tty || true
  [ -n "$ask_answer" ] || ask_answer=$ask_default
  eval "$1=\$ask_answer"
}

# confirm "Question" — yes with --yes, no without a terminal.
confirm() {
  [ "$ASSUME_YES" = 1 ] && return 0
  can_ask || return 1
  printf '%s%s%s [y/N]: ' "$C_BOLD" "$1" "$C_RESET" >/dev/tty
  confirm_answer=''
  IFS= read -r confirm_answer </dev/tty || true
  case "$confirm_answer" in y | Y | yes | YES | j | J | ja) return 0 ;; *) return 1 ;; esac
}

# 64 hex characters from a cryptographic source. Hex, not base64: no `/`,
# `+` or `=` that would need quoting in .env or break a connection URL.
random_hex() {
  if has openssl; then
    openssl rand -hex 32
  else
    od -An -N32 -tx1 /dev/urandom | tr -d ' \n'
  fi
}

sha256_of() {
  if has sha256sum; then
    sha256sum "$1" | cut -d' ' -f1
  else
    shasum -a 256 "$1" | cut -d' ' -f1
  fi
}

# Root for one command, when we aren't root ourselves.
as_root() {
  if [ "$(id -u)" = 0 ]; then
    run "$@"
  elif has sudo; then
    run sudo "$@"
  else
    die "This step needs root and sudo isn't available: $*"
  fi
}

# ─── Environment ─────────────────────────────────────────────────────────────

detect_platform() {
  case "$(uname -s)" in
    Linux) OS=linux ;;
    Darwin) OS=macos ;;
    *) die "Unsupported system: $(uname -s). Barynt installs on Linux (and macOS for testing)." 10 ;;
  esac
  case "$(uname -m)" in
    x86_64 | amd64) ARCH=amd64 ;;
    aarch64 | arm64) ARCH=arm64 ;;
    *) die "Unsupported CPU: $(uname -m). The Barynt image exists for amd64 and arm64." 10 ;;
  esac
}

# Docker, with sudo when the current user can't reach the daemon directly
# (not in the docker group). DOCKER is "docker", "sudo docker", or empty.
dk() {
  if [ "$DOCKER" = "sudo docker" ]; then sudo docker "$@"; else docker "$@"; fi
}

# Sets DOCKER to how the Docker daemon is reached — with sudo, if the
# current user isn't in the docker group.
detect_docker() {
  DOCKER=''
  has docker || return 1
  if docker info >/dev/null 2>&1; then
    DOCKER=docker
  elif has sudo && sudo -n docker info >/dev/null 2>&1; then
    DOCKER="sudo docker"
  elif has sudo && [ "$ASSUME_YES" = 0 ] && can_ask && sudo docker info >/dev/null 2>&1; then
    DOCKER="sudo docker"
  else
    return 1
  fi
  dk compose version >/dev/null 2>&1 || die "Docker is installed, but the Compose plugin (docker compose) is missing. Install it: https://docs.docker.com/compose/install/linux/" 11
}

ensure_docker() {
  detect_docker && return 0
  if has docker; then
    die "Docker is installed but not reachable for $(id -un). Start the Docker service, or add yourself to the docker group: sudo usermod -aG docker $(id -un) (then log in again)." 11
  fi
  if [ "$OS" = macos ]; then
    die "Docker isn't installed. Install Docker Desktop (https://www.docker.com/products/docker-desktop/), start it and run this again." 11
  fi
  warn "Docker isn't installed."
  if [ "$INSTALL_DOCKER" = 0 ] && ! { can_ask && confirm "Install Docker now with the official script from get.docker.com?"; }; then
    die "Docker is required. Install it (https://docs.docker.com/engine/install/) or run again with --install-docker." 11
  fi
  info "Installing Docker (get.docker.com) …"
  if [ "$DRY_RUN" = 1 ]; then
    run sh -c "curl -fsSL https://get.docker.com | sh"
    DOCKER=docker
    return 0
  fi
  curl -fsSL https://get.docker.com -o "$TMP/get-docker.sh"
  as_root sh "$TMP/get-docker.sh"
  detect_docker || DOCKER="sudo docker"
  ok "Docker installed"
}

# ─── Install directory ───────────────────────────────────────────────────────

default_dir() {
  [ -n "$OS" ] || detect_platform
  if [ "$OS" = macos ]; then
    printf '%s/barynt' "$HOME"
  else
    printf '/opt/barynt'
  fi
}

# Where the installation lives: --dir, BARYNT_DIR, the directory this
# script sits in (the `barynt` CLI inside an installation), or the default.
resolve_dir() {
  [ -n "$DIR" ] && return 0
  self=$0
  if [ -L "$self" ]; then
    self=$(readlink -f "$self" 2>/dev/null || readlink "$self")
  fi
  self_dir=$(cd "$(dirname "$self")" 2>/dev/null && pwd) || self_dir=''
  if [ -n "$self_dir" ] && [ -f "$self_dir/docker-compose.yml" ] && [ -f "$self_dir/.env" ]; then
    DIR=$self_dir
  else
    DIR=$(default_dir)
  fi
}

require_installation() {
  if [ ! -f "$DIR/.env" ] || [ ! -f "$DIR/docker-compose.yml" ]; then
    die "No Barynt installation in $DIR. Install it with: sh install.sh install (or pass --dir)." 12
  fi
}

compose() {
  (cd "$DIR" && dk compose --profile app "$@")
}

# env_get KEY — a value from the installation's .env (empty if unset).
env_get() {
  sed -n "s/^$1=//p" "$DIR/.env" | tail -n 1 | sed 's/^"\(.*\)"$/\1/'
}

# env_set KEY VALUE — replaces the line, or appends it.
env_set() {
  if [ "$DRY_RUN" = 1 ]; then
    printf '%s[dry-run]%s set %s in .env\n' "$C_DIM" "$C_RESET" "$1"
    return 0
  fi
  env_tmp="$DIR/.env.tmp.$$"
  if grep -q "^$1=" "$DIR/.env"; then
    awk -v k="$1" -v v="$2" 'index($0, k "=") == 1 { print k "=\"" v "\""; next } { print }' "$DIR/.env" >"$env_tmp"
  else
    cp "$DIR/.env" "$env_tmp"
    printf '%s="%s"\n' "$1" "$2" >>"$env_tmp"
  fi
  chmod 600 "$env_tmp"
  mv "$env_tmp" "$DIR/.env"
}

# An installation whose .env has no COMPOSE_PROJECT_NAME was created before
# the installer wrote one, and ran under docker-compose.yml's `name: orbit`
# — or under a COMPOSE_PROJECT_NAME exported in the shell. Writing that name
# down keeps the containers on the volumes that hold the data; switching to
# "barynt" would start them on new, empty ones.
ensure_project_name() {
  [ -z "$(env_get COMPOSE_PROJECT_NAME)" ] || return 0
  env_set COMPOSE_PROJECT_NAME "${COMPOSE_PROJECT_NAME:-$LEGACY_PROJECT_NAME}"
}

# ─── Releases ────────────────────────────────────────────────────────────────

# X.Y.Z, or a pre-release X.Y.Z-beta.N (semver's pre-release part).
valid_version() {
  printf '%s' "$1" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z-]+(\.[0-9A-Za-z-]+)*)?$'
}

is_prerelease() {
  case "$1" in *-*) return 0 ;; *) return 1 ;; esac
}

# version_cmp A B — prints -1, 0 or 1, by semver precedence: the numbers
# first, then a pre-release sorts below its release (1.1.0-beta.2 < 1.1.0),
# and pre-release parts compare numerically where both are numbers
# (beta.10 > beta.9).
version_cmp() {
  awk -v a="$1" -v b="$2" '
    function cmp_id(x, y,    xn, yn) {
      xn = x ~ /^[0-9]+$/; yn = y ~ /^[0-9]+$/
      if (xn && yn) return (x + 0 < y + 0) ? -1 : (x + 0 > y + 0)
      if (xn) return -1
      if (yn) return 1
      return (x < y) ? -1 : (x > y)
    }
    BEGIN {
      ia = index(a, "-"); ca = ia ? substr(a, 1, ia - 1) : a; pa = ia ? substr(a, ia + 1) : ""
      ib = index(b, "-"); cb = ib ? substr(b, 1, ib - 1) : b; pb = ib ? substr(b, ib + 1) : ""
      split(ca, x, "."); split(cb, y, ".")
      for (i = 1; i <= 3; i++) if (x[i] + 0 != y[i] + 0) { print (x[i] + 0 < y[i] + 0) ? -1 : 1; exit }
      if (pa == "" && pb == "") { print 0; exit }
      if (pa == "") { print 1; exit }
      if (pb == "") { print -1; exit }
      na = split(pa, p, "."); nb = split(pb, q, ".")
      for (i = 1; i <= na && i <= nb; i++) { c = cmp_id(p[i], q[i]); if (c) { print c; exit } }
      print (na < nb) ? -1 : (na > nb)
    }'
}

# The highest valid version among the lines on stdin (empty if none).
newest_of() {
  newest=''
  while IFS= read -r candidate; do
    valid_version "$candidate" || continue
    if [ -z "$newest" ] || [ "$(version_cmp "$candidate" "$newest")" = 1 ]; then
      newest=$candidate
    fi
  done
  printf '%s' "$newest"
}

# The update channel: --channel/--beta, then BARYNT_CHANNEL in the
# installation's .env, then stable.
resolve_channel() {
  if [ -z "$CHANNEL" ] && [ -f "$DIR/.env" ]; then
    CHANNEL=$(env_get BARYNT_CHANNEL)
  fi
  CHANNEL=${CHANNEL:-stable}
  case "$CHANNEL" in
    stable | beta) ;;
    *) die "Unknown channel: $CHANNEL (stable or beta)." 10 ;;
  esac
}

# latest_version [CHANNEL] — the newest release. stable: where
# github.com/…/releases/latest redirects to (pre-releases are never
# "latest"), no API call, so no API rate limit. beta: the newest of the
# recent releases *including* pre-releases — a newer release wins over an
# older beta, so a beta tester lands on the release once it's out.
latest_version() {
  if [ "${1:-stable}" = beta ]; then
    releases=$(curl -fsSL -H 'Accept: application/vnd.github+json' "https://api.github.com/repos/$REPO/releases?per_page=30") ||
      die "Couldn't ask GitHub for the newest beta (offline or rate-limited). Try again later, or pass --version." 13
    latest=$(printf '%s' "$releases" | tr ',' '\n' | sed -n 's/^[[:space:]{]*"tag_name":[[:space:]]*"v\{0,1\}\([^"]*\)".*/\1/p' | newest_of)
    [ -n "$latest" ] || die "No release found on https://github.com/$REPO/releases. Pass --version." 13
    printf '%s' "$latest"
    return 0
  fi
  latest_url=$(curl -fsSLI -o /dev/null -w '%{url_effective}' "https://github.com/$REPO/releases/latest") ||
    die "Couldn't reach GitHub to find the newest release. Check the connection, or pass --version." 13
  latest=${latest_url##*/v}
  valid_version "$latest" || die "Couldn't read the newest release from $latest_url. Pass --version." 13
  printf '%s' "$latest"
}

# image_for VERSION CURRENT_IMAGE — the BARYNT_IMAGE a version runs on: a
# beta's own image for a pre-release, the default (empty) for a release. An
# image that isn't one of the two official ones (a local test build) is kept.
image_for() {
  case "$2" in
    "" | "$STABLE_IMAGE" | "$BETA_IMAGE") ;;
    *) printf '%s' "$2"; return 0 ;;
  esac
  if is_prerelease "$1"; then printf '%s' "$BETA_IMAGE"; fi
}

# fetch_release VERSION TARGET_DIR — the release's files, checked against
# its SHA256SUMS. BARYNT_SOURCE (a local directory) replaces the download,
# for testing a checkout.
fetch_release() {
  fr_version=$1 fr_target=$2
  run mkdir -p "$fr_target"
  if [ -n "$SOURCE" ]; then
    for f in $RELEASE_FILES; do
      run cp "$SOURCE/$f" "$fr_target/$f"
    done
    ok "Files copied from $SOURCE"
    return 0
  fi
  base="https://github.com/$REPO/releases/download/v$fr_version"
  if [ "$DRY_RUN" = 1 ]; then
    run curl -fsSL "$base/SHA256SUMS" "($RELEASE_FILES, each checked against it)"
    return 0
  fi
  curl -fsSL "$base/SHA256SUMS" -o "$TMP/SHA256SUMS" ||
    die "Release v$fr_version not found (or it has no installer files). See https://github.com/$REPO/releases" 13
  for f in $RELEASE_FILES; do
    curl -fsSL "$base/$f" -o "$TMP/$f" || die "Download failed: $base/$f" 13
    expected=$(awk -v f="$f" '$2 == f || $2 == "*" f { print $1 }' "$TMP/SHA256SUMS")
    [ -n "$expected" ] || die "$f is missing from the release's SHA256SUMS." 14
    [ "$(sha256_of "$TMP/$f")" = "$expected" ] || die "Checksum mismatch for $f — the download is damaged or was tampered with." 14
  done
  for f in $RELEASE_FILES; do
    mv "$TMP/$f" "$fr_target/$f"
  done
  ok "Files of v$fr_version downloaded and verified (SHA-256)"
}

# The installed copy of this script becomes the `barynt` command.
install_cli() {
  run mv "$DIR/install.sh" "$DIR/barynt"
  run chmod 755 "$DIR/barynt"
  if [ -w "$BIN_DIR" ] || [ "$(id -u)" = 0 ]; then
    run ln -sf "$DIR/barynt" "$BIN_DIR/barynt" && CLI=barynt
  elif has sudo && can_ask && as_root ln -sf "$DIR/barynt" "$BIN_DIR/barynt"; then
    CLI=barynt
  elif has sudo && sudo -n true 2>/dev/null && run sudo -n ln -sf "$DIR/barynt" "$BIN_DIR/barynt"; then
    # No terminal to ask for a password on (cloud-init, CI): only with
    # passwordless sudo, never a prompt that would hang.
    CLI=barynt
  else
    CLI="$DIR/barynt"
    warn "Couldn't link $BIN_DIR/barynt — use $CLI instead."
  fi
}

# ─── Health ──────────────────────────────────────────────────────────────────

app_url() {
  app_port=$(env_get APP_PORT)
  printf 'http://127.0.0.1:%s' "${app_port:-3000}"
}

health_ok() {
  curl -fsS --max-time 5 "$(app_url)/api/health" >/dev/null 2>&1
}

wait_healthy() {
  [ "$DRY_RUN" = 1 ] && return 0
  info "Waiting for Barynt to answer (first start migrates the database) …"
  waited=0
  while ! health_ok; do
    if [ "$waited" -ge "$HEALTH_TIMEOUT" ]; then
      warn "Barynt didn't become healthy within $HEALTH_TIMEOUT s. Last log lines:"
      compose logs --tail 40 app >&2 || true
      die "Start failed. Check the logs above, then: $CLI doctor" 15
    fi
    sleep 5
    waited=$((waited + 5))
  done
  ok "Barynt is up ($(curl -fsS "$(app_url)/api/health" | sed -n 's/.*"version":"\([^"]*\)".*/v\1/p'))"
}

public_url() {
  env_get AUTH_URL
}

# ─── Wizard: input ───────────────────────────────────────────────────────────

# confirm_yes "Question" — like confirm, but Enter means yes, and without a
# terminal (or with --yes) the answer is yes: for "go on?" questions where
# going on is what a non-interactive run has always done.
confirm_yes() {
  [ "$ASSUME_YES" = 1 ] && return 0
  can_ask || return 0
  printf '%s%s%s [Y/n]: ' "$C_BOLD" "$1" "$C_RESET" >/dev/tty
  confirm_answer=''
  IFS= read -r confirm_answer </dev/tty || true
  case "$confirm_answer" in n | N | no | NO | nein) return 1 ;; *) return 0 ;; esac
}

# ask_secret VAR "Question" — like ask, without echoing what's typed. Empty
# keeps the variable's current value.
ask_secret() {
  can_ask || return 0
  printf '%s%s%s: ' "$C_BOLD" "$2" "$C_RESET" >/dev/tty
  secret_answer=''
  stty -echo </dev/tty 2>/dev/null || true
  trap 'stty echo </dev/tty 2>/dev/null; exit 130' INT TERM
  IFS= read -r secret_answer </dev/tty || true
  stty echo </dev/tty 2>/dev/null || true
  trap 'exit 130' INT TERM
  printf '\n' >/dev/tty
  [ -z "$secret_answer" ] || eval "$1=\$secret_answer"
}

# ask_valid VAR "Question" DEFAULT CHECK "Problem" — asks until CHECK
# accepts the answer. Without a terminal the default (or the value given by
# flag) has to pass on its own, or the install stops before changing anything.
ask_valid() {
  av_var=$1 av_question=$2 av_default=$3 av_check=$4 av_problem=$5 av_value=''
  while :; do
    ask "$av_var" "$av_question" "$av_default"
    eval "av_value=\$$av_var"
    if "$av_check" "$av_value"; then return 0; fi
    can_ask || die "$av_problem: ${av_value:-(empty)}" 10
    warn "$av_problem: ${av_value:-(empty)}"
  done
}

# choose VAR "Question" DEFAULT "value|Label" … — a numbered menu. Takes the
# number or the value itself; Enter takes DEFAULT.
choose() {
  ch_var=$1 ch_question=$2 ch_default=$3
  shift 3
  if ! can_ask; then
    eval "$ch_var=\$ch_default"
    return 0
  fi
  while :; do
    say "$C_BOLD$ch_question$C_RESET"
    ch_i=0 ch_default_n=1
    for ch_option in "$@"; do
      ch_i=$((ch_i + 1))
      [ "${ch_option%%|*}" != "$ch_default" ] || ch_default_n=$ch_i
      say "  $ch_i) ${ch_option#*|}"
    done
    ch_answer=''
    ask ch_answer "Choice" "$ch_default_n"
    ch_i=0
    for ch_option in "$@"; do
      ch_i=$((ch_i + 1))
      if [ "$ch_answer" = "$ch_i" ] || [ "$ch_answer" = "${ch_option%%|*}" ]; then
        eval "$ch_var=\${ch_option%%|*}"
        return 0
      fi
    done
    warn "Pick one of 1–$#."
  done
}

# ─── Wizard: checks ──────────────────────────────────────────────────────────

valid_port() {
  case "$1" in '' | *[!0-9]*) return 1 ;; esac
  [ "${#1}" -le 5 ] && [ "$1" -ge 1 ] && [ "$1" -le 65535 ]
}

valid_ipv4() {
  printf '%s' "$1" | grep -Eq '^([0-9]{1,3}\.){3}[0-9]{1,3}$' || return 1
  for octet in $(printf '%s' "$1" | tr '.' ' '); do
    [ "$octet" -le 255 ] || return 1
  done
}

# A host name: letters, digits and hyphens per label, dot-separated.
valid_hostname() {
  [ "${#1}" -le 253 ] &&
    printf '%s' "$1" | grep -Eq '^[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*$'
}

# Digits and dots only: meant as an address, whether it's a valid one or not.
looks_like_ipv4() {
  printf '%s' "$1" | grep -Eq '^[0-9.]+$'
}

# A public domain for Let's Encrypt: a host name with a dot, not an address.
valid_domain() {
  valid_hostname "$1" && ! looks_like_ipv4 "$1" && case "$1" in *.*) return 0 ;; *) return 1 ;; esac
}

# What other devices type in a LAN: a host name or an IPv4 address.
valid_lan_host() {
  [ "$1" != localhost ] || return 1
  if looks_like_ipv4 "$1"; then valid_ipv4 "$1"; else valid_hostname "$1"; fi
}

valid_email() {
  printf '%s' "$1" | grep -Eq '^[^[:space:]@<>]+@[^[:space:]@<>]+$'
}

valid_access() {
  case "$1" in public | lan | local) return 0 ;; *) return 1 ;; esac
}

# Every host port the stack publishes, with its .env name and default.
PORT_KEYS="HTTP_PORT HTTPS_PORT APP_PORT S3_PORT S3_CONSOLE_PORT DB_PORT REDIS_PORT"

port_default() {
  case "$1" in
    HTTP_PORT) printf 80 ;;
    HTTPS_PORT) printf 443 ;;
    APP_PORT) printf 3000 ;;
    S3_PORT) printf 9000 ;;
    S3_CONSOLE_PORT) printf 9001 ;;
    DB_PORT) printf 5432 ;;
    REDIS_PORT) printf 6379 ;;
  esac
}

port_label() {
  case "$1" in
    HTTP_PORT) printf 'HTTP (Caddy)' ;;
    HTTPS_PORT) printf 'HTTPS (Caddy)' ;;
    APP_PORT) printf 'Barynt' ;;
    S3_PORT) printf 'file storage' ;;
    S3_CONSOLE_PORT) printf 'file storage console' ;;
    DB_PORT) printf 'database' ;;
    REDIS_PORT) printf 'Redis' ;;
  esac
}

# The port chosen for KEY (PORT_<KEY>, set by flags and the wizard).
port_get() {
  eval "pg_value=\${PORT_$1-}"
  printf '%s' "${pg_value:-$(port_default "$1")}"
}

port_set() {
  eval "PORT_$1=\$2"
}

# TCP ports something on this machine listens on, one per line. Docker's
# published ports too: without its userland proxy they never show up as a
# listening socket. Empty when no tool can tell — then nothing counts as busy.
busy_ports() {
  {
    if has ss; then
      ss -Htln 2>/dev/null | awk '{ print $4 }'
    elif has netstat; then
      netstat -an 2>/dev/null | awk '/LISTEN/ && /tcp/ { print $4 }'
    elif has lsof; then
      lsof -nP -iTCP -sTCP:LISTEN 2>/dev/null | awk 'NR > 1 { print $9 }'
    fi | sed 's/.*[:.]//'
    if [ -n "$DOCKER" ]; then
      dk ps --format '{{.Ports}}' 2>/dev/null | tr ',' '\n' | sed -n 's/.*:\([0-9][0-9]*\)->.*/\1/p'
    fi
  } | grep -E '^[0-9]+$' | sort -un
}

port_busy() {
  printf '%s\n' "$BUSY_PORTS" | grep -qx "$1"
}

# port_claimed PORT KEY — another of our own ports already has it.
port_claimed() {
  for pc_key in $PORT_KEYS; do
    [ "$pc_key" != "$2" ] && [ "$(port_get "$pc_key")" = "$1" ] && return 0
  done
  return 1
}

# The port being checked by free_port (ask_valid passes one argument only).
PORT_KEY=''

free_port() {
  valid_port "$1" && ! port_busy "$1" && ! port_claimed "$1" "$PORT_KEY"
}

next_free_port() {
  nf_port=$(($1 + 1))
  while [ "$nf_port" -le 65535 ]; do
    if ! port_busy "$nf_port" && ! port_claimed "$nf_port" "$2"; then
      printf '%s' "$nf_port"
      return 0
    fi
    nf_port=$((nf_port + 1))
  done
}

# check_ports — every published port must be free before anything starts.
# In the wizard a busy one gets a new number (80/443 can't move for public
# HTTPS: stop what uses it, or abort); without a terminal the install stops
# and says which option moves it.
check_ports() {
  BUSY_PORTS=$(busy_ports)
  cp_problems=''
  for PORT_KEY in $PORT_KEYS; do
    cp_port=$(port_get "$PORT_KEY")
    free_port "$cp_port" && continue
    cp_label=$(port_label "$PORT_KEY")
    if ! valid_port "$cp_port"; then
      die "Not a port for $cp_label: $cp_port" 10
    fi
    if ! can_ask; then
      cp_problems="$cp_problems
  $cp_port ($cp_label) — $(port_option "$PORT_KEY")"
      continue
    fi
    if [ "$ACCESS" = public ] && { [ "$PORT_KEY" = HTTP_PORT ] || [ "$PORT_KEY" = HTTPS_PORT ]; }; then
      while port_busy "$cp_port"; do
        warn "Port $cp_port ($cp_label) is in use. HTTPS with a public domain needs ports 80 and 443."
        say "  See what uses it: ${C_BOLD}sudo ss -ltnp 'sport = :$cp_port'${C_RESET} — stop it, then check again."
        confirm_yes "Check again?" || die "Cancelled — nothing was changed." 1
        BUSY_PORTS=$(busy_ports)
      done
      continue
    fi
    if port_claimed "$cp_port" "$PORT_KEY"; then
      warn "Port $cp_port is already taken by another Barynt service."
    else
      warn "Port $cp_port ($cp_label) is already in use on this machine."
    fi
    cp_new=''
    ask_valid cp_new "Another port for $cp_label" "$(next_free_port "$cp_port" "$PORT_KEY")" free_port "Not a free port"
    port_set "$PORT_KEY" "$cp_new"
  done
  [ -z "$cp_problems" ] || die "Ports already in use:$cp_problems
Free them, or run the installer in a terminal to pick others." 18
}

# How to move a port without the wizard.
port_option() {
  case "$1" in
    APP_PORT) printf -- '--port N' ;;
    S3_PORT) printf -- '--s3-port N' ;;
    *) printf -- '--env %s=N' "$1" ;;
  esac
}

# resolve_host NAME — its first address, by whatever resolver is there.
resolve_host() {
  (getent hosts "$1" 2>/dev/null || host "$1" 2>/dev/null || nslookup "$1" 2>/dev/null) |
    awk '/^[0-9a-f:.]+ / { print $1; exit } /has address/ { print $4; exit } /^Address: / { a = $2 } END { if (a) print a }'
}

# This machine's own IPv4 addresses, one per line.
local_addresses() {
  {
    hostname -I 2>/dev/null | tr ' ' '\n'
    ip -4 -o addr show 2>/dev/null | awk '{ sub(/\/.*/, "", $4); print $4 }'
    ifconfig 2>/dev/null | awk '/inet / { sub(/addr:/, "", $2); print $2 }'
  } | grep -E '^[0-9.]+$' | grep -v '^127\.' | sort -u
}

# The address other devices most likely reach this machine on: the source
# address of the default route (no packet is sent), else the first one.
lan_address() {
  la_ip=$(ip -4 route get 1.1.1.1 2>/dev/null | awk '{ for (i = 1; i < NF; i++) if ($i == "src") { print $(i + 1); exit } }')
  [ -n "$la_ip" ] || la_ip=$(ipconfig getifaddr en0 2>/dev/null || true)
  [ -n "$la_ip" ] || la_ip=$(local_addresses | head -n 1)
  printf '%s' "$la_ip"
}

# check_dns NAME — does NAME point at this server? Behind NAT the public
# address isn't one of ours, so a mismatch is a hint, not an error.
check_dns() {
  cd_addr=$(resolve_host "$1")
  if [ -z "$cd_addr" ]; then
    warn "DNS: $1 doesn't resolve yet. Create an A/AAAA record pointing at this server — HTTPS starts working once it does."
    return 1
  fi
  if local_addresses | grep -qx "$cd_addr"; then
    ok "DNS: $1 → $cd_addr (this server)"
  else
    warn "DNS: $1 → $cd_addr, which isn't an address of this machine ($(local_addresses | tr '\n' ' ' | sed 's/ $//')). Fine behind NAT/port forwarding; otherwise fix the record."
  fi
}

# check_memory / check_disk — print the result, return 1 below the minimum.
check_memory() {
  [ "$OS" = linux ] && [ -r /proc/meminfo ] || return 0
  mem_mb=$(awk '/MemTotal/ { print int($2 / 1024) }' /proc/meminfo)
  if [ "$mem_mb" -ge 2000 ]; then ok "Memory: $mem_mb MB"; else
    warn "Memory: $mem_mb MB — 2 GB or more is recommended"
    return 1
  fi
}

check_disk() {
  cd_dir=$1
  while [ ! -d "$cd_dir" ]; do cd_dir=$(dirname "$cd_dir"); done
  free_mb=$(df -Pk "$cd_dir" 2>/dev/null | awk 'NR == 2 { print int($4 / 1024) }')
  if [ -n "$free_mb" ] && [ "$free_mb" -ge 5000 ]; then ok "Disk: $free_mb MB free"; else
    warn "Disk: ${free_mb:-?} MB free — 5 GB or more is recommended"
    return 1
  fi
}

# ─── Wizard: access, email, summary ──────────────────────────────────────────

# resolve_access — the access mode from flags when the wizard didn't ask:
# a domain means public, a host means LAN, neither means this machine only.
resolve_access() {
  DOMAIN=$(printf '%s' "$DOMAIN" | sed 's#^https\{0,1\}://##; s#/.*$##')
  OPT_HOST=$(printf '%s' "$OPT_HOST" | sed 's#^https\{0,1\}://##; s#[:/].*$##')
  if [ -z "$ACCESS" ]; then
    if [ -n "$DOMAIN" ]; then ACCESS=public
    elif [ -n "$OPT_HOST" ]; then ACCESS=lan
    else ACCESS=local; fi
  fi
  valid_access "$ACCESS" || die "Unknown access mode: $ACCESS (public, lan or local)." 10
  # Taken over once: a port the wizard moves later must stay moved.
  [ -z "$OPT_PORT" ] || port_set APP_PORT "$OPT_PORT"
  [ -z "$OPT_S3_PORT" ] || port_set S3_PORT "$OPT_S3_PORT"
  OPT_PORT='' OPT_S3_PORT=''
  return 0
}

configure_access() {
  resolve_access_flags_given=0
  [ -z "$ACCESS$DOMAIN$OPT_HOST" ] || resolve_access_flags_given=1
  if [ "$resolve_access_flags_given" = 0 ] && can_ask; then
    say ""
    choose ACCESS "Where will Barynt be opened from?" local \
      "public|From the internet — a domain with HTTPS (Let's Encrypt)" \
      "lan|In my network — by host name or IP, e.g. a home server or NAS" \
      "local|Only on this machine — http://localhost"
  fi
  resolve_access
  case "$ACCESS" in
    public)
      ask_valid DOMAIN "Domain, e.g. issues.example.com" "$DOMAIN" valid_domain "Not a domain"
      ask_valid FILES_DOMAIN "Domain for uploaded files" "${FILES_DOMAIN:-files.$DOMAIN}" valid_domain "Not a domain"
      if can_ask; then
        check_dns "$DOMAIN" || true
        check_dns "$FILES_DOMAIN" || true
        say "  ${C_DIM}Ports 80 and 443 must be reachable from the internet for the certificate.${C_RESET}"
      fi
      ;;
    lan)
      lan_default=$OPT_HOST
      if [ -z "$lan_default" ]; then
        lan_default=$(hostname 2>/dev/null | sed 's/\..*//')
        valid_lan_host "$lan_default" || lan_default=$(lan_address)
        can_ask && say "  ${C_DIM}Other devices must reach this machine under it — this one's address: $(lan_address)${C_RESET}"
      fi
      ask_valid OPT_HOST "Host name or IP address" "$lan_default" valid_lan_host "Not a host name or IPv4 address"
      app_port=''
      ask_valid app_port "Port for Barynt" "$(port_get APP_PORT)" valid_port "Not a port (1–65535)"
      port_set APP_PORT "$app_port"
      ;;
  esac
  check_ports
}

# The email settings, in lower-case so they never mix with an SMTP_* in the
# environment (a local Mailpit for `bun run dev`, say). Set by flags, by the
# wizard, or by `barynt config` from the installation's .env.

# ask_smtp — asks for every SMTP setting, the current values as defaults.
ask_smtp() {
  ask_valid smtp_host "SMTP host" "$smtp_host" valid_hostname "Not a host name"
  ask_valid smtp_port "SMTP port (587 STARTTLS, 465 TLS)" "${smtp_port:-587}" valid_port "Not a port (1–65535)"
  ask smtp_user "SMTP user (empty: none)" "$smtp_user"
  if [ -n "$smtp_user" ]; then
    ask_secret smtp_pass "SMTP password$([ -z "$smtp_pass" ] || printf ' (Enter keeps the current one)')"
  fi
  as_from=$smtp_from
  [ -n "$as_from" ] || ! valid_email "$smtp_user" || as_from="Barynt <$smtp_user>"
  ask smtp_from "Sender, e.g. Barynt <barynt@example.com>" "$as_from"
}

# apply_smtp — writes the settings to the installation's .env.
apply_smtp() {
  env_set SMTP_HOST "$smtp_host"
  env_set SMTP_PORT "${smtp_port:-587}"
  if [ "${smtp_port:-587}" = 465 ]; then env_set SMTP_SECURE true; else env_set SMTP_SECURE false; fi
  env_set SMTP_USER "$smtp_user"
  [ -z "$smtp_pass" ] || env_set SMTP_PASS "$smtp_pass"
  env_set SMTP_FROM "$smtp_from"
}

# The bare address in "Name <a@b>" (or the whole value when it's bare).
mail_address() {
  case "$1" in
    *'<'*'>'*) printf '%s' "$1" | sed 's/.*<\([^>]*\)>.*/\1/' ;;
    *) printf '%s' "$1" ;;
  esac
}

# send_test_mail ADDRESS — through the SMTP settings, with curl (already a
# requirement), so a typo shows up now and not with the first invitation.
# The password goes in a curl config file, not on the command line.
send_test_mail() {
  stm_from=$(mail_address "${smtp_from:-$smtp_user}")
  valid_email "$stm_from" || {
    warn "The sender has no email address in it: ${smtp_from:-(empty)}"
    return 1
  }
  if [ "${smtp_port:-587}" = 465 ]; then stm_url="smtps://$smtp_host:465"; else stm_url="smtp://$smtp_host:${smtp_port:-587}"; fi
  if [ "$DRY_RUN" = 1 ]; then
    run curl --url "$stm_url" --mail-from "$stm_from" --mail-rcpt "$1"
    return 0
  fi
  stm_conf="$TMP/smtp-curl.conf" stm_mail="$TMP/test-mail.txt"
  (
    umask 077
    : >"$stm_conf"
    if [ -n "$smtp_user" ]; then
      printf 'user = "%s:%s"\n' "$(printf '%s' "$smtp_user" | sed 's/[\\"]/\\&/g')" "$(printf '%s' "$smtp_pass" | sed 's/[\\"]/\\&/g')" >"$stm_conf"
    fi
  )
  cat >"$stm_mail" <<MAIL
From: ${smtp_from:-$stm_from}
To: $1
Subject: Barynt test mail
Date: $(LC_ALL=C date -R 2>/dev/null || LC_ALL=C date)
Content-Type: text/plain; charset=utf-8

This is a test from the Barynt installer: email works.
MAIL
  stm_tls='--ssl'
  [ "${smtp_port:-587}" != 465 ] || stm_tls='--ssl-reqd'
  if stm_error=$(curl -sS --max-time 30 "$stm_tls" -K "$stm_conf" --url "$stm_url" \
    --mail-from "$stm_from" --mail-rcpt "$1" -T "$stm_mail" 2>&1); then
    ok "Test mail sent to $1"
  else
    warn "Test mail failed: $stm_error"
    return 1
  fi
}

# configure_smtp [asked] — optional in the wizard; with --smtp-host it's set
# by flags. "asked": the caller already asked whether to set it up.
configure_smtp() {
  if [ -z "$smtp_host" ] && [ "${1-}" != asked ]; then
    can_ask || return 0
    say ""
    confirm "Set up email (SMTP) for invitations, sign-in links and notifications?" || return 0
  fi
  while :; do
    ask_smtp
    if [ -n "$SMTP_TEST_TO" ]; then
      send_test_mail "$SMTP_TEST_TO" || true
      return 0
    fi
    can_ask || return 0
    stm_to=''
    ask stm_to "Send a test mail to (empty: skip)" ""
    [ -n "$stm_to" ] || return 0
    send_test_mail "$stm_to" && return 0
    confirm "Change the email settings?" || return 0
  done
}

# The URL Barynt will answer on, from the choices so far.
planned_url() {
  case "$ACCESS" in
    public) printf 'https://%s' "$DOMAIN" ;;
    lan) printf 'http://%s:%s' "$OPT_HOST" "$(port_get APP_PORT)" ;;
    *) printf 'http://localhost:%s' "$(port_get APP_PORT)" ;;
  esac
}

planned_files_url() {
  case "$ACCESS" in
    public) printf 'https://%s' "$FILES_DOMAIN" ;;
    lan) printf 'http://%s:%s' "$OPT_HOST" "$(port_get S3_PORT)" ;;
    *) printf 'http://localhost:%s' "$(port_get S3_PORT)" ;;
  esac
}

# What the install will need root for, comma-separated (empty: nothing).
sudo_steps() {
  [ "$(id -u)" != 0 ] || return 0
  ss_steps=''
  if [ ! -d "$DIR" ]; then
    ss_parent=$DIR
    while [ ! -d "$ss_parent" ]; do ss_parent=$(dirname "$ss_parent"); done
    [ -w "$ss_parent" ] || ss_steps="$ss_steps, create $DIR"
  fi
  [ "$INSTALL_DOCKER" != 1 ] || ss_steps="$ss_steps, install Docker"
  [ "$DOCKER" != "sudo docker" ] || ss_steps="$ss_steps, run docker"
  [ -w "$BIN_DIR" ] || ss_steps="$ss_steps, link $BIN_DIR/barynt"
  printf '%s' "${ss_steps#, }"
}

print_summary() {
  if [ "$ACCESS" = lan ]; then ps_bind='all interfaces'; else ps_bind='this machine only'; fi
  say ""
  say "${C_BOLD}Summary${C_RESET}"
  say "  Version     $VERSION ($CHANNEL channel)"
  say "  Directory   $DIR"
  say "  Address     $(planned_url)"
  say "  Files       $(planned_files_url)"
  say "  Ports       $(port_get APP_PORT) Barynt, $(port_get S3_PORT)/$(port_get S3_CONSOLE_PORT) file storage ($ps_bind) · $(port_get HTTP_PORT)/$(port_get HTTPS_PORT) Caddy"
  say "              $(port_get DB_PORT) database, $(port_get REDIS_PORT) Redis (this machine only)"
  if [ -n "$smtp_host" ]; then say "  Email       $smtp_host:${smtp_port:-587}, from ${smtp_from:-$smtp_user}"; else say "  Email       off (later: barynt config)"; fi
  ps_sudo=$(sudo_steps)
  [ -z "$ps_sudo" ] || say "  With sudo   $ps_sudo"
  say ""
}

# ─── Commands ────────────────────────────────────────────────────────────────

cmd_install() {
  detect_platform
  [ "$OS" = macos ] && warn "macOS is supported for trying Barynt out, not for production."
  has curl || die "curl is required." 10
  if can_ask; then
    say ""
    say "${C_BOLD}Barynt installer${C_RESET} ${C_DIM}· a few questions, then a summary — nothing changes before you confirm it (Ctrl+C quits).${C_RESET}"
  fi

  # 1. Checks. Docker is only looked for here; installing it waits for the
  #    summary, like every other change.
  say ""
  plan_docker
  if [ -z "$DIR" ] && can_ask; then
    ask_valid DIR "Installation directory" "$(default_dir)" valid_dir "Not an absolute path"
    DIR=$(printf '%s' "$DIR" | sed 's#/*$##')
  fi
  resolve_dir

  if [ -f "$DIR/.env" ]; then
    installed=$(env_get BARYNT_VERSION)
    if [ -n "$VERSION" ] && [ -n "$installed" ] && [ "$VERSION" != "$installed" ]; then
      die "Barynt $installed is already installed in $DIR. Change versions with: barynt upgrade --version $VERSION" 10
    fi
    info "Barynt is already installed in $DIR — keeping its configuration and starting it."
    VERSION=${installed:-$VERSION}
    ensure_docker
    ensure_project_name
    resolve_channel
    [ -n "$SOURCE" ] || valid_version "$VERSION" || die "Not a version: $VERSION (expected e.g. 1.0.0 or 1.1.0-beta.1)." 10
    IMAGE=$(image_for "$VERSION" "$IMAGE")
    install_files
    return 0
  fi

  check_memory || true
  check_disk "$DIR" || true

  # 2.–4. Channel, access, email.
  if [ -z "$CHANNEL" ] && can_ask; then
    say ""
    choose CHANNEL "Update channel" stable \
      "stable|Stable — releases only (recommended)" \
      "beta|Beta — previews of what's coming, for trying out"
  fi
  resolve_channel
  if [ -z "$VERSION" ]; then
    VERSION=$(latest_version "$CHANNEL")
  fi
  [ -n "$SOURCE" ] || valid_version "$VERSION" || die "Not a version: $VERSION (expected e.g. 1.0.0 or 1.1.0-beta.1)." 10
  IMAGE=$(image_for "$VERSION" "$IMAGE")
  is_prerelease "$VERSION" && warn "$VERSION is a beta — for trying out what's coming, not for data you can't lose."

  configure_access
  configure_smtp

  # 5. Summary — the last moment to back out.
  print_summary
  if can_ask; then
    confirm_yes "Install?" || die "Cancelled — nothing was changed." 1
  fi

  # 6. Install.
  ensure_docker
  say "${C_BOLD}Barynt $VERSION${C_RESET} ${C_DIM}· $OS $ARCH · $(dk --version 2>/dev/null | sed 's/,.*//') · $DIR${C_RESET}"
  if [ ! -d "$DIR" ]; then
    if [ "$DRY_RUN" = 1 ]; then
      run mkdir -p "$DIR"
    elif mkdir -p "$DIR" 2>/dev/null; then :; else
      as_root mkdir -p "$DIR"
      as_root chown "$(id -u):$(id -g)" "$DIR"
    fi
  fi
  [ -w "$DIR" ] || [ "$DRY_RUN" = 1 ] || die "Can't write to $DIR. Pick another one with --dir." 12
  install_files write_env
}

# install_files [write_env] — download, (first time: configuration,) CLI,
# images, start, health — the part that changes the system.
install_files() {
  fetch_release "$VERSION" "$DIR"
  [ "${1-}" != write_env ] || write_env
  install_cli

  if [ "$NO_START" = 1 ]; then
    ok "Installed, not started (--no-start). Start it with: $CLI start"
    return 0
  fi
  info "Pulling images …"
  run compose pull --quiet --ignore-pull-failures
  run compose up -d --remove-orphans
  if [ "$DRY_RUN" = 1 ]; then
    ok "Dry run finished — nothing was changed."
    return 0
  fi
  wait_healthy
  print_done
}

valid_dir() {
  case "$1" in /*) return 0 ;; *) return 1 ;; esac
}

# plan_docker — is Docker there? If not, ask now whether to install it, and
# leave the installing to ensure_docker after the summary.
plan_docker() {
  if detect_docker; then
    ok "Docker: $(dk --version | sed 's/,.*//')$([ "$DOCKER" = docker ] || printf ' (with sudo)')"
    return 0
  fi
  # Installed but unreachable, or missing on macOS: ensure_docker explains
  # what to do and stops — before any question.
  if has docker || [ "$OS" != linux ]; then ensure_docker; fi
  [ "$INSTALL_DOCKER" = 1 ] && return 0
  warn "Docker isn't installed."
  if can_ask && confirm "Install Docker with the official script from get.docker.com (after the summary)?"; then
    INSTALL_DOCKER=1
    return 0
  fi
  die "Docker is required. Install it (https://docs.docker.com/engine/install/) or run again with --install-docker." 11
}

# First-time configuration from the choices made (flags or the wizard):
# addresses, ports, email, and every secret. Never runs over an existing
# .env — that holds the database password the data was created with.
write_env() {
  resolve_access
  [ "$ACCESS" != public ] || [ -n "$DOMAIN" ] || die "Public access needs a domain (--domain)." 10
  [ "$ACCESS" != lan ] || [ -n "$OPT_HOST" ] || die "Network access needs a host name or IP (--host)." 10
  [ "$ACCESS" != public ] || [ -n "$FILES_DOMAIN" ] || FILES_DOMAIN="files.$DOMAIN"
  auth_url=$(planned_url)
  s3_public=$(planned_files_url)

  if [ "$DRY_RUN" = 1 ]; then
    printf '%s[dry-run]%s write %s/.env (%s, generated secrets)\n' "$C_DIM" "$C_RESET" "$DIR" "$auth_url"
    return 0
  fi
  umask 077
  cat >"$DIR/.env" <<EOF
# Barynt — written by the installer on $(date -u +%Y-%m-%d).
# Change settings with \`barynt config\`, then they take effect right away.
# Every other option (sign-in providers, SMTP, external database/S3, …) is
# explained in example.env next to this file.

BARYNT_VERSION="$VERSION"
# The Compose project: container and volume names start with it. Not the
# "orbit" of a barynt-web checkout, so both can run on one host.
COMPOSE_PROJECT_NAME="$PROJECT_NAME"
# stable: releases only · beta: pre-releases too (barynt channel beta|stable)
BARYNT_CHANNEL="${CHANNEL:-stable}"
DOMAIN="$DOMAIN"
FILES_DOMAIN="$FILES_DOMAIN"
AUTH_URL="$auth_url"
COMPOSE_S3_PUBLIC_ENDPOINT="$s3_public"

# Generated — keep them secret. POSTGRES_PASSWORD can't be changed here
# after the first start: the database was created with it.
AUTH_SECRET="$(random_hex)"
POSTGRES_PASSWORD="$(random_hex)"
S3_ACCESS_KEY_ID="barynt"
S3_SECRET_ACCESS_KEY="$(random_hex)"
EOF
  [ -z "$IMAGE" ] || printf 'BARYNT_IMAGE="%s"\n' "$IMAGE" >>"$DIR/.env"
  if [ "$ACCESS" = lan ]; then
    printf '\n# Reachable from the network, not only from this machine.\nAPP_BIND="0.0.0.0"\nS3_BIND="0.0.0.0"\n' >>"$DIR/.env"
  fi
  for we_key in $PORT_KEYS; do
    [ "$(port_get "$we_key")" = "$(port_default "$we_key")" ] || printf '%s="%s"\n' "$we_key" "$(port_get "$we_key")" >>"$DIR/.env"
  done
  chmod 600 "$DIR/.env"
  [ -z "$smtp_host" ] || apply_smtp
  if [ -n "$EXTRA_ENV" ]; then
    printf '%s\n' "$EXTRA_ENV" | while IFS= read -r we_pair; do
      [ -z "$we_pair" ] || env_set "${we_pair%%=*}" "${we_pair#*=}"
    done
  fi
  ok "Configuration written, secrets generated (.env, readable only by you)"
}

print_done() {
  url=$(public_url)
  domain=$(env_get DOMAIN)
  say ""
  say "${C_GREEN}${C_BOLD}Barynt is running.${C_RESET}"
  say ""
  say "  Open ${C_BOLD}$url${C_RESET} and create the first account — it becomes the administrator."
  case "$url" in
    http://localhost:* | http://127.0.0.1:*)
      say "  ${C_DIM}Only reachable on this machine.${C_RESET}"
      ;;
  esac
  if [ -n "$domain" ]; then
    say ""
    say "  DNS: point both names at this server (A/AAAA records), then HTTPS works by itself:"
    say "    $domain"
    say "    $(env_get FILES_DOMAIN)"
    say "  Ports 80 and 443 must be reachable from the internet."
  fi
  say ""
  say "  Next steps:"
  say "    $CLI backup   ${C_DIM}back up database, files and settings${C_RESET}"
  say "    $CLI config   ${C_DIM}change the domain or set up email${C_RESET}"
  say "    $CLI help     ${C_DIM}every command (status, upgrade, logs, …)${C_RESET}"
  say ""
}

cmd_start() {
  resolve_dir && require_installation && detect_docker_or_die
  run compose up -d --remove-orphans
  wait_healthy
}

cmd_stop() {
  resolve_dir && require_installation && detect_docker_or_die
  run compose stop
  ok "Stopped"
}

cmd_restart() {
  resolve_dir && require_installation && detect_docker_or_die
  run compose restart
  wait_healthy
}

cmd_status() {
  resolve_dir && require_installation && detect_docker_or_die
  CHANNEL='' && resolve_channel
  say "${C_BOLD}Barynt $(env_get BARYNT_VERSION)${C_RESET} ${C_DIM}· $CHANNEL channel · $DIR${C_RESET}"
  say ""
  compose ps --format 'table {{.Service}}\t{{.State}}\t{{.Status}}'
  say ""
  if health_ok; then
    ok "Healthy — $(public_url)"
  else
    warn "Not answering on $(app_url)/api/health — see: $CLI logs app"
  fi
}

cmd_logs() {
  resolve_dir && require_installation && detect_docker_or_die
  compose logs -f --tail 200 "$@"
}

cmd_upgrade() {
  detect_platform
  resolve_dir && require_installation && detect_docker_or_die
  current=$(env_get BARYNT_VERSION)
  saved_channel=$(env_get BARYNT_CHANNEL)
  ensure_project_name
  resolve_channel
  # --channel/--beta on an upgrade switches for good, like `barynt channel`.
  [ "$CHANNEL" = "${saved_channel:-stable}" ] || env_set BARYNT_CHANNEL "$CHANNEL"
  target=${VERSION:-$(latest_version "$CHANNEL")}
  [ -n "$SOURCE" ] || valid_version "$target" || die "Not a version: $target" 10
  if [ "$current" = "$target" ] && [ "$FORCE" = 0 ]; then
    ok "Already on $current ($CHANNEL channel). (--force reinstalls it.)"
    return 0
  fi
  if [ -n "$current" ] && valid_version "$current" && valid_version "$target" &&
    [ "$(version_cmp "$target" "$current")" = -1 ] && [ "$FORCE" = 0 ]; then
    if [ -z "$VERSION" ] && is_prerelease "$current"; then
      # Back on stable with a beta that's ahead of the newest release: stay
      # on it, the next release that's newer replaces it.
      ok "Staying on beta $current: it's newer than the newest release ($target). Once a newer release is out, $CLI upgrade moves to it."
      say "  ${C_DIM}Going back to $target now means restoring a backup made before the beta: $CLI restore <archive>${C_RESET}"
      return 0
    fi
    die "$target is older than $current. Database migrations can't be undone — restore a backup instead, or pass --force." 16
  fi
  info "Upgrading $current → $target"
  is_prerelease "$target" && warn "$target is a beta. Its database migrations only go forward — keep the backup."
  if [ "$NO_BACKUP" = 0 ]; then
    cmd_backup
  fi
  fetch_release "$target" "$DIR"
  run mv "$DIR/install.sh" "$DIR/barynt"
  run chmod 755 "$DIR/barynt"
  env_set BARYNT_VERSION "$target"
  new_image=$(image_for "$target" "$(env_get BARYNT_IMAGE)")
  [ "$new_image" = "$(env_get BARYNT_IMAGE)" ] || env_set BARYNT_IMAGE "$new_image"
  info "Pulling images …"
  run compose pull --quiet --ignore-pull-failures
  run compose up -d --remove-orphans
  CLI=barynt
  wait_healthy
  ok "Upgraded to $target"
}

# barynt channel [stable|beta] — shows or switches the update channel. On
# beta, `upgrade` also installs pre-releases; on stable only releases.
cmd_channel() {
  resolve_dir && require_installation
  wanted=${1:-$CHANNEL}
  CHANNEL='' && resolve_channel
  if [ -z "$wanted" ]; then
    say "$CHANNEL"
    return 0
  fi
  case "$wanted" in
    stable | beta) ;;
    *) die "Unknown channel: $wanted (stable or beta)." 10 ;;
  esac
  if [ "$wanted" = "$CHANNEL" ]; then
    ok "Already on the $wanted channel."
  else
    env_set BARYNT_CHANNEL "$wanted"
    ok "Switched to the $wanted channel."
  fi
  CHANNEL=$wanted
  if [ "$wanted" = beta ]; then
    say "  ${C_DIM}Betas are previews: they can have bugs, and their database changes can't be undone.${C_RESET}"
    say "  ${C_DIM}\`$CLI upgrade\` backs up first — keep that archive to go back.${C_RESET}"
  fi
  if confirm "Look for the newest $wanted version and install it now?"; then
    detect_docker_or_die
    cmd_upgrade
  else
    say "  Install it later with: $CLI upgrade"
  fi
}

# Backups need the bundled services; an external database or S3 is backed
# up where it lives.
cmd_backup() {
  resolve_dir && require_installation && detect_docker_or_die
  stamp=$(date -u +%Y%m%d-%H%M%S)
  name="barynt-$(env_get BARYNT_VERSION)-$stamp"
  out_dir=${OUTPUT:-$DIR/backups}
  work="$TMP/$name"
  run mkdir -p "$out_dir" "$work"

  if [ -n "$(env_get COMPOSE_DATABASE_URL)" ]; then
    warn "External database (COMPOSE_DATABASE_URL) — back it up where it runs. Skipped."
  else
    info "Dumping the database …"
    pg_user=$(env_get POSTGRES_USER) pg_db=$(env_get POSTGRES_DB)
    run compose exec -T postgres pg_dump -U "${pg_user:-postgres}" -d "${pg_db:-IssueTracker}" -Fc >"$work/database.dump" ||
      die "Database dump failed. Is the postgres container running? ($CLI status)" 17
  fi

  if [ -n "$(env_get COMPOSE_S3_ENDPOINT)" ]; then
    warn "External S3 storage (COMPOSE_S3_ENDPOINT) — back it up where it runs. Skipped."
  else
    info "Archiving uploaded files …"
    volume=$(dk inspect "$(compose ps -q rustfs)" --format '{{range .Mounts}}{{if eq .Destination "/data"}}{{.Name}}{{end}}{{end}}' 2>/dev/null || true)
    if [ -n "$volume" ]; then
      run dk run --rm -v "$volume:/data:ro" -v "$work:/backup" alpine:3.20 tar czf /backup/files.tar.gz -C /data .
    else
      warn "File storage isn't running — files skipped."
    fi
  fi

  run cp "$DIR/.env" "$work/env"
  run tar czf "$out_dir/$name.tar.gz" -C "$TMP" "$name"
  run chmod 600 "$out_dir/$name.tar.gz"
  ok "Backup: $out_dir/$name.tar.gz"
  say "  ${C_DIM}It contains your secrets (.env) — store it somewhere safe.${C_RESET}"
}

cmd_restore() {
  resolve_dir && require_installation && detect_docker_or_die
  archive=${1-}
  if [ -z "$archive" ] || [ ! -f "$archive" ]; then
    die "Usage: $CLI restore <backup.tar.gz>" 10
  fi
  warn "This replaces the current database and uploaded files with the backup."
  confirm "Restore $archive now?" || die "Cancelled." 0
  run tar xzf "$archive" -C "$TMP"
  work=$(find "$TMP" -mindepth 1 -maxdepth 1 -type d -name 'barynt-*' | head -n1)
  [ -n "$work" ] || die "Not a Barynt backup: $archive" 10

  run compose stop app
  if [ -f "$work/database.dump" ]; then
    info "Restoring the database …"
    pg_user=$(env_get POSTGRES_USER) pg_db=$(env_get POSTGRES_DB)
    run compose exec -T postgres pg_restore -U "${pg_user:-postgres}" -d "${pg_db:-IssueTracker}" --clean --if-exists --no-owner <"$work/database.dump"
  fi
  if [ -f "$work/files.tar.gz" ]; then
    info "Restoring uploaded files …"
    volume=$(dk inspect "$(compose ps -q rustfs)" --format '{{range .Mounts}}{{if eq .Destination "/data"}}{{.Name}}{{end}}{{end}}')
    run compose stop rustfs
    run dk run --rm -v "$volume:/data" -v "$work:/backup:ro" alpine:3.20 sh -c 'rm -rf /data/* /data/.[!.]* 2>/dev/null; tar xzf /backup/files.tar.gz -C /data'
  fi
  if [ -f "$work/env" ] && ! cmp -s "$work/env" "$DIR/.env"; then
    run cp "$work/env" "$DIR/.env.from-backup"
    warn "The backup's .env differs from the current one — kept the current one, saved the backup's as .env.from-backup."
  fi
  run compose up -d
  wait_healthy
  ok "Restored from $archive"
}

cmd_config() {
  resolve_dir && require_installation && detect_docker_or_die
  if [ $# -gt 0 ]; then
    for pair in "$@"; do
      case "$pair" in
        *=*) env_set "${pair%%=*}" "${pair#*=}" ;;
        *) die "Expected KEY=VALUE, got: $pair" 10 ;;
      esac
    done
  else
    can_ask || die "Without a terminal, pass settings directly: $CLI config KEY=VALUE …" 10
    say "Press Enter to keep a value."
    # Set by `ask` (through eval) — declared here so they're never unset.
    new_domain='' new_files=''
    ask new_domain "Domain" "$(env_get DOMAIN)"
    if [ "$new_domain" != "$(env_get DOMAIN)" ]; then
      ask new_files "Domain for uploaded files" "files.$new_domain"
      env_set DOMAIN "$new_domain"
      env_set FILES_DOMAIN "$new_files"
      env_set AUTH_URL "https://$new_domain"
      env_set COMPOSE_S3_PUBLIC_ENDPOINT "https://$new_files"
    fi
    if confirm "Set up email (SMTP) for invitations, sign-in links and notifications?"; then
      smtp_host=$(env_get SMTP_HOST) smtp_port=$(env_get SMTP_PORT) smtp_user=$(env_get SMTP_USER)
      smtp_pass=$(env_get SMTP_PASS) smtp_from=$(env_get SMTP_FROM)
      configure_smtp asked
      apply_smtp
    fi
  fi
  info "Applying …"
  run compose up -d
  wait_healthy
}

cmd_doctor() {
  detect_platform
  resolve_dir
  problems=0
  say "${C_BOLD}Checking $DIR${C_RESET}"
  if detect_docker; then ok "Docker: $(dk --version | sed 's/,.*//'), $(dk compose version --short)"; else
    warn "Docker isn't installed or not reachable"
    problems=$((problems + 1))
  fi
  if [ -f "$DIR/.env" ]; then ok "Installation found (v$(env_get BARYNT_VERSION))"; else
    warn "No installation in $DIR"
    problems=$((problems + 1))
  fi
  check_memory || problems=$((problems + 1))
  check_disk "$DIR" || problems=$((problems + 1))
  if [ -f "$DIR/.env" ]; then
    for host in $(env_get DOMAIN) $(env_get FILES_DOMAIN); do
      [ -n "$host" ] || continue
      addr=$(resolve_host "$host")
      if [ -n "$addr" ]; then ok "DNS: $host → $addr"; else
        warn "DNS: $host doesn't resolve — create an A/AAAA record pointing at this server"
        problems=$((problems + 1))
      fi
    done
    if [ -n "$DOCKER" ]; then
      if health_ok; then ok "Barynt answers on $(app_url)/api/health"; else
        warn "Barynt doesn't answer on $(app_url)/api/health — see: barynt logs app"
        problems=$((problems + 1))
      fi
    fi
  fi
  say ""
  if [ "$problems" = 0 ]; then ok "No problems found"; else warn "$problems problem(s) found"; fi
}

cmd_uninstall() {
  resolve_dir && require_installation && detect_docker_or_die
  if [ "$PURGE" = 1 ]; then
    warn "This deletes Barynt AND all its data: database, uploaded files, configuration."
    confirm "Delete everything in $DIR for good?" || die "Cancelled." 0
    run compose down --volumes --remove-orphans
    remove_dir "$DIR"
  else
    confirm "Stop and remove the Barynt containers? Data and configuration stay in $DIR." || die "Cancelled." 0
    run compose down --remove-orphans
  fi
  if [ -L "$BIN_DIR/barynt" ]; then
    if [ -w "$BIN_DIR" ]; then run rm -f "$BIN_DIR/barynt"; else as_root rm -f "$BIN_DIR/barynt"; fi
  fi
  ok "Barynt removed$([ "$PURGE" = 1 ] || printf ' (data kept — reinstall with the installer to use it again)')"
}

# remove_dir DIR — deletes the installation directory. `install` creates it
# with root when its parent isn't writable (/opt), so deleting it needs root
# there too: the directory is ours, its entry in /opt isn't.
remove_dir() {
  if [ -w "$(dirname "$1")" ]; then
    run rm -rf "$1"
  else
    as_root rm -rf "$1"
  fi
}

detect_docker_or_die() {
  detect_docker || die "Docker isn't reachable. Is it running?" 11
}

# add_env KEY=VALUE — an extra .env line for a new installation (--env). A
# port among them also counts for the port check.
add_env() {
  printf '%s' "$1" | grep -Eq '^[A-Z_][A-Z0-9_]*=' || die "--env needs KEY=VALUE with an upper-case KEY, got: $1" 10
  EXTRA_ENV="$EXTRA_ENV
$1"
  case " $PORT_KEYS " in *" ${1%%=*} "*) port_set "${1%%=*}" "${1#*=}" ;; esac
}

# ─── Sign-in links (BARY-270) ────────────────────────────────────────────────

# The request runs inside the app container: bun is there, AUTH_SECRET is in
# its environment, and the endpoint refuses anything that came through a
# proxy. Reads the address and lifetime from the environment, not the
# command line, so nothing typed ends up quoted into the script.
LOGIN_LINK_JS='
const { createHmac } = require("node:crypto");
const key = createHmac("sha256", process.env.AUTH_SECRET || "")
  .update("barynt-cli:login-link").digest("hex");
const res = await fetch("http://127.0.0.1:3000/api/internal/login-link", {
  method: "POST",
  headers: { "content-type": "application/json", "x-barynt-cli-key": key },
  body: JSON.stringify({
    email: process.env.BARYNT_LINK_EMAIL,
    minutes: Number(process.env.BARYNT_LINK_MINUTES) || undefined,
  }),
});
const text = await res.text();
if (res.status === 404) { console.log("UNSUPPORTED"); process.exit(3); }
console.log(text);
process.exit(res.ok ? 0 : 2);
'

# json_field JSON NAME — a string or boolean field of a flat JSON object.
# Enough for the endpoint's own answer (no nesting, no escaped quotes in it).
json_field() {
  jf=$(printf '%s' "$1" | sed -n "s/.*\"$2\":\"\([^\"]*\)\".*/\1/p")
  [ -n "$jf" ] || jf=$(printf '%s' "$1" | sed -n "s/.*\"$2\":\([a-z]*\).*/\1/p")
  printf '%s' "$jf"
}

# request_login_link EMAIL [MINUTES] — sets LINK_URL, LINK_ADMIN,
# LINK_CREATED; returns 3 when the running version has no sign-in links yet
# (older than 1.2), 1 on any other failure (message in LINK_ERROR).
request_login_link() {
  LINK_URL='' LINK_ADMIN='' LINK_CREATED='' LINK_ERROR=''
  rl_out=$(compose exec -T -e BARYNT_LINK_EMAIL="$1" -e BARYNT_LINK_MINUTES="${2-}" app \
    bun -e "$LOGIN_LINK_JS" 2>&1)
  rl_status=$?
  if [ "$rl_status" = 3 ] || [ "$rl_out" = UNSUPPORTED ]; then return 3; fi
  LINK_URL=$(json_field "$rl_out" url)
  if [ "$rl_status" != 0 ] || [ -z "$LINK_URL" ]; then
    LINK_ERROR=$(json_field "$rl_out" error)
    [ -n "$LINK_ERROR" ] || LINK_ERROR=$(printf '%s' "$rl_out" | tail -n 3)
    return 1
  fi
  LINK_ADMIN=$(json_field "$rl_out" admin)
  LINK_CREATED=$(json_field "$rl_out" created)
}

cmd_login_link() {
  resolve_dir && require_installation && detect_docker_or_die
  ll_email=${1-}
  if [ -z "$ll_email" ]; then
    can_ask || die "Usage: $CLI login-link EMAIL [--minutes N]" 10
    ask_valid ll_email "Email address of the account" "" valid_email "Not an email address"
  fi
  valid_email "$ll_email" || die "Not an email address: $ll_email" 10
  case "$LINK_MINUTES" in '' | *[!0-9]*) [ -z "$LINK_MINUTES" ] || die "--minutes needs a number" 10 ;; esac
  if [ "$DRY_RUN" = 1 ]; then
    run compose exec -T app bun -e '<request a sign-in link>'
    return 0
  fi
  health_ok || die "Barynt isn't answering — start it first: $CLI start" 17
  if request_login_link "$ll_email" "$LINK_MINUTES"; then
    ll_what='existing account'
    [ "$LINK_CREATED" != true ] || ll_what='new account'
    [ "$LINK_ADMIN" != true ] || ll_what="$ll_what, administrator"
    ok "Sign-in link for $ll_email ($ll_what)"
    say ""
    say "  ${C_BOLD}$LINK_URL${C_RESET}"
    say ""
    say "  ${C_DIM}Works once, for ${LINK_MINUTES:-60} minutes. Whoever has it can sign in as this account — don't post it anywhere.${C_RESET}"
  else
    case $? in
      3) die "This Barynt version has no sign-in links yet — update first: $CLI upgrade" 19 ;;
      *) die "No sign-in link: $LINK_ERROR" 19 ;;
    esac
  fi
}

usage() {
  cat <<EOF
Barynt installer and management CLI

Usage: barynt <command> [options]
       curl -fsSL https://github.com/$REPO/releases/latest/download/install.sh | sh -s -- [options]

Commands:
  install            Install Barynt (the default when piped)
  status             Containers, version and health
  start | stop | restart
  upgrade            Newest version (or --version), with a backup first
  channel [stable|beta]
                     Show or switch the update channel (beta: pre-releases too)
  backup             Database, uploaded files and .env into one archive
  restore <archive>  Replace data with a backup
  logs [service]     Follow logs (app, postgres, caddy, …)
  config [K=V …]     Change domain or SMTP (interactive without arguments)
  login-link EMAIL   One-time sign-in link for this account (creates it if
                     new; the first account becomes administrator)
  doctor             Check Docker, memory, disk, DNS and health
  uninstall          Remove the containers (--purge: also all data)

Options:
  --dir DIR          Installation directory (default /opt/barynt, ~/barynt on macOS)
  --version X.Y.Z    Install or upgrade to this release instead of the newest
  --channel NAME     install/upgrade: stable (default) or beta, kept in .env
  --beta             Same as --channel beta
  --access MODE      install: public (domain, HTTPS), lan (host name/IP in
                     your network) or local (this machine only, the default)
  --domain NAME      Domain for HTTPS, e.g. issues.example.com (public)
  --files-domain N   Domain for uploaded files (default files.<domain>)
  --host NAME        Host name or IP other devices use (lan)
  --port N           Port for Barynt (default 3000)
  --s3-port N        Port for file storage (default 9000)
  --env KEY=VALUE    install: extra .env setting, e.g. --env DB_PORT=5433
  --smtp-host NAME   install: email server (also --smtp-port, --smtp-user,
                     --smtp-from; the password via BARYNT_SMTP_PASS)
  --smtp-test ADDR   install: send a test mail there
  --yes, -y          Don't ask; take defaults
  --install-docker   Install Docker if it's missing, without asking
  --no-start         Install, but don't start
  --no-backup        upgrade: skip the backup
  --output DIR       backup: where the archive goes (default <dir>/backups)
  --minutes N        login-link: how long the link works (default 60, max 1440)
  --purge            uninstall: also delete all data
  --force            upgrade: reinstall the same version, or go back to an older one
  --dry-run          Show what would happen, change nothing
  --help, -h         This text
EOF
}

main() {
  COMMAND='' DIR=${BARYNT_DIR-} VERSION=${BARYNT_VERSION-} DOMAIN=${BARYNT_DOMAIN-} FILES_DOMAIN=''
  SOURCE=${BARYNT_SOURCE-} IMAGE=${BARYNT_IMAGE-} OUTPUT='' CHANNEL=${BARYNT_CHANNEL-}
  ASSUME_YES=0 DRY_RUN=0 NO_START=0 NO_BACKUP=0 PURGE=0 FORCE=0 INSTALL_DOCKER=0
  DOCKER='' CLI=barynt OS='' ARCH=''
  ACCESS=${BARYNT_ACCESS-} OPT_HOST=${BARYNT_HOST-} OPT_PORT=${BARYNT_PORT-} OPT_S3_PORT='' EXTRA_ENV=''
  smtp_host='' smtp_port='' smtp_user='' smtp_pass=${BARYNT_SMTP_PASS-} smtp_from='' SMTP_TEST_TO=''
  ARGS='' LINK_MINUTES=''

  while [ $# -gt 0 ]; do
    case "$1" in
      --dir) DIR=${2:?--dir needs a directory}; shift ;;
      --dir=*) DIR=${1#*=} ;;
      --version) VERSION=${2:?--version needs a version}; shift ;;
      --version=*) VERSION=${1#*=} ;;
      --domain) DOMAIN=${2:?--domain needs a name}; shift ;;
      --domain=*) DOMAIN=${1#*=} ;;
      --files-domain) FILES_DOMAIN=${2:?--files-domain needs a name}; shift ;;
      --files-domain=*) FILES_DOMAIN=${1#*=} ;;
      --access) ACCESS=${2:?--access needs public, lan or local}; shift ;;
      --access=*) ACCESS=${1#*=} ;;
      --host) OPT_HOST=${2:?--host needs a host name or IP}; shift ;;
      --host=*) OPT_HOST=${1#*=} ;;
      --port) OPT_PORT=${2:?--port needs a number}; shift ;;
      --port=*) OPT_PORT=${1#*=} ;;
      --s3-port) OPT_S3_PORT=${2:?--s3-port needs a number}; shift ;;
      --s3-port=*) OPT_S3_PORT=${1#*=} ;;
      --env) add_env "${2:?--env needs KEY=VALUE}"; shift ;;
      --env=*) add_env "${1#*=}" ;;
      --smtp-host) smtp_host=${2:?--smtp-host needs a host}; shift ;;
      --smtp-host=*) smtp_host=${1#*=} ;;
      --smtp-port) smtp_port=${2:?--smtp-port needs a number}; shift ;;
      --smtp-port=*) smtp_port=${1#*=} ;;
      --smtp-user) smtp_user=${2:?--smtp-user needs a name}; shift ;;
      --smtp-user=*) smtp_user=${1#*=} ;;
      --smtp-from) smtp_from=${2:?--smtp-from needs a sender}; shift ;;
      --smtp-from=*) smtp_from=${1#*=} ;;
      --smtp-test) SMTP_TEST_TO=${2:?--smtp-test needs an address}; shift ;;
      --smtp-test=*) SMTP_TEST_TO=${1#*=} ;;
      --channel) CHANNEL=${2:?--channel needs stable or beta}; shift ;;
      --channel=*) CHANNEL=${1#*=} ;;
      --beta) CHANNEL=beta ;;
      --minutes) LINK_MINUTES=${2:?--minutes needs a number}; shift ;;
      --minutes=*) LINK_MINUTES=${1#*=} ;;
      --output) OUTPUT=${2:?--output needs a directory}; shift ;;
      --output=*) OUTPUT=${1#*=} ;;
      -y | --yes) ASSUME_YES=1 ;;
      --install-docker) INSTALL_DOCKER=1 ;;
      --no-start) NO_START=1 ;;
      --no-backup) NO_BACKUP=1 ;;
      --purge) PURGE=1 ;;
      --force) FORCE=1 ;;
      --dry-run) DRY_RUN=1 ;;
      -h | --help | help) usage; return 0 ;;
      -*) die "Unknown option: $1 (see --help)" 10 ;;
      *)
        # Kept quoted, so `config SMTP_FROM="Barynt <a@b>"` stays one argument.
        if [ -z "$COMMAND" ]; then COMMAND=$1; else ARGS="$ARGS '$(printf '%s' "$1" | sed "s/'/'\\\\''/g")'"; fi
        ;;
    esac
    shift
  done
  VERSION=${VERSION#v}
  [ -z "$DIR" ] || DIR=$(printf '%s' "$DIR" | sed 's#/*$##')

  TMP=$(mktemp -d 2>/dev/null || mktemp -d -t barynt)
  trap 'rm -rf "$TMP"' EXIT
  trap 'exit 130' INT TERM

  eval "set -- $ARGS"
  case "${COMMAND:-install}" in
    install) cmd_install ;;
    start) cmd_start ;;
    stop) cmd_stop ;;
    restart) cmd_restart ;;
    status) cmd_status ;;
    logs) cmd_logs "$@" ;;
    upgrade | update) cmd_upgrade ;;
    channel) cmd_channel "$@" ;;
    backup) cmd_backup ;;
    restore) cmd_restore "$@" ;;
    config) cmd_config "$@" ;;
    doctor) cmd_doctor ;;
    login-link) cmd_login_link "$@" ;;
    uninstall) cmd_uninstall ;;
    version)
      resolve_dir
      if [ -f "$DIR/.env" ]; then say "Barynt $(env_get BARYNT_VERSION) in $DIR ($(CHANNEL='' && resolve_channel && printf '%s' "$CHANNEL") channel)"; else say "No installation in $DIR"; fi
      ;;
    *) die "Unknown command: $COMMAND (see --help)" 10 ;;
  esac
}

# BARYNT_SOURCED=1 loads the functions without running anything — for the
# installer's own tests (tests/installer).
[ -n "${BARYNT_SOURCED-}" ] || main "$@"
