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
# Without a terminal (or with --yes) only passwordless sudo: a password
# prompt nobody can answer would hang cloud-init or CI forever.
as_root() {
  if [ "$(id -u)" = 0 ]; then
    run "$@"
  elif ! has sudo; then
    die "This step needs root, and sudo isn't available: $*" 16
  elif can_ask; then
    run sudo "$@"
  else
    run sudo -n "$@" || die "This step needs root: $* — run as root or with passwordless sudo." 16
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
  if has docker && [ "$OS" = macos ]; then
    die "Docker Desktop isn't running. Start it (open -a Docker), wait until it's ready, then run this again." 11
  fi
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

# Where the installation lives: --dir, BARYNT_DIR, the directory the
# installed `barynt` command sits in, or the default.
resolve_dir() {
  [ -n "$DIR" ] && return 0
  self=$0
  if [ -L "$self" ]; then
    self=$(readlink -f "$self" 2>/dev/null || readlink "$self")
  fi
  # Only the installed `barynt` command looks next to itself. With
  # `curl | sh`, $0 is "sh" and its directory the current one — which may be
  # any project with a .env and a compose file.
  self_dir=''
  case "$(basename "$self")" in
    barynt) self_dir=$(cd "$(dirname "$self")" 2>/dev/null && pwd) || self_dir='' ;;
  esac
  if [ -n "$self_dir" ] && is_installation "$self_dir"; then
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

# The project name from the installation's .env goes on the command line:
# a COMPOSE_PROJECT_NAME exported in the shell would beat the .env and
# point this at another installation's containers.
compose() {
  if [ "${1-}" = up ] && [ -f "$DIR/.admin-pending" ] && [ -z "${FIRST_START_BIND-}" ]; then die "Admin setup pending. Retry: $DIR/barynt start" 17; fi
  cp_project=''
  [ ! -f "$DIR/.env" ] || cp_project=$(env_get COMPOSE_PROJECT_NAME)
  (
    # The .env is the configuration. A variable of the same name exported in
    # the shell would win over it in Compose and publish other ports or
    # addresses than the summary and AUTH_URL say.
    for cp_var in $PORT_KEYS $BIND_KEYS; do unset "$cp_var"; done
    # The first start of a new install keeps Barynt on this machine until
    # the administrator exists (install_files).
    if [ -n "${FIRST_START_BIND-}" ]; then APP_BIND=$FIRST_START_BIND && export APP_BIND; fi
    cd "$DIR" || exit 12
    if [ -n "$cp_project" ]; then
      dk compose -p "$cp_project" --profile app "$@"
    else
      dk compose --profile app "$@"
    fi
  )
}

# env_quote VALUE — VALUE as Compose reads it back unchanged: in single
# quotes (literal, no $-interpolation), or — when it contains a single
# quote or a backslash — in double quotes with \\, \" and \$ escaped. A line
# break can't be written at all.
env_quote() {
  case "$1" in
    *"
"* | *"$(printf '\r')"*) die "A setting can't contain a line break." 10 ;;
    # Compose reads \' inside single quotes as an escape, so a value with
    # a quote or a backslash goes in double quotes, with \ " $ escaped.
    *"'"* | *\\*) printf '"%s"' "$(printf '%s' "$1" | sed 's/[\\"$]/\\&/g')" ;;
    *) printf "'%s'" "$1" ;;
  esac
}

# env_get KEY — a value from the installation's .env (empty if unset),
# unquoted the way env_quote wrote it (older installers wrote "…").
env_get() {
  eg_line=$(grep "^$1=" "$DIR/.env" 2>/dev/null | tail -n 1)
  eg_value=${eg_line#*=}
  case "$eg_value" in
    \'*\') eg_value=${eg_value#\'} && printf '%s' "${eg_value%\'}" ;;
    \"*\") eg_value=${eg_value#\"} && printf '%s' "${eg_value%\"}" |
      awk '{
        out = ""
        for (i = 1; i <= length($0); i++) {
          c = substr($0, i, 1); n = substr($0, i + 1, 1)
          if ((c == "\\" && (n == "\\" || n == "\"" || n == "$")) || (c == "$" && n == "$")) { c = n; i++ }
          out = out c
        }
        printf "%s", out
      }' ;;
    *) printf '%s' "$eg_value" ;;
  esac
}

# env_set KEY VALUE — replaces the line, or appends it.
env_set() {
  if [ "$DRY_RUN" = 1 ]; then
    printf '%s[dry-run]%s set %s in .env\n' "$C_DIM" "$C_RESET" "$1"
    return 0
  fi
  es_line=$(env_line "$1" "$2") || exit $?
  # mktemp creates the file 0600 from the start: it holds every secret.
  env_tmp=$(mktemp "$DIR/.env.XXXXXX") || die "Can't write next to $DIR/.env." 12
  # The new line through the environment, not `awk -v` — that would turn
  # a \n typed in a password into a line break.
  if grep -q "^$1=" "$DIR/.env"; then
    ES_KEY=$1 ES_LINE=$es_line awk 'index($0, ENVIRON["ES_KEY"] "=") == 1 { print ENVIRON["ES_LINE"]; next } { print }' "$DIR/.env" >"$env_tmp"
  else
    cat "$DIR/.env" >"$env_tmp"
    printf '%s\n' "$es_line" >>"$env_tmp"
  fi
  mv "$env_tmp" "$DIR/.env"
}

# install_access — public, lan or local for the installation in $DIR:
# BARYNT_ACCESS, or for installs from before it was written, from what
# their .env says.
install_access() {
  ia_access=$(env_get BARYNT_ACCESS)
  if [ -z "$ia_access" ]; then
    ia_domain=$(env_get DOMAIN)
    if [ "$(env_get APP_BIND)" = 0.0.0.0 ]; then ia_access=lan
    elif [ -n "$ia_domain" ] && [ "$ia_domain" != localhost ]; then ia_access=public
    else ia_access=local; fi
  fi
  printf '%s' "$ia_access"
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

# cli_link — whose $BIN_DIR/barynt it is: "ours" (points at $DIR/barynt),
# "free" (missing) or "other" (another
# installation's command, or a file someone put there). Two installations
# on one machine (--env COMPOSE_PROJECT_NAME=…) must not take each other's.
cli_link() {
  cl_path="$BIN_DIR/barynt"
  if [ -L "$cl_path" ]; then
    cl_target=$(readlink "$cl_path") || { printf other; return; }
    case "$cl_target" in /*) ;; *) cl_target="$BIN_DIR/$cl_target" ;; esac
    if [ "${cl_target##*/}" = barynt ] &&
       cl_parent=$(CDPATH='' cd -P "${cl_target%/*}" 2>/dev/null && pwd -P) &&
       [ "$cl_parent" = "$(CDPATH='' cd -P "$DIR" && pwd -P)" ]; then printf ours
    else printf other
    fi
  elif [ -e "$cl_path" ]; then
    printf other
  else
    printf free
  fi
}

# Root can link without asking: writable, root, or passwordless sudo — or
# a terminal to ask for the password on.
can_link() {
  [ -w "$BIN_DIR" ] || [ "$(id -u)" = 0 ] || { has sudo && { can_ask || sudo -n true 2>/dev/null; }; }
}

# The installed copy of this script becomes the `barynt` command.
install_cli() {
  run mv "$DIR/install.sh" "$DIR/barynt"
  run chmod 755 "$DIR/barynt"
  if [ "$(cli_link)" = ours ]; then CLI=barynt; return 0; fi
  if [ "$(cli_link)" = other ]; then
    CLI="$DIR/barynt"
    warn "$BIN_DIR/barynt belongs to another installation ($(readlink "$BIN_DIR/barynt" 2>/dev/null || printf 'a file')) — left alone."
    say "  ${C_DIM}This one's command: $CLI${C_RESET}"
    return 0
  fi
  if [ -w "$BIN_DIR" ] || [ "$(id -u)" = 0 ]; then
    if run ln -s "$DIR/barynt" "$BIN_DIR/barynt"; then CLI=barynt; else CLI="$DIR/barynt"; fi
  elif has sudo && can_ask && as_root ln -s "$DIR/barynt" "$BIN_DIR/barynt"; then
    CLI=barynt
  elif has sudo && sudo -n true 2>/dev/null && run sudo -n ln -s "$DIR/barynt" "$BIN_DIR/barynt"; then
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

# wait_healthy [MESSAGE] — until /api/health answers, or stops the run.
wait_healthy() {
  [ "$DRY_RUN" = 1 ] && return 0
  info "${1:-Waiting for Barynt to answer (first start migrates the database) …}"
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

# lower_trim TEXT — lower case, without surrounding blanks (for y/n answers).
lower_trim() {
  printf '%s' "$1" | tr '[:upper:]' '[:lower:]' | sed 's/^[[:space:]]*//; s/[[:space:]]*$//'
}

# confirm_yes "Question" — Enter means yes. Without a terminal (or with
# --yes) the answer is yes: for "go on?" questions where going on is what a
# non-interactive run has always done. Only y/yes/n/no (and Enter) count;
# anything else is asked again, and Ctrl+D cancels — a typo must never be
# taken for "install".
confirm_yes() {
  [ "$ASSUME_YES" = 1 ] && return 0
  can_ask || return 0
  while :; do
    printf '%s%s%s [Y/n]: ' "$C_BOLD" "$1" "$C_RESET" >/dev/tty
    confirm_answer=''
    if ! IFS= read -r confirm_answer </dev/tty; then
      printf '\n' >/dev/tty
      return 1
    fi
    case "$(lower_trim "$confirm_answer")" in
      '' | y | yes | j | ja) return 0 ;;
      n | no | nein) return 1 ;;
    esac
    warn "Please answer y or n."
  done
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

# 1–65535, written plainly: "08" or "0080" would compare unequal to the
# listener on 8/80 and break shell arithmetic (leading zero = octal).
valid_port() {
  case "$1" in '' | 0* | *[!0-9]*) return 1 ;; esac
  [ "${#1}" -le 5 ] && [ "$1" -le 65535 ]
}

