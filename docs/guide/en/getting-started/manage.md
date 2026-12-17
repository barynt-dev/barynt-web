---
title: "The barynt command"
description: "The installer puts itself on your server as barynt. It runs your upgrades, backups and checks."
sidebar:
  order: 5
  badge: New
---

## Commands

| Command | What it does |
| --- | --- |
| `barynt status` | Containers, version and health |
| `barynt upgrade` | The newest version (or `--version`), with a backup first |
| `barynt channel [stable\|beta]` | Shows or switches the update channel — `beta` also installs betas |
| `barynt backup` | Database, uploaded files and `.env` in one archive |
| `barynt restore <archive>` | Replace the data with a backup |
| `barynt logs [service]` | Follow the logs of app, postgres, caddy … |
| `barynt config [K=V …]` | Change where Barynt is opened (this computer, your network, a domain) or SMTP (with a test mail); interactive without arguments |
| `barynt login-link EMAIL` | A one-time sign-in link for this account; creates it if it's new (see [Sign-in links](../administration/sso.md#sign-in-links-from-the-server)) |
| `barynt doctor` | Checks Docker, memory, disk, DNS and health |
| `barynt start \| stop \| restart` | What it says |
| `barynt uninstall` | Removes the containers; `--purge` also deletes all data |

## Changing the address

Started on one computer and now the others should reach it, or you've got a domain since? `barynt config` asks the installer's first question again — *Where will you open Barynt?* — and switches everything that depends on it together: the address, uploads, which network interfaces Barynt listens on, and Caddy's ports 80/443 for a domain. Without questions:

```bash
barynt config --host nas.local              # your network
barynt config --domain issues.example.com   # the internet, with HTTPS
barynt config --access local                # back to this computer only
```

For a domain both names (`issues.example.com` and `files.issues.example.com`) must point at the server and ports 80 and 443 must be free. DNS warnings are advisory. Unattended changes skip DNS checks. The ports Barynt already uses stay as they are.

> [!WARNING]
> A passkey belongs to the address it was made on. After a change of address, sign in with `barynt login-link you@example.com` and add a new passkey on HTTPS or localhost. Plain HTTP on the LAN does not support passkeys.

## Upgrading

```bash
barynt upgrade                   # backup, then the newest release
barynt upgrade --version {{version}}  # a specific one
```

The app applies database migrations itself when it starts. Use `--no-backup` to skip the backup and `--force` to reinstall the same version or go back to an older one.

## Testing a beta

A beta is a version before its release (`1.1.0-beta.1`), for trying what's coming. It runs on an image of its own, `ghcr.io/barynt-dev/barynt-beta`, so it never mixes with releases or `latest`. An installation follows one of two **channels**:

- `stable` (the default): `barynt upgrade` installs releases only.
- `beta`: `barynt upgrade` installs the newest beta **or** release, whichever is newer. Once the release a beta leads up to is out, you land on it.

```bash
barynt channel beta      # switch, then it offers to upgrade right away
barynt upgrade --beta    # the same in one step
barynt channel           # shows the current channel
```

The upgrade backs up first, then switches the image by itself. The channel stays in `.env` (`BARYNT_CHANNEL`), and the update notice in the app follows it — on `beta` it also tells you about new betas. A new installation can start on betas too: `sh install.sh --beta`.

> [!WARNING]
> Test a beta on a copy, not on the installation your team works in. Betas can have bugs, and database migrations only go forward: back from a beta means restoring the backup from before it.

Back to releases only:

```bash
barynt channel stable
```

From then on `barynt upgrade` waits for the next release above your beta and replaces it then. To go back to the older release right away, restore the backup from before the beta (`barynt upgrade` made it): `barynt restore <archive>`.

> [!NOTE]
> If `barynt channel` is an unknown command, your `barynt` is older than this page — `barynt upgrade` brings the new one.

With Helm, set `image.repository` to `ghcr.io/barynt-dev/barynt-beta` and `image.tag` to the beta's version.

## Backups

```bash
barynt backup --output /mnt/backups
barynt restore /mnt/backups/barynt-{{version}}-20261028-0300.tar.gz
```

<!-- TODO Screenshot: barynt status and barynt doctor (terminal output · 1280 × 720) -->
