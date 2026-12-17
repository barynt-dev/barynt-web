---
title: "Installation"
description: "Ein Befehl installiert Barynt auf einem Linux-Server: Ein kurzer Assistent prüft den Rechner, fragt, wie Barynt erreichbar sein soll, erzeugt alle Secrets und startet den Stack."
sidebar:
  order: 4
  badge: Neu
---

## Voraussetzungen

- Linux auf amd64 oder arm64 (macOS reicht zum Ausprobieren)
- Docker mit dem Compose-Plugin. Fehlt es, bietet der Installer an, es zu installieren.
- Für HTTPS: eine Domain und eine zweite für hochgeladene Dateien (`files.` als Standard), beide zeigen auf den Server, und offene Ports 80 und 443. Im eigenen Netzwerk oder auf einem Rechner nicht nötig.

## Installation

```bash
curl -fsSL https://github.com/barynt-dev/barynt-web/releases/latest/download/install.sh | sh
```

Im Terminal gestartet, ist der Installer ein kurzer Assistent. Am System ändert sich nichts, bevor du die Zusammenfassung bestätigst, und Ctrl+C bricht jederzeit ab.

1. **Prüfung:** Docker und Compose, Arbeitsspeicher, Festplatte und die Ports, die Barynt braucht. Fehlt Docker, bietet der Assistent an, es nach der Zusammenfassung zu installieren.
2. **Installationsordner**, `/opt/barynt` als Standard.
3. **Update-Kanal:** stable (nur Releases) oder beta (auch Vorabversionen).
4. **Zugriff**, eine von drei Arten:
   - **Aus dem Internet:** eine Domain mit HTTPS von Let's Encrypt und eine für hochgeladene Dateien. Der Assistent prüft, ob beide Namen auf diesen Server zeigen. Die Ports 80 und 443 müssen erreichbar sein.
   - **Im eigenen Netzwerk:** ein Hostname oder eine IP-Adresse, unter der andere Geräte den Rechner erreichen (Homeserver, NAS), und der Port. Barynt antwortet dann unter `http://<host>:<port>`, Uploads eingeschlossen.
   - **Nur auf diesem Rechner:** `http://localhost:3000`.
5. **E-Mail (optional):** SMTP-Server, Port, Nutzer, Passwort und Absender, mit einer Testmail an eine Adresse deiner Wahl.
6. **Zusammenfassung:** Version, Ordner, Adressen, Ports, E-Mail und was sudo braucht. Dann *Install? [Y/n]*.

Am Ende zeigt der Installer die Adresse, unter der Barynt wirklich erreichbar ist.

Ein schon belegter Port fällt auf, bevor etwas startet. Der Assistent schlägt den nächsten freien vor oder sagt (bei 80 und 443 mit öffentlicher Domain), wie du herausfindest, was ihn belegt. Jede Eingabe wird geprüft, eine falsche einfach noch einmal abgefragt.

<!-- TODO Screenshot: Installer im Terminal (die Fragen des Assistenten und die Zusammenfassung · 1280 × 720) -->

> [!NOTE]
> Lieber erst lesen? `curl -fsSLO …/install.sh && less install.sh && sh install.sh`. Bricht der Download mittendrin ab, passiert nichts: Das Skript handelt erst in seiner letzten Zeile.

## Ohne Rückfragen

Ohne Terminal oder mit `--yes` fragt der Installer nichts: Er nimmt die Optionen unten und die Standardwerte. Für cloud-init oder ein Provisioning-Skript gibst du die Antworten als Optionen mit:

```bash
curl -fsSL https://github.com/barynt-dev/barynt-web/releases/latest/download/install.sh \
  | sh -s -- --domain issues.example.com --yes
```

| Option | Was sie macht |
| --- | --- |
| `--domain NAME` | Domain für HTTPS, z. B. issues.example.com |
| `--files-domain NAME` | Domain für hochgeladene Dateien, `files.<domain>` als Standard |
| `--host NAME` | Hostname oder IP-Adresse für andere Geräte im Netzwerk, z. B. `nas.local` |
| `--access MODE` | `public`, `lan` oder `local`. Meist unnötig: `--domain` heißt public, `--host` heißt lan, keins von beiden local |
| `--port N` | Port für Barynt, 3000 als Standard |
| `--s3-port N` | Port für den Dateispeicher, 9000 als Standard |
| `--env KEY=VALUE` | Jede andere Einstellung für die `.env`, z. B. `--env DB_PORT=5433`. Mehrfach möglich |
| `--smtp-host NAME` | E-Mail-Server; dazu `--smtp-port`, `--smtp-user`, `--smtp-from` und das Passwort in `BARYNT_SMTP_PASS` |
| `--smtp-test ADRESSE` | Während der Installation eine Testmail dorthin schicken |
| `--channel NAME` | `stable` (Standard) oder `beta` |
| `--version X.Y.Z` | Diese Version statt der neuesten installieren |
| `--dir DIR` | Installationsverzeichnis, `/opt/barynt` als Standard |
| `--install-docker` | Docker ohne Nachfrage installieren, falls es fehlt |
| `--yes` | Nicht fragen, Standardwerte nehmen |
| `--dry-run` | Zeigen, was passieren würde, nichts ändern |

Im eigenen Netzwerk, ohne Rückfragen:

```bash
curl -fsSL https://github.com/barynt-dev/barynt-web/releases/latest/download/install.sh \
  | sh -s -- --host nas.local --port 8080 --yes
```

Ein belegter Port hält einen Lauf ohne Rückfragen an, bevor sich etwas ändert. Die Meldung nennt die Option, mit der du ihn verlegst.

## Was er einrichtet

In `/opt/barynt`: `docker-compose.yml`, `Caddyfile`, eine `example.env` zum Nachschlagen und deine `.env` (nur für dich lesbar) mit erzeugtem `AUTH_SECRET`, Datenbankpasswort und Speicherschlüssel. Danach steht der Installer auch als Befehl bereit: `barynt`.

> [!WARNING]
> Das Datenbankpasswort in `.env` lässt sich nach dem ersten Start nicht mehr ändern: Die Datenbank wurde damit angelegt. Bewahre die Datei sicher auf, `barynt backup` sichert sie mit.

## Erste Anmeldung

Öffne die Adresse, die der Installer angezeigt hat, und lege das erste Konto an. Es wird Administrator. Danach übernimmt [der barynt-Befehl](manage.md) alles Weitere.
