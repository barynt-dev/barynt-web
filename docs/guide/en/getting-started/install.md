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

Started in a terminal, the installer is a short wizard. Nothing on the system changes before you confirm the summary, and Ctrl+C quits at any point.

1. **Checks.** Docker and Compose, memory, disk space and the ports Barynt needs. If Docker is missing, the wizard offers to install it after the summary.
2. **Installation directory**, `/opt/barynt` by default.
3. **Update channel**: stable (releases only) or beta (previews too).
4. **Access**, one of three:
   - **From the internet:** a domain with HTTPS from Let's Encrypt, plus one for uploaded files. The wizard checks whether both names point at this server. Ports 80 and 443 must be reachable.
   - **In your network:** a host name or IP address that other devices use (a home server, a NAS), and the port. Barynt then answers on `http://<host>:<port>`, uploads included.
   - **Only on this machine:** `http://localhost:3000`.
5. **Email (optional):** SMTP server, port, user, password and sender, with a test mail to an address of your choice.
6. **Summary:** version, directory, addresses, ports, email and what needs sudo. Then *Install? [Y/n]*.

At the end the installer shows the address Barynt really answers on.

A port that's already taken is caught before anything starts. The wizard offers the next free one, or (for 80 and 443 with a public domain) tells you how to find what uses it. Every answer is checked, and a bad one is simply asked again.

<!-- TODO Screenshot: installer in the terminal (the wizard's questions and the summary · 1280 × 720) -->

> [!NOTE]
> Prefer to read it first? `curl -fsSLO …/install.sh && less install.sh && sh install.sh`. If the download breaks off halfway, nothing runs: the script only acts in its last line.

## Without questions

Without a terminal, or with `--yes`, the installer asks nothing: it takes the options below and the defaults. For cloud-init or a provisioning script, pass the answers as options:

```bash
curl -fsSL https://github.com/barynt-dev/barynt-web/releases/latest/download/install.sh \
  | sh -s -- --domain issues.example.com --yes
```

| Option | What it does |
| --- | --- |
| `--domain NAME` | Domain for HTTPS, e.g. issues.example.com |
| `--files-domain NAME` | Domain for uploaded files, `files.<domain>` by default |
| `--host NAME` | Host name or IP address other devices in your network use, e.g. `nas.local` |
| `--access MODE` | `public`, `lan` or `local`. Usually not needed: `--domain` means public, `--host` means lan, neither means local |
| `--port N` | Port for Barynt, 3000 by default |
| `--s3-port N` | Port for file storage, 9000 by default |
| `--env KEY=VALUE` | Any other setting for `.env`, e.g. `--env DB_PORT=5433`. Can be repeated |
| `--smtp-host NAME` | Email server; with `--smtp-port`, `--smtp-user`, `--smtp-from`, and the password in `BARYNT_SMTP_PASS` |
| `--smtp-test ADDRESS` | Send a test mail there during the install |
| `--channel NAME` | `stable` (default) or `beta` |
| `--version X.Y.Z` | Install this release instead of the newest |
| `--dir DIR` | Installation directory, `/opt/barynt` by default |
| `--install-docker` | Install Docker if it's missing, without asking |
| `--yes` | Don't ask, take the defaults |
| `--dry-run` | Show what would happen, change nothing |

In your own network, without questions:

```bash
curl -fsSL https://github.com/barynt-dev/barynt-web/releases/latest/download/install.sh \
  | sh -s -- --host nas.local --port 8080 --yes
```

A busy port stops a run without questions before anything changes, and the message names the option that moves it.

## What it sets up

In `/opt/barynt`: `docker-compose.yml`, `Caddyfile`, an `example.env` for reference and your `.env` (readable only by you) with a generated `AUTH_SECRET`, database password and storage key. The installer also puts itself on your path as `barynt`.

> [!WARNING]
> The database password in `.env` can't be changed after the first start: the database was created with it. Keep the file safe, `barynt backup` includes it.

## First sign-in

Open the address the installer showed and create the first account. It becomes the administrator. Then [the barynt command](manage.md) takes care of everything else.