valid_ipv4() {
  printf '%s' "$1" | grep -Eq '^([0-9]{1,3}\.){3}[0-9]{1,3}$' || return 1
  for octet in $(printf '%s' "$1" | tr '.' ' '); do
    case "$octet" in 0?*) return 1 ;; esac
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

# name@domain.tld — what a mail server will accept as an address.
valid_email() {
  printf '%s' "$1" | grep -Eq '^[^[:space:]@<>"]+@[^[:space:]@<>".]+(\.[^[:space:]@<>".]+)+$'
}

valid_email_or_empty() {
  [ -z "$1" ] || valid_email "$1"
}

# The test mail's address, or "-" for none.
valid_test_mail_to() {
  [ "$1" = - ] || valid_email "$1"
}

# A sender: "Name <a@b.c>" or a bare address.
valid_sender() {
  valid_email "$(mail_address "$1")"
}

valid_access() {
  case "$1" in public | lan | local) return 0 ;; *) return 1 ;; esac
}

# An absolute path other than / itself.
valid_dir() {
  case "$1" in /) return 1 ;; /*) return 0 ;; *) return 1 ;; esac
}

# normalize_dir PATH — ~ expanded, trailing slashes dropped (but / stays /).
normalize_dir() {
  nd_path=$1
  # shellcheck disable=SC2088 # the literal "~/" typed in, expanded here
  case "$nd_path" in
    '~') nd_path=$HOME ;;
    '~/'*) nd_path="$HOME/${nd_path#??}" ;;
  esac
  while :; do
    case "$nd_path" in
      / | '') break ;;
      */) nd_path=${nd_path%/} ;;
      *) break ;;
    esac
  done
  printf '%s' "$nd_path"
}

# Every host port the stack publishes, with its .env name and default.
PORT_KEYS="HTTP_PORT HTTPS_PORT APP_PORT S3_PORT S3_CONSOLE_PORT DB_PORT REDIS_PORT"
# The addresses those ports are published on (docker-compose.yml).
BIND_KEYS="APP_BIND S3_BIND S3_CONSOLE_BIND DB_BIND PROXY_BIND"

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
    HTTP_PORT) printf 'Caddy HTTP' ;;
    HTTPS_PORT) printf 'Caddy HTTPS' ;;
    APP_PORT) printf 'Barynt' ;;
    S3_PORT) printf 'file storage' ;;
    S3_CONSOLE_PORT) printf 'storage console' ;;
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

# A port someone asked for by flag (--port, --s3-port, --env X_PORT=): never
# moved silently. Every other one the installer may move when it's taken.
port_fixed() {
  case " $PORTS_FIXED " in *" $1 "*) return 0 ;; *) return 1 ;; esac
}

# TCP ports something on this machine listens on, one per line. Docker's
# published ports too: without its userland proxy they never show up as a
# listening socket. Empty when no tool can tell — then nothing counts as busy.
listening_addresses() {
  {
    if has ss; then
      ss -Htln 2>/dev/null | awk '{ print $4 }'
    elif has netstat; then
      netstat -an 2>/dev/null | awk '/LISTEN/ && /tcp/ { print $4 }'
    elif has lsof; then
      lsof -nP -iTCP -sTCP:LISTEN 2>/dev/null | awk 'NR > 1 { print $9 }'
    fi
    if [ -n "$DOCKER" ]; then
      dk ps --format '{{.Ports}}' 2>/dev/null | tr ',' '\n' | sed -n 's/^ *\(.*:[0-9][0-9]*\)->.*/\1/p'
    fi
  }
}

busy_ports() {
  listening_addresses | sed 's/.*[:.]//' | grep -E '^[0-9]+$' | sort -un
}

# The ports this installation's own containers publish right now: for
# `barynt config` changing the access mode they aren't "taken", they're ours
# to keep or move (OWN_PORTS, set by change_access).
OWN_PORTS=''
own_ports() {
  op_project=$(env_get COMPOSE_PROJECT_NAME)
  op_bindings=$(dk ps --filter "label=com.docker.compose.project=${op_project:-orbit}" --format '{{.Ports}}' 2>/dev/null |
    tr ',' '\n' | sed -n 's/^ *\(.*:[0-9][0-9]*\)->.*/\1/p')
  [ -n "$op_bindings" ] || return 0
  # Only exclude a port if every listener on it belongs to this project.
  op_foreign=$(listening_addresses | grep -vxF "$op_bindings" | sed 's/.*[:.]//' || true)
  printf '%s\n' "$op_bindings" | sed 's/.*://' | sort -un | grep -vxF "$op_foreign" || true
}

without_own_ports() {
  if [ -n "$OWN_PORTS" ]; then grep -vxF "$OWN_PORTS" || true; else cat; fi
}

port_busy() {
  printf '%s\n' "$BUSY_PORTS" | grep -qx "$1"
}

# port_claimed PORT KEY — another of our own ports already has it. While
# check_ports looks at the ports asked for by flag (CP_FIXED_PASS), only
# those count: the others move afterwards.
CP_FIXED_PASS=''
port_claimed() {
  for pc_key in $PORT_KEYS; do
    [ "$pc_key" != "$2" ] || continue
    [ -z "$CP_FIXED_PASS" ] || port_fixed "$pc_key" || continue
    [ "$(port_get "$pc_key")" = "$1" ] && return 0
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

# How to see what holds a port, on this system.
port_owner_hint() {
  if [ "$OS" = macos ]; then printf 'sudo lsof -nP -iTCP:%s -sTCP:LISTEN' "$1"; else printf "sudo ss -ltnp 'sport = :%s'" "$1"; fi
}

# check_ports — every published port must be free before anything starts.
# A taken port the installer chose itself just moves to the next free one
# (listed in the summary); one asked for by flag is asked about again, or
# stops a run without a terminal. 80/443 for a public domain can't move at
# all: Let's Encrypt and browsers expect them.
check_ports() {
  BUSY_PORTS=$(busy_ports | without_own_ports)
  PORTS_MOVED='' cp_problems='' cp_first='' cp_rest=''
  # The ports asked for by flag first: one the installer picked by itself
  # moves out of their way, not the other way round.
  for PORT_KEY in $PORT_KEYS; do
    if port_fixed "$PORT_KEY"; then cp_first="$cp_first $PORT_KEY"; else cp_rest="$cp_rest $PORT_KEY"; fi
  done
  CP_FIXED_PASS=1
  for PORT_KEY in $cp_first - $cp_rest; do
    if [ "$PORT_KEY" = - ]; then
      CP_FIXED_PASS=''
      continue
    fi
    cp_port=$(port_get "$PORT_KEY")
    cp_label=$(port_label "$PORT_KEY")
    valid_port "$cp_port" || die "Not a port for $cp_label: $cp_port" 10
    free_port "$cp_port" && continue
    if [ "$ACCESS" = public ] && { [ "$PORT_KEY" = HTTP_PORT ] || [ "$PORT_KEY" = HTTPS_PORT ]; }; then
      port_claimed "$cp_port" "$PORT_KEY" && die "Port $cp_port is set for two services — HTTPS for a domain needs 80 and 443." 10
      if ! can_ask; then
        cp_problems="$cp_problems
  $cp_port ($cp_label) — a domain with HTTPS needs it: stop what uses it ($(port_owner_hint "$cp_port"))"
        continue
      fi
      while port_busy "$cp_port"; do
        warn "Port $cp_port is in use. A domain with HTTPS needs ports 80 and 443."
        say "  See what uses it: ${C_BOLD}$(port_owner_hint "$cp_port")${C_RESET} — stop it, then check again."
        confirm_yes "Check again?" || die "Cancelled — nothing was changed." 1
        BUSY_PORTS=$(busy_ports | without_own_ports)
      done
      continue
    fi
    if port_fixed "$PORT_KEY"; then
      if ! can_ask; then
        cp_problems="$cp_problems
  $cp_port ($cp_label) — $(port_option "$PORT_KEY")"
        continue
      fi
      if port_claimed "$cp_port" "$PORT_KEY"; then
        warn "Port $cp_port is set for two Barynt services."
      else
        warn "Port $cp_port ($cp_label) is already in use on this machine."
      fi
      cp_new=''
      ask_valid cp_new "Another port for $cp_label" "$(next_free_port "$cp_port" "$PORT_KEY")" free_port "Not a free port"
      port_set "$PORT_KEY" "$cp_new"
      continue
    fi
    cp_new=$(next_free_port "$cp_port" "$PORT_KEY")
    [ -n "$cp_new" ] || die "No free port left for $cp_label." 18
    port_set "$PORT_KEY" "$cp_new"
    PORTS_MOVED="$PORTS_MOVED, $cp_label $cp_new (instead of $cp_port)"
  done
  CP_FIXED_PASS=''
  PORTS_MOVED=${PORTS_MOVED#, }
  [ -z "$cp_problems" ] || die "Ports already in use:$cp_problems
Free them, or pick others — nothing was changed." 18
}

# How to move a port without the wizard.
port_option() {
  case "$1" in
    APP_PORT) printf -- 'pick another with --port N' ;;
    S3_PORT) printf -- 'pick another with --s3-port N' ;;
    *) printf -- 'pick another with --env %s=N' "$1" ;;
  esac
}

