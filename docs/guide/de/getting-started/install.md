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

Im Terminal gestartet, ist der Installer ein kurzer Assistent mit drei Fragen. Am System ändert sich nichts, bevor du die Zusammenfassung bestätigst, und Ctrl+C bricht jederzeit ab.

1. **Wo wirst du Barynt öffnen?**
   - **Nur auf diesem Rechner:** `http://localhost:3000`.
   - **Von anderen Geräten im eigenen Netzwerk** (Homeserver, NAS, Rechner im Büro): die Adresse, die die anderen eintippen, ein Hostname wie `nas.local` oder eine IP-Adresse. Der Assistent schlägt eine vor. Barynt antwortet dann unter `http://<adresse>:3000`, Uploads eingeschlossen.
   - **Aus dem Internet:** deine Domain, z. B. `issues.example.com`. Hochgeladene Dateien bekommen `files.<domain>`. Der Assistent prüft, ob beide Namen auf diesen Server zeigen; HTTPS kommt von Let's Encrypt und braucht die Ports 80 und 443.
2. **Deine E-Mail-Adresse.** Für sie wird das Administratorkonto angelegt.
3. **E-Mail (optional):** SMTP-Server, Port, Nutzer, Passwort und Absender. Eine Testmail geht an deine Adresse; schlägt sie fehl, kannst du die Angaben korrigieren, E-Mail überspringen oder sie trotzdem behalten.

Danach eine **Zusammenfassung**: Adresse, Dateien, Administrator, E-Mail, Ports, Version und was sudo braucht. *Install? [Y/n]*.

Am Ende zeigt der Installer die Adresse, unter der Barynt wirklich erreichbar ist, und einen **Anmeldelink** für den Administrator, einmal innerhalb von 24 Stunden gültig — mit oder ohne eingerichtete E-Mail. Von außen erreichbar wird Barynt erst, wenn dieses Konto angelegt ist; niemand sonst kann sich den Administrator vorher schnappen.

Barynt hat keine Passwörter. Lege danach in deinem Konto einen Passkey an: Das geht nur mit HTTPS oder auf `localhost`. Im eigenen Netzwerk über einfaches `http://` bieten Browser keine Passkeys an; melde dich dann wieder mit einem Link von `barynt login-link` an, oder richte E-Mail für Magic Links ein. Dasselbe gilt dafür, [Barynt als App zu installieren](../using-barynt/install-app.md) auf Handy oder Computer: Ohne HTTPS geht nur eine Verknüpfung.

Den Rest entscheidet der Assistent selbst: Er installiert nach `/opt/barynt`, auf dem Kanal stable, prüft Arbeitsspeicher, Festplatte und Docker (und bietet an, es nach der Zusammenfassung zu installieren) und verlegt einen schon belegten Port auf den nächsten freien — die Zusammenfassung nennt jeden verlegten Port. Caddy, der HTTPS-Proxy, ist nur für eine Domain von außen erreichbar; auf einem Rechner oder im Netzwerk lauscht er nur auf diesem Rechner und weicht aus, wenn 80 oder 443 belegt sind. Jede Eingabe wird geprüft, eine falsche einfach noch einmal abgefragt.

<!-- TODO Screenshot: Installer im Terminal (die Fragen des Assistenten und die Zusammenfassung · 1280 × 720) -->

> [!IMPORTANT]
> **Im eigenen Netzwerk** brauchen andere Geräte zwei TCP-Ports: Barynt (3000) und den Dateispeicher (9000), oder die, die die Zusammenfassung nennt. Beide lauschen auf allen Netzwerkschnittstellen des Rechners; hat ein Server auch eine öffentliche Adresse, beschränke sie in der Firewall auf dein Netzwerk. Über einfaches `http://` gehen Anmeldelinks und Sitzungen unverschlüsselt durchs Netz: zu Hause in Ordnung, sonst eine Domain mit HTTPS nehmen.

> [!NOTE]
> Lieber erst lesen? `curl -fsSLO …/install.sh && less install.sh && sh install.sh`. Bricht der Download mittendrin ab, passiert nichts: Das Skript handelt erst in seiner letzten Zeile.

## Ohne Rückfragen

Ohne Terminal oder mit `--yes` fragt der Installer nichts: Er nimmt die Optionen unten und die Standardwerte. Für cloud-init oder ein Provisioning-Skript gibst du die Antworten als Optionen mit:

