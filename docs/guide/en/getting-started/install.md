---
title: "Install"
description: "One command installs Barynt on a Linux server: a short wizard checks the machine, asks how Barynt will be reached, generates every secret and starts the stack."
sidebar:
  order: 4
  badge: New
---

## Requirements

- Linux on amd64 or arm64 (macOS works for trying it out)
- Docker with the Compose plugin. The installer offers to install it if it's missing.
- For HTTPS: a domain, plus a second one for uploaded files (`files.` by default), both pointing at the server, and ports 80 and 443 open. Not needed in your own network or on one machine.

## Install

```bash
curl -fsSL https://github.com/barynt-dev/barynt-web/releases/latest/download/install.sh | sh
```

Started in a terminal, the installer is a short wizard with three questions. Nothing on the system changes before you confirm the summary, and Ctrl+C quits at any point.

1. **Where will you open Barynt?**
   - **On this computer only:** `http://localhost:3000`.
   - **From other devices in your network** (a home server, a NAS, an office machine): the address the others type, a host name like `nas.local` or an IP address. The wizard suggests one. Barynt then answers on `http://<address>:3000`, uploads included.
   - **From the internet:** your domain, e.g. `issues.example.com`. Uploaded files get `files.<domain>`. The wizard checks that both names point at this server; HTTPS comes from Let's Encrypt and needs ports 80 and 443.
2. **Your email address.** The administrator account is created for it.
3. **Email (optional):** SMTP server, port, user, password and sender. A test mail goes to your address; if it fails you can correct the settings, skip email or keep them anyway.

Then a **summary**: address, files, administrator, email, ports, version and what needs sudo. *Install? [Y/n]*.

At the end the installer shows the address Barynt really answers on and a **sign-in link** for the administrator, valid once within 24 hours — with or without email set up. Barynt only becomes reachable from outside once that account exists, so nobody else can claim the administrator first.

Barynt has no passwords. Add a passkey in your account afterwards: that needs HTTPS or `localhost`. In your network over plain `http://` browsers don't offer passkeys; sign in again with a link from `barynt login-link`, or set up email for magic links. The same goes for [installing Barynt as an app](../using-barynt/install-app.md) on a phone or computer: without HTTPS only a shortcut is possible.

The rest the wizard decides by itself: it installs into `/opt/barynt`, on the stable channel, checks memory, disk space and Docker (offering to install it after the summary), and moves a port that's already taken to the next free one — the summary lists every port it moved. Caddy, the HTTPS proxy, is only reachable from outside for a domain; on one machine or in your network it listens on this machine only and moves aside when 80 or 443 are taken. Every answer is checked, and a bad one is simply asked again.

<!-- TODO Screenshot: installer in the terminal (the wizard's questions and the summary · 1280 × 720) -->

> [!IMPORTANT]
> **In your own network** other devices need two TCP ports: Barynt (3000) and file storage (9000), or the ones the summary shows. Both listen on every network interface of the machine, so on a server that also has a public address, limit them to your network in the firewall. Over plain `http://` sign-in links and sessions travel unencrypted: fine at home, otherwise use a domain with HTTPS.

> [!NOTE]
> Prefer to read it first? `curl -fsSLO …/install.sh && less install.sh && sh install.sh`. If the download breaks off halfway, nothing runs: the script only acts in its last line.

## Without questions

Without a terminal, or with `--yes`, the installer asks nothing: it takes the options below and the defaults. For cloud-init or a provisioning script, pass the answers as options:

```bash
curl -fsSL https://github.com/barynt-dev/barynt-web/releases/latest/download/install.sh \
  | sh -s -- --domain issues.example.com --admin-email you@example.com --yes
```

Without `--admin-email`, create the first account after installation with `barynt login-link you@example.com`. The sign-in link appears in the output, so keep provisioning logs private, or make a new link later with `barynt login-link`.

| Option | What it does |
| --- | --- |
| `--domain NAME` | Domain for HTTPS, e.g. issues.example.com |
| `--files-domain NAME` | Domain for uploaded files, `files.<domain>` by default |
| `--admin-email ADDRESS` | Create the administrator account for this address and print a sign-in link at the end |
| `--host NAME` | Host name or IP address other devices in your network use, e.g. `nas.local` |
| `--access MODE` | `public`, `lan` or `local`. Usually not needed: `--domain` means public, `--host` means lan, neither means local |
| `--port N` | Port for Barynt, 3000 by default. A port given here is never moved: if it's taken, the install stops |
| `--s3-port N` | Port for file storage, 9000 by default |
| `--env KEY=VALUE` | Any other setting for `.env`, e.g. `--env DB_PORT=5433`, or `--env COMPOSE_PROJECT_NAME=barynt2` for a second installation on the same machine (its command is then `<dir>/barynt`: `barynt` stays with the first). Can be repeated |
| `--smtp-host NAME` | Email server; with `--smtp-port`, `--smtp-user`, `--smtp-from`, and the password in `BARYNT_SMTP_PASS` |
| `--smtp-test ADDRESS` | Send a test mail there during the install; if it fails, the install stops before anything changes |
| `--channel NAME` | `stable` (default) or `beta` |
| `--version X.Y.Z` | Install this release instead of the newest |
| `--dir DIR` | Installation directory, `/opt/barynt` by default |
| `--install-docker` | Install Docker if it's missing, without asking |
| `--yes` | Don't ask, take the defaults |
| `--dry-run` | Show what would happen, change nothing |

In your own network, without questions:

```bash
curl -fsSL https://github.com/barynt-dev/barynt-web/releases/latest/download/install.sh \
  | sh -s -- --host nas.local --port 8080 --admin-email you@example.com --yes
```

Without questions, a busy default port is moved to the next free one as in the wizard. A port you gave with an option stops the run before anything changes, and the message names the option to pick another. Without a terminal, steps that need sudo require `sudo` without a password (or running as root). Only putting `barynt` on your path is optional: without a way to root the installer skips it and names `<dir>/barynt` instead.

## What it sets up

In `/opt/barynt`: `docker-compose.yml`, `Caddyfile`, an `example.env` for reference and your `.env` (readable only by you) with a generated `AUTH_SECRET`, database password and storage key. The installer also puts itself on your path as `barynt`.

> [!WARNING]
> The database password in `.env` can't be changed after the first start: the database was created with it. Keep the file safe, `barynt backup` includes it.

## First sign-in

Open the sign-in link the installer printed. Lost it, or installed without `--admin-email`? `barynt login-link you@example.com` makes a new one ([sign-in links](../administration/sso.md#sign-in-links-from-the-server)). Then [the barynt command](manage.md) takes care of everything else.