# resolve_host NAME — its first address, by whatever resolver is there.
resolve_host() {
  (getent hosts "$1" 2>/dev/null || host "$1" 2>/dev/null || nslookup "$1" 2>/dev/null) |
    awk '/^[0-9a-f:.]+ / { print $1; exit } /has (IPv6 )?address/ { print $NF; exit } /^Address: / { a = $2 } END { if (a) print a }'
}

# This machine's own addresses, IPv4 and global IPv6, one per line.
local_addresses() {
  {
    hostname -I 2>/dev/null | tr ' ' '\n'
    ip -o addr show scope global 2>/dev/null | awk '{ sub(/\/.*/, "", $4); print $4 }'
    ifconfig 2>/dev/null | awk '/inet6? / { sub(/addr:/, "", $2); sub(/%.*/, "", $2); print $2 }'
  } | grep -E '^[0-9a-fA-F:.]+$' | grep -v -e '^127\.' -e '^::1$' -e '^fe80:' | sort -u
}

# The address other devices most likely reach this machine on: the source
# address of the default route (no packet is sent), else the first one.
lan_address() {
  la_ip=$(ip -4 route get 1.1.1.1 2>/dev/null | awk '{ for (i = 1; i < NF; i++) if ($i == "src") { print $(i + 1); exit } }')
  [ -n "$la_ip" ] || la_ip=$(ipconfig getifaddr en0 2>/dev/null || true)
  [ -n "$la_ip" ] || la_ip=$(local_addresses | grep -v ':' | head -n 1)
  printf '%s' "$la_ip"
}

# check_dns NAME — does NAME point at this server? Behind NAT the public
# address isn't one of ours, so a mismatch is a hint, not an error.
check_dns() {
  cd_addr=$(resolve_host "$1")
  if [ -z "$cd_addr" ]; then
    warn "DNS: $1 doesn't resolve yet — create an A (or AAAA) record pointing at this server."
    return 1
  fi
  if local_addresses | grep -qix "$cd_addr"; then
    ok "DNS: $1 → $cd_addr (this server)"
  else
    warn "DNS: $1 → $cd_addr, not an address of this machine. Fine behind a router with port forwarding; otherwise fix the record."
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

# ─── Wizard: access, administrator, email, summary ───────────────────────────

# Where Barynt is most likely opened from: over SSH, or on a Linux box
# without a desktop, that's a server for other devices; otherwise this
# computer.
default_access() {
  if [ -n "${SSH_CONNECTION-}${SSH_TTY-}" ]; then
    printf lan
  elif [ "$OS" = linux ] && [ -z "${DISPLAY-}${WAYLAND_DISPLAY-}" ]; then
    printf lan
  else
    printf local
  fi
}

# The address to suggest for LAN access: <hostname>.local where mDNS answers
# for it (avahi), otherwise this machine's address — a bare host name often
# doesn't resolve on the other devices.
default_lan_host() {
  if [ -S /run/avahi-daemon/socket ] || [ -S /var/run/avahi-daemon/socket ] || [ "$OS" = macos ]; then
    dl_name=$(hostname 2>/dev/null | sed 's/\..*//')
    if valid_hostname "$dl_name"; then
      printf '%s.local' "$dl_name"
      return 0
    fi
  fi
  lan_address
}

# resolve_access — the access mode from flags when the wizard didn't ask:
# a domain means public, a host means LAN, neither means this machine only.
# Contradicting flags stop here instead of producing a half-public setup.
resolve_access() {
  DOMAIN=$(printf '%s' "$DOMAIN" | sed 's#^https\{0,1\}://##; s#/.*$##' | tr '[:upper:]' '[:lower:]')
  FILES_DOMAIN=$(printf '%s' "$FILES_DOMAIN" | sed 's#^https\{0,1\}://##; s#/.*$##' | tr '[:upper:]' '[:lower:]')
  OPT_HOST=$(printf '%s' "$OPT_HOST" | sed 's#^https\{0,1\}://##; s#[:/].*$##')
  if [ -z "$ACCESS" ]; then
    if [ -n "$DOMAIN" ]; then ACCESS=public
    elif [ -n "$OPT_HOST" ]; then ACCESS=lan
    else ACCESS=local; fi
  fi
  valid_access "$ACCESS" || die "Unknown access mode: $ACCESS (public, lan or local)." 10
  case "$ACCESS" in
    public) [ -z "$OPT_HOST" ] || die "--host is for network access (--access lan), not with a domain." 10 ;;
    *) [ -z "$DOMAIN$FILES_DOMAIN" ] || die "--domain means public access; it doesn't go with --access $ACCESS." 10 ;;
  esac
  # Taken over once: a port the wizard moves later must stay moved.
  if [ -n "$OPT_PORT" ]; then port_set APP_PORT "$OPT_PORT" && PORTS_FIXED="$PORTS_FIXED APP_PORT"; fi
  if [ -n "$OPT_S3_PORT" ]; then port_set S3_PORT "$OPT_S3_PORT" && PORTS_FIXED="$PORTS_FIXED S3_PORT"; fi
  OPT_PORT='' OPT_S3_PORT=''
  if [ "$ACCESS" = public ]; then
    { [ "$(port_get HTTP_PORT)" = 80 ] && [ "$(port_get HTTPS_PORT)" = 443 ]; } ||
      die "A domain with HTTPS needs ports 80 and 443 — leave HTTP_PORT and HTTPS_PORT alone, or use --access lan." 10
  fi
  return 0
}

# check_domains — both names valid and not the same one: Caddy serves the
# app and the file storage as two sites, one per name.
check_domains() {
  valid_domain "$DOMAIN" || die "Not a domain: ${DOMAIN:-(empty)}" 10
  [ -n "$FILES_DOMAIN" ] || FILES_DOMAIN="files.$DOMAIN"
  valid_domain "$FILES_DOMAIN" || die "Not a domain for files: $FILES_DOMAIN" 10
  [ "$FILES_DOMAIN" != "$DOMAIN" ] || die "The files domain must differ from $DOMAIN (e.g. files.$DOMAIN)." 10
}

configure_access() {
  if [ -z "$ACCESS$DOMAIN$OPT_HOST" ] && can_ask; then
    say ""
    choose ACCESS "Where will you open Barynt?" "$(default_access)" \
      "local|On this computer only" \
      "lan|From other devices in my network — a home server, NAS or office machine" \
      "public|From the internet, with my own domain and HTTPS"
  fi
  resolve_access
  case "$ACCESS" in
    public)
      if can_ask && [ -z "$DOMAIN" ]; then
        ask_valid DOMAIN "Domain, e.g. issues.example.com" "" valid_domain "Not a domain"
        DOMAIN=$(printf '%s' "$DOMAIN" | tr '[:upper:]' '[:lower:]')
      fi
      [ -n "$DOMAIN" ] || die "Public access needs a domain (--domain)." 10
      check_domains
      if can_ask; then
        say "  ${C_DIM}Uploaded files get a name of their own: $FILES_DOMAIN. Both names must point at this server.${C_RESET}"
        check_dns "$DOMAIN" || true
        check_dns "$FILES_DOMAIN" || true
      fi
      ;;
    lan)
      if [ -z "$OPT_HOST" ]; then
        if can_ask; then
          say "  ${C_DIM}The address your other devices will type. This machine is $(lan_address); a name like nas.local works where your network knows it.${C_RESET}"
          ask_valid OPT_HOST "Address" "$(default_lan_host)" valid_lan_host "Not a host name or IPv4 address"
        else
          OPT_HOST=$(default_lan_host)
        fi
      fi
      valid_lan_host "$OPT_HOST" || die "Not a host name or IPv4 address: ${OPT_HOST:-(empty)}" 10
      ;;
  esac
  check_ports
}

# configure_admin — the address of the first account. The installer creates
# it right after the first start and prints a sign-in link for it (BARY-270):
# nobody else gets to claim the administrator, and no passkey (HTTPS) or
# email is needed for the first sign-in.
configure_admin() {
  if [ -n "$ADMIN_EMAIL" ]; then
    valid_email "$ADMIN_EMAIL" || die "Not an email address: $ADMIN_EMAIL" 10
    return 0
  fi
  can_ask || return 0
  say ""
  say "${C_DIM}You'll run this server. Your account is created for this address, and you get a sign-in link for it at the end.${C_RESET}"
  ask_valid ADMIN_EMAIL "Your email address" "" valid_email "Not an email address"
}

# The email settings, in lower-case so they never mix with an SMTP_* in the
# environment (a local Mailpit for `bun run dev`, say). Set by flags, by the
# wizard, or by `barynt config` from the installation's .env.