```bash
curl -fsSL https://github.com/barynt-dev/barynt-web/releases/latest/download/install.sh \
  | sh -s -- --domain issues.example.com --admin-email du@example.com --yes
```

Ohne `--admin-email` legst du das erste Konto nach der Installation mit `barynt login-link du@example.com` an. Der Anmeldelink steht in der Ausgabe; halte Provisioning-Logs also privat, oder erzeuge später mit `barynt login-link` einen neuen.

| Option | Was sie macht |
| --- | --- |
| `--domain NAME` | Domain für HTTPS, z. B. issues.example.com |
| `--files-domain NAME` | Domain für hochgeladene Dateien, `files.<domain>` als Standard |
| `--admin-email ADRESSE` | Das Administratorkonto für diese Adresse anlegen und am Ende einen Anmeldelink ausgeben |
| `--host NAME` | Hostname oder IP-Adresse für andere Geräte im Netzwerk, z. B. `nas.local` |
| `--access MODE` | `public`, `lan` oder `local`. Meist unnötig: `--domain` heißt public, `--host` heißt lan, keins von beiden local |
| `--port N` | Port für Barynt, 3000 als Standard. Ein hier angegebener Port wird nie verlegt: Ist er belegt, hält die Installation an |
| `--s3-port N` | Port für den Dateispeicher, 9000 als Standard |
| `--env KEY=VALUE` | Jede andere Einstellung für die `.env`, z. B. `--env DB_PORT=5433`, oder `--env COMPOSE_PROJECT_NAME=barynt2` für eine zweite Installation auf demselben Rechner (ihr Befehl ist dann `<dir>/barynt`: `barynt` bleibt bei der ersten). Mehrfach möglich |
| `--smtp-host NAME` | E-Mail-Server; dazu `--smtp-port`, `--smtp-user`, `--smtp-from` und das Passwort in `BARYNT_SMTP_PASS` |
| `--smtp-test ADRESSE` | Während der Installation eine Testmail dorthin schicken; schlägt sie fehl, hält die Installation an, bevor sich etwas ändert |
| `--channel NAME` | `stable` (Standard) oder `beta` |
| `--version X.Y.Z` | Diese Version statt der neuesten installieren |
| `--dir DIR` | Installationsverzeichnis, `/opt/barynt` als Standard |
| `--install-docker` | Docker ohne Nachfrage installieren, falls es fehlt |
| `--yes` | Nicht fragen, Standardwerte nehmen |
| `--dry-run` | Zeigen, was passieren würde, nichts ändern |

Im eigenen Netzwerk, ohne Rückfragen:

```bash
curl -fsSL https://github.com/barynt-dev/barynt-web/releases/latest/download/install.sh \
  | sh -s -- --host nas.local --port 8080 --admin-email du@example.com --yes
```

Auch ohne Rückfragen wird ein belegter Standardport wie im Assistenten auf den nächsten freien verlegt. Ein Port, den du per Option angegeben hast, hält den Lauf an, bevor sich etwas ändert, und die Meldung nennt die Option für einen anderen. Ohne Terminal brauchen Schritte mit sudo ein `sudo` ohne Passwort (oder root). Nur `barynt` in den Pfad zu legen ist optional: Ohne Weg zu root lässt der Installer das aus und nennt stattdessen `<dir>/barynt`.

## Was er einrichtet

In `/opt/barynt`: `docker-compose.yml`, `Caddyfile`, eine `example.env` zum Nachschlagen und deine `.env` (nur für dich lesbar) mit erzeugtem `AUTH_SECRET`, Datenbankpasswort und Speicherschlüssel. Danach steht der Installer auch als Befehl bereit: `barynt`.

> [!WARNING]
> Das Datenbankpasswort in `.env` lässt sich nach dem ersten Start nicht mehr ändern: Die Datenbank wurde damit angelegt. Bewahre die Datei sicher auf, `barynt backup` sichert sie mit.

## Erste Anmeldung

Öffne den Anmeldelink, den der Installer ausgegeben hat. Verloren, oder ohne `--admin-email` installiert? `barynt login-link du@example.com` erzeugt einen neuen ([Anmeldelinks](../administration/sso.md#anmeldelinks-vom-server)). Danach übernimmt [der barynt-Befehl](manage.md) alles Weitere.
