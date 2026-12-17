---
title: "Der barynt-Befehl"
description: "Der Installer legt sich als barynt auf deinen Server. Er erledigt Upgrades, Backups und Prüfungen."
sidebar:
  order: 5
  badge: Neu
---

## Befehle

| Befehl | Was sie macht |
| --- | --- |
| `barynt status` | Container, Version und Zustand |
| `barynt upgrade` | Die neueste Version (oder `--version`), vorher mit Backup |
| `barynt channel [stable\|beta]` | Zeigt oder wechselt den Update-Kanal — `beta` installiert auch Betas |
| `barynt backup` | Datenbank, hochgeladene Dateien und `.env` in einem Archiv |
| `barynt restore <archive>` | Die Daten durch ein Backup ersetzen |
| `barynt logs [service]` | Den Logs von app, postgres, caddy … folgen |
| `barynt config [K=V …]` | Ändern, wo Barynt geöffnet wird (dieser Rechner, dein Netzwerk, eine Domain), oder SMTP (mit Testmail); ohne Argumente interaktiv |
| `barynt login-link EMAIL` | Einmaliger Anmeldelink für dieses Konto; legt es an, wenn es neu ist (siehe [Anmeldelinks](../administration/sso.md#anmeldelinks-vom-server)) |
| `barynt doctor` | Prüft Docker, Speicher, Platte, DNS und Zustand |
| `barynt start \| stop \| restart` | Was draufsteht |
| `barynt uninstall` | Entfernt die Container; `--purge` löscht zusätzlich alle Daten |

## Die Adresse ändern

Auf einem Rechner angefangen, und jetzt sollen die anderen drankommen, oder inzwischen gibt es eine Domain? `barynt config` stellt die erste Frage des Installers noch einmal — *Wo öffnest du Barynt?* — und stellt alles, was davon abhängt, gemeinsam um: die Adresse, die Uploads, auf welchen Netzwerkschnittstellen Barynt lauscht und Caddys Ports 80/443 für eine Domain. Ohne Rückfragen:

```bash
barynt config --host nas.local              # dein Netzwerk
barynt config --domain issues.example.com   # das Internet, mit HTTPS
barynt config --access local                # zurück auf diesen Rechner
```

Für eine Domain müssen beide Namen (`issues.example.com` und `files.issues.example.com`) auf den Server zeigen und die Ports 80 und 443 frei sein. DNS-Warnungen sind Hinweise. Ohne Rückfragen entfällt die DNS-Prüfung. Die Ports, die Barynt schon nutzt, bleiben, wie sie sind.

> [!WARNING]
> Ein Passkey gehört zu der Adresse, auf der er angelegt wurde. Nach einem Adresswechsel meldest du dich mit `barynt login-link du@example.com` an und legst einen neuen Passkey über HTTPS oder auf localhost an. Im LAN über HTTP sind Passkeys nicht verfügbar.

## Upgrades

```bash
barynt upgrade                   # Backup, dann neueste Version
barynt upgrade --version {{version}}  # eine bestimmte
```

Die App spielt Datenbank-Migrationen beim Start selbst ein. Mit `--no-backup` überspringst du das Backup, mit `--force` installierst du dieselbe Version neu oder gehst auf eine ältere zurück.

## Eine Beta testen

Eine Beta ist eine Version vor ihrem Release (`1.1.0-beta.1`), zum Ausprobieren, was kommt. Sie läuft auf einem eigenen Image, `ghcr.io/barynt-dev/barynt-beta`, und mischt sich so nie mit Releases oder `latest`. Eine Installation folgt einem von zwei **Kanälen**:

- `stable` (Standard): `barynt upgrade` installiert nur Releases.
- `beta`: `barynt upgrade` installiert die neueste Beta **oder** das neueste Release, je nachdem, was neuer ist. Ist das Release da, auf das eine Beta zuläuft, landest du darauf.

```bash
barynt channel beta      # wechseln, danach bietet es gleich das Upgrade an
barynt upgrade --beta    # dasselbe in einem Schritt
barynt channel           # zeigt den aktuellen Kanal
```

Das Upgrade macht zuerst ein Backup und stellt dann das Image selbst um. Der Kanal bleibt in der `.env` (`BARYNT_CHANNEL`), und der Update-Hinweis in der App folgt ihm — auf `beta` meldet er auch neue Betas. Auch eine neue Installation kann gleich mit Betas starten: `sh install.sh --beta`.

> [!WARNING]
> Teste eine Beta auf einer Kopie, nicht auf der Installation, mit der dein Team arbeitet. Betas können Fehler haben, und Datenbank-Migrationen gehen nur vorwärts: Zurück von einer Beta heißt, das Backup von vorher wiederherzustellen.

Zurück zu nur Releases:

```bash
barynt channel stable
```

Ab dann wartet `barynt upgrade` auf das nächste Release über deiner Beta und ersetzt sie dann. Willst du sofort zurück auf das ältere Release, stell das Backup von vor der Beta wieder her (`barynt upgrade` hat es angelegt): `barynt restore <Archiv>`.

> [!NOTE]
> Kennt `barynt` den Befehl `channel` nicht, ist dein `barynt` älter als diese Seite — `barynt upgrade` bringt den neuen.

Mit Helm setzt du `image.repository` auf `ghcr.io/barynt-dev/barynt-beta` und `image.tag` auf die Version der Beta.

## Backups

```bash
barynt backup --output /mnt/backups
barynt restore /mnt/backups/barynt-{{version}}-20261028-0300.tar.gz
```

<!-- TODO Screenshot: barynt status und barynt doctor (Terminal-Ausgabe · 1280 × 720) -->
