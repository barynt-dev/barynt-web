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
| `barynt uninstall` | Entfernt die Container; `--purge` löscht zusätzlich alle Daten. Der `barynt`-Link geht nur, wenn er zu dieser Installation gehört |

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

Ab dann wartet `barynt upgrade` auf das nächste Release über deiner Beta und ersetzt sie dann. Für eine sofortige Rückkehr zur vorherigen Version folge der Anleitung unten.

> [!NOTE]
> Kennt `barynt` den Befehl `channel` nicht, ist dein `barynt` älter als diese Seite — `barynt upgrade` bringt den neuen.

Mit Helm setzt du `image.repository` auf `ghcr.io/barynt-dev/barynt-beta` und `image.tag` auf die Version der Beta.

## Backups

```bash
barynt backup --output /mnt/backups
barynt restore /mnt/backups/barynt-{{version}}-20261028-0300.tar.gz
```

Ein Backup enthält die Datenbank, die hochgeladenen Dateien (direkt aus ihrem Volume gelesen, also auch bei gestopptem Dateispeicher) und deine `.env` mit allen Secrets. Ein `manifest` darin sagt, ob es vollständig ist.

- **Unvollständig:** Ließen sich die hochgeladenen Dateien nicht sichern, schreibt `barynt backup` das Archiv trotzdem, meldet **INCOMPLETE** und endet mit Code 21, damit ein Cronjob es merkt. `barynt upgrade` macht mit so einem Backup nicht weiter; behebe die Ursache, oder nimm `--no-backup`, wenn du ein eigenes Backup hast.
- **Externe Datenbank oder S3** (`COMPOSE_DATABASE_URL`, `COMPOSE_S3_ENDPOINT`): Die sind nicht im Archiv. Sichere sie dort, wo sie laufen.
- **Nicht nur auf diesem Rechner:** Ein Backup auf derselben Platte überlebt diese Platte nicht. Kopiere die Archive woandershin, z. B. mit einem nächtlichen `barynt backup --output /mnt/nas/barynt`.

`barynt restore` prüft das Archiv zuerst und zeigt, was drin ist. Unvollständige Backups werden abgelehnt. `--dry-run` zeigt die Schritte, ohne etwas zu ändern. Ersetzt werden Datenbank und hochgeladene Dateien. Die aktuelle `.env` bleibt: Weicht die des Backups ab, liegt sie daneben als `.env.from-backup`.

### Zur vorherigen Version zurückkehren

`barynt restore` behält das aktuell gewählte Image. Plane eine Wartungspause ein und sichere zuerst den aktuellen Stand. Änderungen seit dem gewählten Backup gehen beim Wiederherstellen verloren.

1. Prüfe das Backup von vor dem Update mit `barynt restore <Archiv> --dry-run` und lies die Version im Manifest.
2. Setze in der `.env` der Installation **vor dem Restore** `BARYNT_VERSION` auf diese Version (z. B. `1.1.3`) und `BARYNT_IMAGE` auf das zugehörige Repository (für stabile Releases `ghcr.io/barynt-dev/barynt`). Prüfe, dass das Image verfügbar ist.
3. Führe `barynt restore <Archiv>` aus. Der Befehl startet die App mit diesem Image. Prüfe anschließend Version und Logs.

### Neu anfangen auf einem anderen Server

Den Server bis zur erfolgreichen Wiederherstellung privat halten. Zuerst die Version aus dem Backup-Manifest verwenden.

1. Barynt dort mit derselben Adresse installieren, aber noch nicht starten: `sh install.sh --domain … --no-start` (oder `--host …`).
2. Vor dem ersten Start vier Werte aus der `env` des Backups in die neue `.env` übernehmen: `POSTGRES_PASSWORD`, `AUTH_SECRET`, `S3_ACCESS_KEY_ID` und `S3_SECRET_ACCESS_KEY`. Die Datenbank wird beim ersten Start mit dem Passwort angelegt, danach lässt es sich nicht mehr ändern; Sitzungen und Anmeldelinks hängen am Secret. Den Rest der neuen Datei so lassen (Ports, Projektname).
3. `barynt start`, dann `barynt restore <archiv>`.

`barynt uninstall` entfernt nur die Container: Daten und Einstellungen bleiben im Installationsverzeichnis und in den Docker-Volumes, und der Installer nimmt sie wieder auf. `barynt uninstall --purge` löscht alles endgültig, also vorher ein Backup machen.

<!-- TODO Screenshot: barynt status und barynt doctor (Terminal-Ausgabe · 1280 × 720) -->