# ask_smtp — asks for every SMTP setting, the current values as defaults.
ask_smtp() {
  ask_valid smtp_host "SMTP server, e.g. smtp.example.com" "$smtp_host" valid_hostname "Not a host name"
  ask_valid smtp_port "Port (587 STARTTLS, 465 TLS)" "${smtp_port:-587}" valid_port "Not a port (1–65535)"
  ask smtp_user "User name (empty: none)" "$smtp_user"
  if [ -n "$smtp_user" ]; then
    ask_secret smtp_pass "Password$([ -z "$smtp_pass" ] || printf ' (Enter keeps the current one)')"
  fi
  as_from=$smtp_from
  if [ -z "$as_from" ]; then
    if valid_email "$smtp_user"; then as_from="Barynt <$smtp_user>"
    elif [ -n "$DOMAIN" ]; then as_from="Barynt <noreply@$DOMAIN>"; fi
  fi
  ask_valid smtp_from "Sender, e.g. Barynt <barynt@example.com>" "$as_from" valid_sender "Needs an email address"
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
# With a user name TLS is required (465: from the start, else STARTTLS): a
# password never goes over a plain connection. Without one — a relay in
# your own network — plain SMTP is allowed. The password goes in a curl
# config file, never on the command line.
send_test_mail() {
  stm_from=$(mail_address "${smtp_from:-$smtp_user}")
  valid_email "$stm_from" || {
    warn "The sender has no email address in it: ${smtp_from:-(empty)}"
    return 1
  }
  if [ "${smtp_port:-587}" = 465 ]; then stm_url="smtps://$smtp_host:465"; else stm_url="smtp://$smtp_host:${smtp_port:-587}"; fi
  stm_tls='--ssl'
  if [ -n "$smtp_user" ] || [ "${smtp_port:-587}" = 465 ]; then stm_tls='--ssl-reqd'; fi
  if [ "$DRY_RUN" = 1 ]; then
    run curl "$stm_tls" --url "$stm_url" --mail-from "$stm_from" --mail-rcpt "$1"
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
  if stm_error=$(curl -sS --max-time 30 "$stm_tls" -K "$stm_conf" --url "$stm_url" \
    --mail-from "$stm_from" --mail-rcpt "$1" -T "$stm_mail" 2>&1); then
    rm -f "$stm_conf"
    ok "Test mail sent to $1 — check the inbox (and the spam folder)."
  else
    rm -f "$stm_conf"
    warn "Test mail failed: $stm_error"
    return 1
  fi
}

# configure_smtp [asked] — optional in the wizard; with --smtp-host it's set
# by flags. "asked": the caller already asked whether to set it up. Sets
# SMTP_STATUS: off, tested, untested.
configure_smtp() {
  SMTP_STATUS=off
  if [ -n "$SMTP_TEST_TO" ] && [ -z "$smtp_host" ] && ! can_ask; then
    die "--smtp-test needs --smtp-host: there's no email server to send through." 10
  fi
  if [ -z "$smtp_host" ] && [ "${1-}" != asked ]; then
    can_ask || return 0
    say ""
    say "${C_DIM}Optional. Your own sign-in link is shown at the end either way; email is for invitations,${C_RESET}"
    say "${C_DIM}notifications and magic links to others.${C_RESET}"
    confirm "Set up email now?" || return 0
  fi
  while :; do
    if can_ask; then
      ask_smtp
    else
      valid_hostname "$smtp_host" || die "Not an SMTP host: $smtp_host" 10
      valid_port "${smtp_port:-587}" || die "Not an SMTP port: $smtp_port" 10
      [ -z "$smtp_from" ] || valid_sender "$smtp_from" || die "Not a sender address: $smtp_from" 10
    fi
    if ! can_ask; then
      SMTP_STATUS=untested
      [ -n "$SMTP_TEST_TO" ] || return 0
      valid_email "$SMTP_TEST_TO" || die "Not an email address for --smtp-test: $SMTP_TEST_TO" 10
      send_test_mail "$SMTP_TEST_TO" || die "The test mail didn't go out — check the SMTP settings. Nothing was changed." 20
      SMTP_STATUS=tested
      return 0
    fi
    stm_to=''
    ask_valid stm_to "Send a test mail to (- skips it)" "${SMTP_TEST_TO:-$ADMIN_EMAIL}" valid_test_mail_to "Not an email address"
    if [ "$stm_to" = - ] || [ -z "$stm_to" ]; then
      SMTP_STATUS=untested
      return 0
    fi
    if send_test_mail "$stm_to"; then
      SMTP_STATUS=tested
      return 0
    fi
    sm_next=''
    choose sm_next "What now?" retry \
      "retry|Change the settings and try again" \
      "skip|Continue without email (set it up later: barynt config)" \
      "keep|Keep these settings anyway"
    case "$sm_next" in
      skip)
        smtp_host='' smtp_port='' smtp_user='' smtp_pass='' smtp_from=''
        SMTP_STATUS=off
        return 0
        ;;
      keep)
        SMTP_STATUS=untested
        return 0
        ;;
    esac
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

# Who reaches the address, in words.
access_reach() {
  case "$1" in
    public) printf 'anyone on the internet' ;;
    lan) printf 'devices in your network' ;;
    *) printf 'this computer only' ;;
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
  elif [ ! -w "$DIR" ]; then
    ss_steps="$ss_steps, take over $DIR"
  fi
  [ "$INSTALL_DOCKER" != 1 ] || ss_steps="$ss_steps, install Docker"
  [ "$DOCKER" != "sudo docker" ] || ss_steps="$ss_steps, run docker"
  # The link is optional: without a way to get root (no terminal, no
  # passwordless sudo) install_cli uses $DIR/barynt instead of stopping.
  if [ ! -w "$BIN_DIR" ] && [ "$(cli_link)" != other ] && can_link; then
    ss_steps="$ss_steps, link $BIN_DIR/barynt"
  fi
  printf '%s' "${ss_steps#, }"
}

# summary_row LABEL TEXT — one aligned line of the summary.
summary_row() {
  printf '  %-13s %s\n' "$1" "$2"
}

print_summary() {
  say ""
  say "${C_BOLD}Summary${C_RESET}"
  summary_row "Address" "${C_BOLD}$(planned_url)${C_RESET} ${C_DIM}— $(access_reach "$ACCESS")${C_RESET}"
  summary_row "Files" "$(planned_files_url)"
  if [ -n "$ADMIN_EMAIL" ]; then
    summary_row "Administrator" "$ADMIN_EMAIL ${C_DIM}— sign-in link shown at the end, no email needed${C_RESET}"
  else
    summary_row "Administrator" "create after installation with $CLI login-link you@example.com"
  fi
  case "$SMTP_STATUS" in
    tested) summary_row "Email" "$smtp_host, from $smtp_from ${C_DIM}(test mail sent)${C_RESET}" ;;
    untested) summary_row "Email" "$smtp_host, from ${smtp_from:-$smtp_user} ${C_DIM}(not tested)${C_RESET}" ;;
    *) summary_row "Email" "off ${C_DIM}— set it up later with: barynt config${C_RESET}" ;;
  esac
  [ -z "$PORTS_MOVED" ] || summary_row "Ports" "taken, so moved: $PORTS_MOVED"
  summary_row "Version" "$VERSION ${C_DIM}($CHANNEL channel) in $DIR${C_RESET}"
  ps_sudo=$(sudo_steps)
  [ -z "$ps_sudo" ] || summary_row "With sudo" "$ps_sudo"
  say ""
}

# ─── Install ─────────────────────────────────────────────────────────────────

# project_in_use NAME — prints where another installation runs as NAME
# (its directory), or "volumes" when only its data volumes are left. Empty
# when NAME is free (or for this very directory).
project_in_use() {
  [ -n "$DOCKER" ] || return 0
  pu_dir=$(dk ps -a --filter "label=com.docker.compose.project=$1" \
    --format '{{.Label "com.docker.compose.project.working_dir"}}' 2>/dev/null | head -n 1)
  if [ -n "$pu_dir" ]; then
    [ "$pu_dir" = "$DIR" ] || printf '%s' "$pu_dir"
    return 0
  fi
  if [ -n "$(dk volume ls -q --filter "label=com.docker.compose.project=$1" 2>/dev/null)" ]; then
    printf volumes
  fi
}

check_project() {
  cp_where=$(project_in_use "$PROJECT_NAME")
  case "$cp_where" in
    '') return 0 ;;
    volumes)
      die "Docker volumes of an earlier Barynt installation (project \"$PROJECT_NAME\") are still there; a new install would start on that old data with new passwords. Remove them (docker volume ls --filter label=com.docker.compose.project=$PROJECT_NAME), or install under another name: --env COMPOSE_PROJECT_NAME=barynt2" 12
      ;;
    *)
      die "Barynt is already running from $cp_where (project \"$PROJECT_NAME\"). Manage that one with barynt there, or install a second one under another name: --env COMPOSE_PROJECT_NAME=barynt2" 12
      ;;
  esac
}

# is_installation DIR — a Barynt installation, not just any folder with a
# .env and a compose file.
is_installation() {
  [ -f "$1/.env" ] && [ -f "$1/docker-compose.yml" ] &&
    { grep -q '^BARYNT_VERSION=' "$1/.env" || [ -f "$1/barynt" ]; }
}

