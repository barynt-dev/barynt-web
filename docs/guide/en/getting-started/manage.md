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
| `barynt uninstall` | Removes the containers; `--purge` also deletes all data. The `barynt` link goes only if it belongs to this installation |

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

From then on `barynt upgrade` waits for the next release above your beta and replaces it then. To revert immediately, follow the steps below.

> [!NOTE]
> If `barynt channel` is an unknown command, your `barynt` is older than this page — `barynt upgrade` brings the new one.

With Helm, set `image.repository` to `ghcr.io/barynt-dev/barynt-beta` and `image.tag` to the beta's version.

## Backups

```bash
barynt backup --output /mnt/backups
barynt restore /mnt/backups/barynt-{{version}}-20261028-0300.tar.gz
```

A backup holds the database, the uploaded files (read straight from their volume, so even with the file storage stopped) and your `.env` with every secret. A `manifest` inside says whether it's complete.

- **Incomplete:** if the uploaded files couldn't be archived, `barynt backup` still writes the archive, says **INCOMPLETE** and exits with code 21, so a cron job notices. `barynt upgrade` doesn't go on with such a backup; fix the cause, or pass `--no-backup` if you have a backup of your own.
- **External database or S3** (`COMPOSE_DATABASE_URL`, `COMPOSE_S3_ENDPOINT`): those aren't in the archive. Back them up where they run.
- **Off this machine:** a backup on the same disk doesn't survive that disk. Copy the archives somewhere else, e.g. with a nightly `barynt backup --output /mnt/nas/barynt`.

`barynt restore` checks the archive first and shows what's in it. Incomplete archives are rejected. `--dry-run` shows the steps without changing anything. It replaces the database and the uploaded files. The current `.env` stays: if the backup's differs, it's saved next to it as `.env.from-backup`.

### Return to the previous version

`barynt restore` keeps the selected image. Schedule downtime and back up the current state first. Restoring replaces changes made since the selected backup.

1. Check the pre-upgrade backup with `barynt restore <archive> --dry-run` and read the version in its manifest.
2. **Before restoring**, edit the installation’s `.env`. Set `BARYNT_VERSION` to that version (e.g. `1.1.3`) and `BARYNT_IMAGE` to its repository (`ghcr.io/barynt-dev/barynt` for stable releases). Check that the image is available.
3. Run `barynt restore <archive>`. This starts the app with the selected image. Check the version and logs afterward.

### Starting over on a new server

Keep the server private until restore succeeds. Start with the version recorded in the backup manifest.

1. Install Barynt there with the same address, but don't start it yet: `sh install.sh --domain … --no-start` (or `--host …`).
2. Before the first start, take four values from the backup's `env` into the new `.env`: `POSTGRES_PASSWORD`, `AUTH_SECRET`, `S3_ACCESS_KEY_ID` and `S3_SECRET_ACCESS_KEY`. The database is created with the password on the first start, so it can't be changed afterwards; sessions and sign-in links depend on the secret. Leave the rest of the new file as it is (ports, project name).
3. `barynt start`, then `barynt restore <archive>`.

`barynt uninstall` only removes the containers: data and settings stay in the installation directory and in Docker's volumes, and the installer picks them up again. `barynt uninstall --purge` deletes everything for good, so make a backup first.

<!-- TODO Screenshot: barynt status and barynt doctor (terminal output · 1280 × 720) -->
