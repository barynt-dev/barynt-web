---
title: "Ausgehende Verbindungen"
description: "Jede Verbindung, die dein Barynt-Server und die Browser seiner Nutzer zu anderen Rechnern aufbauen, wann sie entsteht und wie du sie abschaltest."
sidebar:
  order: 13
---

Barynt sendet **keine Telemetrie**: keine Nutzungsstatistik, keine Absturzberichte, nichts über deine Leute oder eure Issues geht an uns. Diese Seite listet jede Verbindung, die deinen Server doch verlässt, damit du das nachprüfen und jede einzelne schließen kannst. Sie ist für die Person, die den Server betreibt.

## Auf einen Blick

| Verbindung | Von | Zu | Wann | Abschalten |
| --- | --- | --- | --- | --- |
| [Update-Check](#update-check) | Server | `api.github.com` | Von sich aus, höchstens alle 6 Stunden | `UPDATE_CHECK=false` |
| [Linkvorschau](#linkvorschau) | Server | Die verlinkte Seite | Wenn jemand einen Link einträgt oder ansieht | `LINK_PREVIEW=false` |
| [E-Mail](#e-mail) | Server | Dein Mailserver | Wenn eine Mail rausgeht | `SMTP_HOST` leer lassen |
| [Objektspeicher](#objektspeicher) | Server und Browser | Dein S3-Speicher | Uploads, Avatare, Anhänge | Nicht abschaltbar; den mitgelieferten Speicher nutzen |
| [Firmen-Login](#firmen-login-sso) | Server und Browser | Dein Identity Provider | Bei der Anmeldung | Die Einstellungen `AUTH_<PROVIDER>_*` entfernen |
| [Webhooks](#webhooks) | Server | Die eingetragenen Adressen | Wenn ein Ereignis passiert | Webhook ausschalten oder löschen |
| [Einbettungen](#einbettungen-und-verlinkte-bilder) | Browser | Die eingebettete Seite | Wenn ein Dashboard oder Issue sie zeigt | Widget entfernen |

Nur der Update-Check passiert **von sich aus**. Alles andere passiert, weil jemand es eingerichtet oder einen Link eingetragen hat.

## Update-Check

Höchstens alle sechs Stunden fragt dein Server die GitHub-API, ob es eine neuere Barynt-Version gibt, und zeigt die Antwort nur [Plattform-Admins](platform.md). GitHub sieht dabei die IP-Adresse deines Servers, nichts über deine Leute oder Issues, und wir bekommen davon nichts. Mit `BARYNT_CHANNEL=beta` zählen auch Beta-Versionen.

Abschalten:

```bash
barynt config UPDATE_CHECK=false
```

Die Update-Karte bleibt dann aus. Neue Versionen findest du stattdessen auf der [Release-Seite](https://github.com/barynt-dev/barynt-web/releases).

## Linkvorschau

Trägt jemand einen Link ein, holt Barynts **Server** ein wenig von der verlinkten Seite. So nimmt der **Browser nie Kontakt** zu ihr auf, und die Seite erfährt nicht, wer sich den Link ansieht:

- das Symbol der Seite (`/favicon.ico`) für Links in Beschreibungen und Kommentaren, Link-Anhänge, das Issue-Widget **Links** und Link-Felder,
- den Seitentitel für ein Link-Feld,
- für ein **Einbettung**-Widget auf einem Dashboard, ob die Seite sich in Barynt anzeigen lässt.

Abgerufen werden nur öffentliche Adressen auf den Standard-Ports, nie etwas aus deinem eigenen Netz, und nur für angemeldete Personen. Eine geteilte Seite ohne Anmeldung zeigt statt Symbolen das Link-Zeichen.

Alles davon abschalten:

```bash
barynt config LINK_PREVIEW=false
```

Links zeigen dann den Namen der Seite und das Link-Zeichen; eine Einbettung wird ohne die Prüfung gezeigt (verweigert die Seite das, bleibt ihr Rahmen leer).

## E-Mail

Barynt verschickt Mails nur über den SMTP-Server, den du mit `SMTP_HOST` einträgst. Ohne ihn sendet Barynt gar keine Mail, und in der App funktioniert trotzdem alles. Siehe [E-Mail](email.md).

## Objektspeicher

Avatare und Anhänge liegen in einem S3-kompatiblen Speicher. Der Server spricht mit ihm, und jeder Browser auch: Uploads und Downloads gehen über kurzlebige, signierte Adressen direkt zum Speicher. Mit dem Installer ist das der mitgelieferte Speicher auf deinem eigenen Server, es verlässt ihn also nichts. Zeigst du Barynt auf einen externen Anbieter (`S3_ENDPOINT`), gehen die Dateien dorthin. Siehe [Objektspeicher](storage.md).

## Firmen-Login (SSO)

Einen Firmen-Login gibt es nur, wenn du ihn mit `AUTH_<PROVIDER>_ID` und `AUTH_<PROVIDER>_SECRET` oder `AUTH_OIDC_*` eingerichtet hast. Bei der Anmeldung schickt der Browser die Person zu deinem Identity Provider, und der Server tauscht das Ergebnis mit ihm aus. Entferne die Einstellungen, um ihn abzuschalten. Passkeys brauchen keinen fremden Dienst. Siehe [Anmeldung und SSO](sso.md).

## Webhooks

Ein Webhook schickt bei jedem passenden Ereignis eine Nachricht an eine Adresse, die jemand in den Workspace-Einstellungen eingetragen hat. Die Nachricht enthält Inhalte des Issues, etwa Titel und Beschreibung. Es gibt keine, bis jemand einen anlegt; ausschalten oder löschen kannst du ihn in den Workspace-Einstellungen. Wer Webhooks anlegen darf, regelt die Berechtigung `webhook.manage`, siehe [Rollen und Berechtigungen](roles.md) und [Webhooks](../integrations/webhooks.md). Mitglieder können außerdem [persönliche Webhooks](../integrations/webhooks.md#persönliche-webhooks) anlegen (Berechtigung `webhook.personal`). Alle Webhooks benötigen HTTPS und eine öffentliche Zieladresse. Für interne Ziele erlaubt `WEBHOOK_ALLOWED_ORIGINS` eine kommagetrennte Liste exakter HTTPS-Ursprünge wie `https://hooks.internal:8443`. Alle Webhook-Autoren können dort jeden Pfad ansprechen.

## Einbettungen und verlinkte Bilder

Ein **Einbettung**-Widget auf einem Dashboard oder Issue zeigt eine andere Website oder ein Bild in Barynt. Diesen Inhalt lädt der **Browser** jeder Person, die das Widget sieht, direkt von dieser Seite, und die sieht dabei ihre IP-Adresse wie bei jedem Besuch. Das gilt auch für einen Link-Anhang, der auf ein Bild zeigt. Entferne das Widget oder den Anhang, wenn du das nicht willst.

## Nicht Teil der App

- **Schriften und Icons** liefert Barynt selbst mit. Die App lädt nichts von Schrift- oder Icon-Diensten.
- **Installieren und Aktualisieren.** Der Befehl `barynt` lädt beim Installieren und bei `barynt upgrade` den Installer und seine Dateien von GitHub und das Image von `ghcr.io`. Von sich aus tut er nichts.

## Alles schließen

Damit keine Verbindung den Server verlässt, setze:

```bash
barynt config UPDATE_CHECK=false LINK_PREVIEW=false
```

und nutze den mitgelieferten Speicher, keinen `SMTP_HOST`, keinen Firmen-Login und keine Webhooks. Zusätzlich kannst du ausgehenden Verkehr des Barynt-Containers in deiner Firewall sperren; die App läuft weiter.