cmd_install() {
  detect_platform
  [ "$OS" = macos ] && warn "macOS is supported for trying Barynt out, not for production."
  has curl || die "curl is required." 10
  if can_ask; then
    say ""
    say "${C_BOLD}Barynt installer${C_RESET} ${C_DIM}· a few questions; nothing changes until you confirm.${C_RESET}"
  fi

  # 1. Checks. Docker is only looked for here; installing it waits for the
  #    summary, like every other change.
  say ""
  plan_docker
  resolve_dir
  valid_dir "$DIR" || die "Not an absolute directory: $DIR (e.g. --dir /opt/barynt)" 10

  if is_installation "$DIR"; then
    installed=$(env_get BARYNT_VERSION)
    if [ -n "$VERSION" ] && [ -n "$installed" ] && [ "$VERSION" != "$installed" ]; then
      die "Barynt $installed is already installed in $DIR. Change versions with: barynt upgrade --version $VERSION" 10
    fi
    info "Barynt ${installed:-} is already installed in $DIR."
    if can_ask; then
      say "  ${C_DIM}Going on puts its files back in place and starts it; data and settings stay. Updates: barynt upgrade.${C_RESET}"
      confirm_yes "Go on?" || die "Cancelled — nothing was changed." 1
    fi
    VERSION=${installed:-$VERSION}
    ensure_docker
    ensure_project_name
    resolve_channel
    [ -n "$SOURCE" ] || valid_version "$VERSION" || die "Not a version: $VERSION (expected e.g. 1.0.0 or 1.1.0-beta.1)." 10
    IMAGE=$(image_for "$VERSION" "$IMAGE")
    install_files
    return 0
  fi
  if [ -d "$DIR" ] && [ -n "$(ls -A "$DIR" 2>/dev/null)" ]; then
    die "$DIR isn't empty and isn't a Barynt installation — pick a new or empty directory with --dir." 12
  fi
  check_project

  check_memory || true
  check_disk "$DIR" || true

  # 2. The version: stable unless --beta/--channel says otherwise.
  resolve_channel
  if [ -z "$VERSION" ]; then
    VERSION=$(latest_version "$CHANNEL")
  fi
  [ -n "$SOURCE" ] || valid_version "$VERSION" || die "Not a version: $VERSION (expected e.g. 1.0.0 or 1.1.0-beta.1)." 10
  IMAGE=$(image_for "$VERSION" "$IMAGE")
  is_prerelease "$VERSION" && warn "$VERSION is a beta — for trying out what's coming, not for data you can't lose."

  # 3. The three decisions: where, who, email.
  configure_access
  configure_admin
  configure_smtp

  # 4. Summary — the last moment to back out.
  ps_needs=$(sudo_steps)
  if [ -n "$ps_needs" ] && ! can_ask && [ "$DRY_RUN" = 0 ] && ! sudo -n true 2>/dev/null; then
    die "Installing needs root for: $ps_needs. Run as root or with passwordless sudo, or pick a directory you can write with --dir." 16
  fi
  print_summary
  if can_ask; then
    confirm_yes "Install?" || die "Cancelled — nothing was changed." 1
  fi

  # 5. Install.
  ensure_docker
  say "${C_BOLD}Barynt $VERSION${C_RESET} ${C_DIM}· $OS $ARCH · $(dk --version 2>/dev/null | sed 's/,.*//') · $DIR${C_RESET}"
  if [ ! -d "$DIR" ]; then
    if [ "$DRY_RUN" = 1 ]; then
      run mkdir -p "$DIR"
    elif mkdir -p "$DIR" 2>/dev/null; then :; else
      as_root mkdir -p "$DIR"
      as_root chown "$(id -u):$(id -g)" "$DIR"
    fi
  elif [ ! -w "$DIR" ] && [ "$DRY_RUN" = 0 ]; then
    as_root chown "$(id -u):$(id -g)" "$DIR"
  fi
  [ -w "$DIR" ] || [ "$DRY_RUN" = 1 ] || die "Can't write to $DIR. Pick another one with --dir." 12
  install_files write_env
}

# install_files [write_env] — download, (first time: configuration,) CLI,
# images, start, health — the part that changes the system.
install_files() {
  fetch_release "$VERSION" "$DIR"
  if [ "${1-}" = write_env ] && [ -n "$ADMIN_EMAIL" ] && [ "$DRY_RUN" = 0 ]; then
    (umask 077; echo "$ADMIN_EMAIL" >"$DIR/.admin-pending")
  fi
  [ "${1-}" != write_env ] || write_env
  install_cli

  if [ "$NO_START" = 1 ]; then
    ok "Installed, not started (--no-start). Start it with: $CLI start"
    [ -z "$ADMIN_EMAIL" ] || say "  Then sign in with a link: $CLI login-link $ADMIN_EMAIL"
    return 0
  fi
  info "Pulling images …"
  run compose pull --quiet --ignore-pull-failures
  if [ -f "$DIR/.admin-pending" ] || { [ "${1-}" = write_env ] && [ -n "$ADMIN_EMAIL" ]; }; then
    if [ -f "$DIR/.admin-pending" ]; then ADMIN_EMAIL=$(cat "$DIR/.admin-pending"); fi
    claim_admin
  else
    run compose up -d --remove-orphans
    wait_healthy
  fi
  if [ "$DRY_RUN" = 1 ]; then
    ok "Dry run finished — nothing was changed."
    return 0
  fi
  print_done "${1-}"
}

# claim_admin — the first start of a new install with --admin-email. On an
# empty instance the first account becomes the administrator, so nobody may
# reach Barynt before the installer has created that account: Barynt starts
# on 127.0.0.1 only and without Caddy, the account and its sign-in link are
# made, and only then does everything start the way .env says. Sets
# ADMIN_LINK, or ADMIN_LINK_STATUS (1 failed, 3 version without links,
# 4 the account exists but isn't the administrator).
claim_admin() {
  ADMIN_LINK='' ADMIN_LINK_STATUS=0
  FIRST_START_BIND=127.0.0.1
  run compose up -d --remove-orphans app
  if [ "$DRY_RUN" = 0 ]; then
    wait_healthy
    if request_login_link "$ADMIN_EMAIL" 1440; then
      ADMIN_LINK=$LINK_URL
      [ "$LINK_ADMIN" = true ] || ADMIN_LINK_STATUS=4
    else
      ADMIN_LINK_STATUS=$?
    fi
  fi
  if [ "$DRY_RUN" = 0 ]; then
    [ "$ADMIN_LINK_STATUS" = 0 ] && [ -n "$ADMIN_LINK" ] || die "Admin setup failed ($ADMIN_LINK_STATUS). App remains private. Check image and account, then retry: $DIR/barynt start" 17
    rm -f "$DIR/.admin-pending"
  fi
  FIRST_START_BIND=''
  run compose up -d --remove-orphans
  [ "$DRY_RUN" = 1 ] || wait_healthy "Starting everything …"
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

# env_line KEY VALUE — one .env line, quoted the way Compose reads it back
# unchanged (see env_quote).
env_line() {
  # Not inline in printf: a die inside "$(…)" there would be swallowed and
  # leave KEY= empty.
  el_value=$(env_quote "$2") || exit $?
  printf '%s=%s\n' "$1" "$el_value"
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
  (
    umask 077
    {
      printf '# Barynt — written by the installer on %s.\n' "$(date -u +%Y-%m-%d)"
      printf '# Change settings with "barynt config", then they take effect right away.\n'
      printf '# Every other option (sign-in providers, SMTP, external database/S3, …) is\n'
      printf '# explained in example.env next to this file.\n\n'
      env_line BARYNT_VERSION "$VERSION"
      printf '# The Compose project: container and volume names start with it. Not the\n# "orbit" of a barynt-web checkout, so both can run on one host.\n'
      env_line COMPOSE_PROJECT_NAME "$PROJECT_NAME"
      printf '# stable: releases only · beta: pre-releases too (barynt channel beta|stable)\n'
      env_line BARYNT_CHANNEL "${CHANNEL:-stable}"
      printf '# Who reaches it: public (domain, HTTPS) · lan (your network) · local\n'
      env_line BARYNT_ACCESS "$ACCESS"
      env_line DOMAIN "$DOMAIN"
      env_line FILES_DOMAIN "$FILES_DOMAIN"
      env_line AUTH_URL "$auth_url"
      env_line COMPOSE_S3_PUBLIC_ENDPOINT "$s3_public"
      printf '\n# Generated — keep them secret. POSTGRES_PASSWORD can'"'"'t be changed here\n# after the first start: the database was created with it.\n'
      printf 'AUTH_SECRET="%s"\n' "$(random_hex)"
      printf 'POSTGRES_PASSWORD="%s"\n' "$(random_hex)"
      env_line S3_ACCESS_KEY_ID barynt
      env_line S3_SECRET_ACCESS_KEY "$(random_hex)"
      [ -z "$IMAGE" ] || env_line BARYNT_IMAGE "$IMAGE"
      case "$ACCESS" in
        lan)
          printf '\n# Reachable from the network, not only from this machine. Caddy (only\n# needed for a domain) stays on this machine.\n'
          env_line APP_BIND 0.0.0.0
          env_line S3_BIND 0.0.0.0
          env_line PROXY_BIND 127.0.0.1:
          ;;
        local)
          printf '\n# Caddy is only needed for a domain: kept on this machine.\n'
          env_line PROXY_BIND 127.0.0.1:
          ;;
      esac
      we_ports=''
      for we_key in $PORT_KEYS; do
        [ "$(port_get "$we_key")" = "$(port_default "$we_key")" ] || we_ports="$we_ports$(env_line "$we_key" "$(port_get "$we_key")")
"
      done
      [ -z "$we_ports" ] || printf '\n# Ports moved off their defaults (taken, or chosen).\n%s' "$we_ports"
    } >"$DIR/.env"
  )
  chmod 600 "$DIR/.env"
  [ -z "$smtp_host" ] || apply_smtp
  if [ -n "$EXTRA_ENV" ]; then
    printf '%s\n' "$EXTRA_ENV" | while IFS= read -r we_pair; do
      [ -z "$we_pair" ] || env_set "${we_pair%%=*}" "${we_pair#*=}"
    done
  fi
  ok "Configuration written, secrets generated (.env, readable only by you)"
}

# public_ready — for a domain: does https://DOMAIN answer from here? Caddy
# fetches the certificate on the first requests; give it a minute.
public_ready() {
  pr_waited=0
  while [ "$pr_waited" -lt 60 ]; do
    curl -fsS --max-time 5 "https://$1/api/health" >/dev/null 2>&1 && return 0
    sleep 5
    pr_waited=$((pr_waited + 5))
  done
  return 1
}

# print_done [write_env] — the closing words; "write_env" (a fresh install)
# adds the administrator's sign-in link (made by claim_admin).
print_done() {
  pd_fresh=${1-}
  url=$(public_url)
  access=$(install_access)
  pd_link=${ADMIN_LINK-} pd_link_status=${ADMIN_LINK_STATUS:-0}
  # A resumed first start also issued a new administrator link.
  if [ -n "$pd_link" ]; then pd_fresh=write_env; fi

  say ""
  say "${C_GREEN}${C_BOLD}Barynt is running.${C_RESET}"
  say ""
  say "  Address  ${C_BOLD}$url${C_RESET} ${C_DIM}— $(access_reach "$access")${C_RESET}"
  if [ "$access" = public ]; then
    if public_ready "$(env_get DOMAIN)"; then
      ok "HTTPS works: $url"
    else
      warn "$url doesn't answer from here yet. Usually DNS or the firewall:"
      say "    • $(env_get DOMAIN) and $(env_get FILES_DOMAIN) must point at this server (A/AAAA records)"
      say "    • ports 80 and 443 must be open to the internet"
      say "  ${C_DIM}It starts working by itself once they are. Check with: $CLI doctor${C_RESET}"
    fi
  fi
  say ""
  if [ "$pd_fresh" != write_env ]; then
    :
  elif [ -n "$pd_link" ] && [ "$pd_link_status" = 4 ]; then
    warn "$ADMIN_EMAIL already had an account here, and it isn't the administrator."
    say "  Its sign-in link (once, within 24 hours): $pd_link"
    say "  ${C_DIM}Someone else was first — check who in the admin area, or reinstall into an empty directory.${C_RESET}"
  elif [ -n "$pd_link" ]; then
    say "  ${C_BOLD}Sign in as administrator${C_RESET} — open this link (once, within 24 hours):"
    say ""
    say "    $pd_link"
    say ""
    say "  ${C_DIM}Lost it? $CLI login-link $ADMIN_EMAIL makes a new one.${C_RESET}"
  elif [ -n "$ADMIN_EMAIL" ] && [ "$pd_link_status" = 1 ]; then
    warn "No sign-in link: $LINK_ERROR"
    say "  Try again with: $CLI login-link $ADMIN_EMAIL"
  else
    say "  On a new server, create the administrator from the server shell."
    if [ "$pd_link_status" != 3 ]; then
      say "  ${C_DIM}Run: $CLI login-link you@example.com${C_RESET}"
    fi
  fi
  if [ "$pd_fresh" = write_env ] && [ "$access" = lan ] && [ -z "$(env_get SMTP_HOST)" ]; then
    say ""
    say "  ${C_DIM}Without HTTPS there are no passkeys, and without email no magic links. Others sign in with${C_RESET}"
    say "  ${C_DIM}links from $CLI login-link, until you set up email: $CLI config${C_RESET}"
  fi
  say ""
  say "  Next steps:"
  say "    $CLI status       ${C_DIM}is everything running?${C_RESET}"
  say "    $CLI backup       ${C_DIM}back up database, files and settings${C_RESET}"
  say "    $CLI config       ${C_DIM}change the address or set up email${C_RESET}"
  say "    $CLI help         ${C_DIM}every command${C_RESET}"
  say ""
}

cmd_start() {
  resolve_dir && require_installation && detect_docker_or_die
  if [ -f "$DIR/.admin-pending" ]; then
    ADMIN_EMAIL=$(cat "$DIR/.admin-pending")
    claim_admin
    [ "$DRY_RUN" = 1 ] || print_done
    return 0
  fi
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
    # Migrations only go forward: an upgrade without a whole backup has
    # nothing to go back to.
    [ "$BACKUP_COMPLETE" = yes ] || [ "$DRY_RUN" = 1 ] ||
      die "The backup is incomplete (missing:${BACKUP_MISSING}) — nothing was upgraded. Fix that, or upgrade with --no-backup if you have your own backup." 21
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
# storage_volume — the Docker volume of the bundled file storage: from the
# running container, or by its Compose labels while it's stopped. Empty
# when there's none.
storage_volume() {
  sv_volume=$(dk inspect "$(compose ps -aq rustfs 2>/dev/null | head -n 1)" \
    --format '{{range .Mounts}}{{if eq .Destination "/data"}}{{.Name}}{{end}}{{end}}' 2>/dev/null || true)
  if [ -z "$sv_volume" ]; then
    sv_project=$(env_get COMPOSE_PROJECT_NAME)
    sv_volume=$(dk volume ls -q --filter "label=com.docker.compose.project=${sv_project:-orbit}" \
      --filter label=com.docker.compose.volume=orbit-storage 2>/dev/null | head -n 1)
  fi
  printf '%s' "$sv_volume"
}

# cmd_backup — database, uploaded files and .env in one archive. Sets
# BACKUP_COMPLETE (yes/no) and BACKUP_MISSING; `barynt backup` then exits 21
# for an incomplete one, and `upgrade` refuses to go on with it (BARY-273).
cmd_backup() {
  resolve_dir && require_installation && detect_docker_or_die
  stamp=$(date -u +%Y%m%d-%H%M%S)
  name="barynt-$(env_get BARYNT_VERSION)-$stamp"
  out_dir=${OUTPUT:-$DIR/backups}
  work="$TMP/$name"
  BACKUP_COMPLETE=yes BACKUP_MISSING='' bk_skipped=''
  run mkdir -p "$out_dir" "$work"

  if [ -n "$(env_get COMPOSE_DATABASE_URL)" ]; then
    warn "External database (COMPOSE_DATABASE_URL) — back it up where it runs. Skipped."
    bk_skipped="$bk_skipped database(external)"
  else
    info "Dumping the database …"
    pg_user=$(env_get POSTGRES_USER) pg_db=$(env_get POSTGRES_DB)
    if [ "$DRY_RUN" = 1 ]; then
      run compose exec -T postgres pg_dump -U "${pg_user:-postgres}" -d "${pg_db:-IssueTracker}" -Fc "> $work/database.dump"
    else
      compose exec -T postgres pg_dump -U "${pg_user:-postgres}" -d "${pg_db:-IssueTracker}" -Fc >"$work/database.dump" ||
        die "Database dump failed. Is the postgres container running? ($CLI status)" 17
    fi
  fi

  if [ -n "$(env_get COMPOSE_S3_ENDPOINT)" ]; then
    warn "External S3 storage (COMPOSE_S3_ENDPOINT) — back it up where it runs. Skipped."
    bk_skipped="$bk_skipped files(external)"
  else
    info "Archiving uploaded files …"
    # From the volume itself, read-only: works whether the storage
    # container runs or not.
    volume=$(storage_volume)
    if [ -z "$volume" ]; then
      warn "No file storage volume found — uploaded files are NOT in this backup."
      BACKUP_COMPLETE=no BACKUP_MISSING="$BACKUP_MISSING uploaded files"
    elif ! run dk run --rm -v "$volume:/data:ro" -v "$work:/backup" alpine:3.20 tar czf /backup/files.tar.gz -C /data .; then
      rm -f "$work/files.tar.gz"
      warn "Archiving the uploaded files failed — they are NOT in this backup."
      BACKUP_COMPLETE=no BACKUP_MISSING="$BACKUP_MISSING uploaded files"
    fi
  fi

  run cp "$DIR/.env" "$work/env"
  if [ "$DRY_RUN" = 0 ]; then
    {
      printf 'version=%s\n' "$(env_get BARYNT_VERSION)"
      printf 'created=%s\n' "$stamp"
      printf 'complete=%s\n' "$BACKUP_COMPLETE"
      printf 'missing=%s\n' "${BACKUP_MISSING# }"
      printf 'skipped=%s\n' "${bk_skipped# }"
    } >"$work/manifest"
  fi
  if [ "$DRY_RUN" = 0 ]; then
    (
      umask 077
      partial=$(mktemp "$out_dir/.backup.XXXXXX")
      trap 'rm -f "$partial"' EXIT
      tar czf "$partial" -C "$TMP" "$name" && mv "$partial" "$out_dir/$name.tar.gz"
    ) || die "Could not write backup" 21
  fi
  if [ "$BACKUP_COMPLETE" = yes ]; then
    ok "Backup: $out_dir/$name.tar.gz"
  else
    warn "INCOMPLETE backup: $out_dir/$name.tar.gz — missing:${BACKUP_MISSING}"
  fi
  say "  ${C_DIM}It contains your secrets (.env) — store it somewhere safe, and keep a copy off this machine.${C_RESET}"
}

# `barynt backup` on its own: an incomplete backup is a failure (exit 21),
# so a cron job or script notices.
cmd_backup_only() {
  cmd_backup
  [ "$BACKUP_COMPLETE" = yes ] || exit 21
}

# backup_listing ARCHIVE — the archive's file list (tar -tzf), checked to
# be a Barynt backup. Sets BK_TOP (its directory) and BK_HAS_DB, BK_HAS_FILES,
# BK_HAS_ENV, BK_HAS_MANIFEST (yes/no). Nothing is extracted.
backup_listing() {
  bl_list=$(tar -tzf "$1" 2>/dev/null) || die "Can't read $1 — not a .tar.gz, or damaged." 10
  BK_TOP=$(printf '%s\n' "$bl_list" | sed -n 's|^\./||; s|/.*||; /^barynt-/p' | head -n 1)
  [ -n "$BK_TOP" ] || die "Not a Barynt backup: $1" 10
  bl_has() { if printf '%s\n' "$bl_list" | sed 's|^\./||' | grep -Fqx "$BK_TOP/$1"; then printf yes; else printf no; fi; }
  BK_HAS_DB=$(bl_has database.dump) BK_HAS_FILES=$(bl_has files.tar.gz)
  BK_HAS_ENV=$(bl_has env) BK_HAS_MANIFEST=$(bl_has manifest)
  [ "$BK_HAS_DB$BK_HAS_FILES$BK_HAS_ENV" != nonono ] || die "Not a Barynt backup (no database, files or .env in it): $1" 10
}

cmd_restore() {
  resolve_dir && require_installation && detect_docker_or_die
  archive=${1-}
  if [ -z "$archive" ] || [ ! -f "$archive" ]; then
    die "Usage: $CLI restore <backup.tar.gz>" 10
  fi
  # Checked before anything stops: a wrong file never takes Barynt down.
  backup_listing "$archive"
  say "  Backup $BK_TOP: database $BK_HAS_DB, uploaded files $BK_HAS_FILES, .env $BK_HAS_ENV"
  case "$BK_TOP" in *[!A-Za-z0-9._+-]*) die "Invalid backup directory" 10 ;; esac
  work=$(mktemp -d "$TMP/restore.XXXXXX")
  # Read only expected regular members. Never unpack arbitrary paths or links.
  for member in manifest database.dump files.tar.gz env; do
    [ "$(bl_has "$member")" = yes ] || continue
    path="$BK_TOP/$member"
    if ! printf '%s\n' "$bl_list" | grep -Fxq "$path"; then path="./$path"; fi
    kind=$(tar -tvzf "$archive" "$path" | cut -c1)
    [ "$kind" = "-" ] || die "Expected one regular $member" 10
    tar -xzOf "$archive" "$path" >"$work/$member" || die "Invalid $member" 10
  done
  if [ "$BK_HAS_MANIFEST" = yes ] && grep -qx 'complete=no' "$work/manifest"; then
    die "Incomplete backup. Restore a complete archive instead." 21
  fi
  if [ "$BK_HAS_FILES" = yes ]; then
    if ! gzip -t "$work/files.tar.gz" || ! tar tzf "$work/files.tar.gz" >/dev/null; then die "Invalid file archive" 10; fi
    volume=$(storage_volume)
    [ -n "$volume" ] || [ "$DRY_RUN" = 1 ] || die "No storage volume. Run $CLI start first." 17
  fi
  if [ "$BK_HAS_DB" = yes ] && [ "$DRY_RUN" = 0 ]; then
    compose exec -T postgres pg_restore -f /dev/null <"$work/database.dump" || die "Cannot read database dump" 10
  fi
  warn "This replaces the current database and uploaded files with the backup."
  [ "$DRY_RUN" = 1 ] || confirm "Restore $archive now?" || die "Cancelled." 0
  run compose stop app
  if [ "$BK_HAS_DB" = yes ]; then
    info "Restoring the database …"
    pg_user=$(env_get POSTGRES_USER) pg_db=$(env_get POSTGRES_DB)
    if [ "$DRY_RUN" = 1 ]; then
      run compose exec -T postgres pg_restore -U "${pg_user:-postgres}" -d "${pg_db:-IssueTracker}" --single-transaction --clean --if-exists --no-owner "< $work/database.dump"
    else
      compose exec -T postgres pg_restore -U "${pg_user:-postgres}" -d "${pg_db:-IssueTracker}" --single-transaction --clean --if-exists --no-owner <"$work/database.dump"
    fi
  fi
  if [ "$BK_HAS_FILES" = yes ]; then
    info "Restoring uploaded files …"
    run compose stop rustfs
    # shellcheck disable=SC2016
    run dk run --rm -v "$volume:/data" -v "$work:/backup:ro" alpine:3.20 sh -ec '
      stage=$(mktemp -d /data/.restore.XXXXXX)
      tar xzf /backup/files.tar.gz -C "$stage"
      for item in /data/* /data/.[!.]* /data/..?*; do
        [ "$item" = "$stage" ] || rm -rf "$item"
      done
      for item in "$stage"/* "$stage"/.[!.]* "$stage"/..?*; do
        if [ -e "$item" ] || [ -L "$item" ]; then mv "$item" /data/; fi
      done
      rmdir "$stage"'
  fi
  if [ "$BK_HAS_ENV" = yes ] && { [ "$DRY_RUN" = 1 ] || ! cmp -s "$work/env" "$DIR/.env"; }; then
    run cp "$work/env" "$DIR/.env.from-backup"
    [ "$DRY_RUN" = 1 ] || warn "The backup's .env differs from the current one — kept the current one, saved the backup's as .env.from-backup."
  fi
  run compose up -d
  wait_healthy
  if [ "$DRY_RUN" = 1 ]; then ok "Dry run finished — nothing was changed."; else ok "Restored from $archive"; fi
}

# load_ports — PORT_* from the installation's .env, as the stack runs now.
load_ports() {
  for lp_key in $PORT_KEYS; do
    lp_value=$(env_get "$lp_key")
    [ -z "$lp_value" ] || port_set "$lp_key" "$lp_value"
  done
}

# access_settings — every .env setting that follows from the access mode,
# one KEY=VALUE per line (ACCESS, DOMAIN, FILES_DOMAIN, OPT_HOST and the
# ports as resolved). An empty *_BIND means the default from
# docker-compose.yml: 127.0.0.1, and for PROXY_BIND every address.
access_settings() {
  printf 'BARYNT_ACCESS=%s\n' "$ACCESS"
  printf 'DOMAIN=%s\n' "$DOMAIN"
  printf 'FILES_DOMAIN=%s\n' "$FILES_DOMAIN"
  printf 'AUTH_URL=%s\n' "$(planned_url)"
  if [ -z "$(env_get COMPOSE_S3_ENDPOINT)" ]; then
    printf 'COMPOSE_S3_PUBLIC_ENDPOINT=%s\n' "$(planned_files_url)"
  fi
  case "$ACCESS" in
    public) printf 'APP_BIND=\nS3_BIND=\nPROXY_BIND=\n' ;;
    lan) printf 'APP_BIND=0.0.0.0\nS3_BIND=0.0.0.0\nPROXY_BIND=127.0.0.1:\n' ;;
    *) printf 'APP_BIND=\nS3_BIND=\nPROXY_BIND=127.0.0.1:\n' ;;
  esac
}

# passkey_note OLD NEW — a passkey belongs to the address it was made on.
passkey_note() {
  [ "$1" != "$2" ] || return 0
  warn "Passkeys belong to an address: the ones made on $1 won't work on $2."
  say "  ${C_DIM}Sign in with a link from $CLI login-link you@example.com, then add a new passkey.${C_RESET}"
}

# change_access — `barynt config` to another access mode (BARY-272): the
# same questions and checks as the install wizard, then every setting that
# depends on it at once — addresses, binds, Caddy's ports — so the .env
# never ends up half local, half public.
change_access() {
  ca_old_url=$(env_get AUTH_URL)
  load_ports
  OWN_PORTS=$(own_ports)
  # A domain needs 80/443 for Caddy, wherever they were moved to before.
  if [ "$ACCESS" = public ] || { [ -z "$ACCESS" ] && [ -n "$DOMAIN" ]; }; then
    port_set HTTP_PORT 80 && port_set HTTPS_PORT 443
  fi
  configure_access
  OWN_PORTS=''
  ca_url=$(planned_url)
  say ""
  say "${C_BOLD}New access${C_RESET}"
  summary_row "Address" "${C_BOLD}$ca_url${C_RESET} ${C_DIM}— $(access_reach "$ACCESS") (was $ca_old_url)${C_RESET}"
  if [ -z "$(env_get COMPOSE_S3_ENDPOINT)" ]; then summary_row "Files" "$(planned_files_url)"; else summary_row "Files" "$(env_get COMPOSE_S3_PUBLIC_ENDPOINT)"; fi
  [ -z "$PORTS_MOVED" ] || summary_row "Ports" "taken, so moved: $PORTS_MOVED"
  passkey_note "$ca_old_url" "$ca_url"
  if can_ask; then
    confirm_yes "Apply?" || die "Cancelled — nothing was changed." 1
  fi
  ca_settings=$(access_settings)
  if [ "$DRY_RUN" = 0 ]; then
    ca_dir=$DIR
    ca_stage=$(mktemp -d "$DIR/.access.XXXXXX")
    cp "$DIR/.env" "$ca_stage/previous"
    cp "$DIR/.env" "$ca_stage/.env"
    DIR=$ca_stage
  fi
  printf '%s\n' "$ca_settings" | while IFS= read -r ca_line; do
    env_set "${ca_line%%=*}" "${ca_line#*=}" || exit 12
  done
  for ca_key in $PORT_KEYS; do
    ca_value=$(port_get "$ca_key")
    if [ "$ca_value" != "$(port_default "$ca_key")" ] || [ -n "$(env_get "$ca_key")" ]; then
      env_set "$ca_key" "$ca_value"
    fi
  done
  if [ "$DRY_RUN" = 0 ]; then
    DIR=$ca_dir
    mv "$ca_stage/.env" "$DIR/.env" || die "Cannot apply access settings" 12
  fi
  CONFIG_ACCESS_CHANGED=1
}

cmd_config() {
  resolve_dir && require_installation && detect_docker_or_die
  CONFIG_ACCESS_CHANGED=0
  if [ -n "$ACCESS$DOMAIN$OPT_HOST" ]; then
    [ "$#" = 0 ] || die "Use access flags separately from KEY=VALUE settings" 10
    # barynt config --domain … / --host … / --access local: the switch
    # without questions.
    change_access
  elif [ $# -gt 0 ]; then
    for pair in "$@"; do
      case "$pair" in
        *=*) env_set "${pair%%=*}" "${pair#*=}" ;;
        *) die "Expected KEY=VALUE, got: $pair" 10 ;;
      esac
    done
  else
    can_ask || die "Without a terminal, pass settings directly: $CLI config KEY=VALUE … (or --domain, --host, --access)" 10
    cf_access=$(install_access)
    say ""
    choose ACCESS "Where will you open Barynt?" "$cf_access" \
      "local|On this computer only" \
      "lan|From other devices in my network — a home server, NAS or office machine" \
      "public|From the internet, with my own domain and HTTPS"
    if [ "$ACCESS" != "$cf_access" ]; then
      change_access
    else
      say "Press Enter to keep a value."
      # Set by `ask` (through eval) — declared here so they're never unset.
      new_domain='' new_files='' new_host=''
      cf_old_url=$(env_get AUTH_URL)
      case "$cf_access" in
        public)
          ask_valid new_domain "Domain" "$(env_get DOMAIN)" valid_domain "Not a domain"
          if [ "$new_domain" != "$(env_get DOMAIN)" ]; then
            DOMAIN=$new_domain FILES_DOMAIN=''
            ask_valid new_files "Domain for uploaded files" "files.$new_domain" valid_domain "Not a domain"
            FILES_DOMAIN=$new_files && check_domains
            env_set DOMAIN "$new_domain"
            env_set FILES_DOMAIN "$new_files"
            env_set AUTH_URL "https://$new_domain"
            env_set COMPOSE_S3_PUBLIC_ENDPOINT "https://$new_files"
          fi
          ;;
        lan)
          cf_host=$(env_get AUTH_URL | sed 's#^https\{0,1\}://##; s#[:/].*$##')
          ask_valid new_host "Address other devices use" "$cf_host" valid_lan_host "Not a host name or IPv4 address"
          if [ "$new_host" != "$cf_host" ]; then
            cf_app=$(env_get APP_PORT) cf_s3=$(env_get S3_PORT)
            env_set AUTH_URL "http://$new_host:${cf_app:-3000}"
            env_set COMPOSE_S3_PUBLIC_ENDPOINT "http://$new_host:${cf_s3:-9000}"
          fi
          ;;
      esac
      passkey_note "$cf_old_url" "$(env_get AUTH_URL)"
    fi
    if confirm "Set up email (SMTP) for invitations, magic links and notifications?"; then
      smtp_host=$(env_get SMTP_HOST) smtp_port=$(env_get SMTP_PORT) smtp_user=$(env_get SMTP_USER)
      smtp_pass=$(env_get SMTP_PASS) smtp_from=$(env_get SMTP_FROM)
      configure_smtp asked
      [ "$SMTP_STATUS" = off ] || apply_smtp
    fi
  fi
  info "Applying …"
  if [ "$CONFIG_ACCESS_CHANGED" = 1 ] && [ "$DRY_RUN" = 0 ]; then
    if ! compose up -d --remove-orphans || ! (wait_healthy); then
      mv "$ca_stage/previous" "$DIR/.env" || die "Recover settings from $ca_stage/previous" 12
      rmdir "$ca_stage"
      compose up -d --remove-orphans || die "Previous settings restored, check containers" 15
      die "Access change failed. Previous settings restored." 15
    fi
    rm -f "$ca_stage/previous"
    rmdir "$ca_stage"
  else
    run compose up -d --remove-orphans
    wait_healthy
  fi
  if [ "$CONFIG_ACCESS_CHANGED" = 1 ] && [ "$DRY_RUN" = 0 ]; then
    ok "Barynt answers on $(env_get AUTH_URL) — $(access_reach "$(install_access)")"
    if [ "$(install_access)" = public ] && ! public_ready "$(env_get DOMAIN)"; then
      warn "$(env_get AUTH_URL) doesn't answer from here yet — DNS for $(env_get DOMAIN) and $(env_get FILES_DOMAIN), and ports 80/443. Check with: $CLI doctor"
    fi
  fi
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
  else
    confirm "Stop and remove the Barynt containers? Data and configuration stay in $DIR." || die "Cancelled." 0
    run compose down --remove-orphans
  fi
  # Only our own link: on a machine with two installations the other one's
  # `barynt` stays.
  if [ "$(cli_link)" = ours ]; then
    if [ -w "$BIN_DIR" ]; then run rm -f "$BIN_DIR/barynt"; else as_root rm -f "$BIN_DIR/barynt"; fi
  fi
  if [ "$PURGE" = 1 ]; then remove_dir "$DIR"; fi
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
# A port is taken over by the port check (and may be asked about again
# there), the project name by the project check: neither goes through
# EXTRA_ENV, which is written last and would undo what the checks decided.
add_env() {
  printf '%s' "$1" | grep -Eq '^[A-Z_][A-Z0-9_]*=' || die "--env needs KEY=VALUE with an upper-case KEY, got: $1" 10
  case "$1" in *"
"* | *"$(printf '\r')"*) die "A setting can't contain a line break: ${1%%=*}" 10 ;; esac
  ae_key=${1%%=*} ae_value=${1#*=}
  case " $PORT_KEYS " in
    *" $ae_key "*)
      valid_port "$ae_value" || die "Not a port for $ae_key: $ae_value" 10
      port_set "$ae_key" "$ae_value"
      PORTS_FIXED="$PORTS_FIXED $ae_key"
      return 0
      ;;
  esac
  if [ "$ae_key" = COMPOSE_PROJECT_NAME ]; then
    printf '%s' "$ae_value" | grep -Eq '^[a-z0-9][a-z0-9_-]*$' ||
      die "A project name is lower-case letters, digits, - and _: $ae_value" 10
    PROJECT_NAME=$ae_value
    return 0
  fi
  EXTRA_ENV="$EXTRA_ENV
$1"
}

# ─── Sign-in links (BARY-270) ────────────────────────────────────────────────

# The request runs inside the app container: bun is there, AUTH_SECRET is in
# its environment, and the endpoint refuses anything that came through a
# proxy. Reads the address and lifetime from the environment, not the
# command line, so nothing typed ends up quoted into the script.
LOGIN_LINK_JS='
const { createHmac, randomBytes } = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const key = createHmac("sha256", process.env.AUTH_SECRET || "")
  .update("barynt-cli:login-link").digest("hex");
// The proof that this runs inside the container (lib/login-link.ts,
// consumeCliProof): a file only we can write, read and deleted by the app.
const dir = process.env.BARYNT_CLI_PROOF_DIR || path.join(os.tmpdir(), "barynt-cli");
fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
const stat = fs.lstatSync(dir);
if (!stat.isDirectory() || stat.uid !== process.getuid() || (stat.mode & 0o777) !== 0o700)
  throw new Error("Check CLI proof directory ownership and mode (0700): " + dir);
const name = randomBytes(16).toString("hex");
const secret = randomBytes(32).toString("hex");
const file = path.join(dir, name);
fs.writeFileSync(file, secret, { mode: 0o600, flag: "wx" });
let res;
try {
  res = await fetch("http://127.0.0.1:3000/api/internal/login-link", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-barynt-cli-key": key,
      "x-barynt-cli-proof": name + "." + secret,
    },
    body: JSON.stringify({
      email: process.env.BARYNT_LINK_EMAIL || process.argv[2],
      minutes: Number(process.env.BARYNT_LINK_MINUTES) || undefined,
    }),
  });
} finally {
  fs.rmSync(file, { force: true });
}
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
  case "$LINK_MINUTES" in
    '') ;;
    *[!0-9]*) die "--minutes needs a number (1–1440)" 10 ;;
    *) [ "$LINK_MINUTES" -ge 1 ] && [ "$LINK_MINUTES" -le 1440 ] || die "--minutes is 1 to 1440 (24 hours), got: $LINK_MINUTES" 10 ;;
  esac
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
  config [K=V …]     Change where it's opened (--domain, --host, --access) or
                     SMTP; interactive without arguments
  login-link EMAIL   One-time sign-in link for this account (creates it if
                     new; required for setup without --admin-email)
  doctor             Check Docker, memory, disk, DNS and health
  uninstall          Remove the containers (--purge: also all data)

Options:
  --dir DIR          Installation directory (default /opt/barynt, ~/barynt on macOS)
  --version X.Y.Z    Install or upgrade to this release instead of the newest
  --channel NAME     install/upgrade: stable (default) or beta, kept in .env
  --beta             Same as --channel beta
  --access MODE      install: public (domain, HTTPS), lan (host name/IP in
                     your network) or local (this machine only)
  --admin-email A    install: the administrator; a sign-in link for it is
                     printed at the end
  --domain NAME      Domain for HTTPS, e.g. issues.example.com (public)
  --files-domain N   Domain for uploaded files (default files.<domain>)
  --host NAME        Host name or IP other devices use (lan)
  --port N           Port for Barynt (default 3000; a taken default moves)
  --s3-port N        Port for file storage (default 9000)
  --env KEY=VALUE    install: extra .env setting, e.g. --env DB_PORT=5433,
                     --env COMPOSE_PROJECT_NAME=barynt2 for a second instance
  --smtp-host NAME   install: email server (also --smtp-port, --smtp-user,
                     --smtp-from; the password via BARYNT_SMTP_PASS)
  --smtp-test ADDR   install: send a test mail there (stops if it fails)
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
  ADMIN_EMAIL=${BARYNT_ADMIN_EMAIL-} PORTS_FIXED='' PORTS_MOVED='' SMTP_STATUS=off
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
      --admin-email) ADMIN_EMAIL=${2:?--admin-email needs an address}; shift ;;
      --admin-email=*) ADMIN_EMAIL=${1#*=} ;;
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
  [ -z "$DIR" ] || DIR=$(normalize_dir "$DIR")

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
    backup) cmd_backup_only ;;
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
