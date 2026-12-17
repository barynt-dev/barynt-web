---
title: "Webhooks"
description: "Lass Barynt andere Systeme informieren, wenn etwas passiert: eine signierte Nachricht an eine Adresse deiner Wahl, sobald sich ein Issue, ein Kommentar oder eine geteilte View ändert."
sidebar:
  order: 3
---

Bei einem **Webhook** ruft Barynt **dich** an. Sobald im Workspace etwas passiert, das dich interessiert, schickt es eine Nachricht an eine Adresse, die du festlegst. So postest du neue Bugs in einen Chat-Kanal, startest einen Build, wenn ein Issue auf _In Review_ rückt, oder hältst ein anderes System aktuell, ohne ständig nachzufragen.

![Die Webhooks eines Workspace](../../assets/de/webhooks.webp)

## Was Teams damit machen

- **Chat-Benachrichtigungen:** eine Nachricht im Team-Kanal bei jedem neuen _Dringend_-Bug.
- **Automatisierung:** Wird ein Issue mit dem Label `Kunde` angelegt, öffnet sich ein Ticket im Support-System.
- **Berichte:** jede Änderung in ein Data Warehouse kopieren.
- **Abgleich** einer Tabelle, einer Statusseite oder eines Kundenportals.

Für manches braucht es einen Entwickler oder ein Werkzeug wie Zapier, Make oder n8n, das einen Webhook empfangen kann. Die Einstellungsseite selbst braucht keinen Code.

## Einen einrichten

Öffne **Workspace-Einstellungen → Webhooks** (du brauchst das Recht, Webhooks zu verwalten, das Owner, Admins und Manager haben) und klicke auf **Neuer Webhook**. Für einen Webhook nur für dich siehe [Persönliche Webhooks](#persönliche-webhooks).

![Einen Webhook anlegen](../../assets/de/webhook-dialog.webp)

Der Dialog hat zwei Schritte.

1. **Ziel und Geltungsbereich:** Die **Endpunkt-URL** ist die Adresse, die die Nachrichten bekommen soll, zum Beispiel `https://example.com/webhooks/barynt`. Sie muss mit `https://` oder `http://` beginnen und einen echten Host nennen (eine Domain wie `hooks.example.com`, `localhost` oder eine IP-Adresse); Benutzername oder Passwort in der Adresse sind nicht erlaubt. Der Dialog prüft das, sobald du das Feld verlässt. Nimm HTTPS, denn die Nachrichten enthalten den Inhalt deiner Issues.
   Darunter wählst du die **Projekte**: **Alle Projekte**, auch später angelegte, oder **Ausgewählte Projekte**. Du kannst nur Projekte wählen, die du selbst siehst, und alle Projekte kann nur wählen, wer alle sieht, etwa ein Owner oder Admin. Mit **Weiter** geht es zum zweiten Schritt.
2. **Ereignisse auswählen:** Wähle die **Ereignisse**, nach Issues, Kommentaren und Views gruppiert. Die Checkbox einer Gruppe wählt alle ihre Ereignisse, ein Klick auf ihren Namen klappt sie auf und zu. Mit der Suche findest du ein Ereignis schnell, **Nur Neues** wählt alle „erstellt“-Ereignisse und **Alles** alle. Mindestens eines. Unten steht, was noch fehlt, und sobald alles passt, wie viele Ereignisse und welche Projekte du gewählt hast. Ein Klick auf die Adresse oben (**Ändern**) oder **Zurück** führt zum ersten Schritt.
3. Klicke auf **Webhook erstellen**. Der Dialog schließt sich, und auf der Seite erscheint **„Webhook erstellt – Signaturschlüssel sichern“** mit dem **Secret**. Es wird nur dieses eine Mal angezeigt: Kopiere es jetzt. Klappt das Kopieren nicht, ist der Schlüssel markiert, und du kopierst ihn von Hand. Der Empfänger braucht es, um zu prüfen, dass eine Nachricht wirklich von deinem Barynt kommt.

Die Liste zeigt jeden Webhook als Karte mit den Ereignissen, auf die er hört, den **Projekten**, aus denen er meldet (ein Klick darauf ändert die Auswahl), seiner **letzten Zustellung** und einem Schalter, um ihn **ein- oder auszuschalten**. Ein Webhook, an den noch nie etwas zugestellt wurde, sagt das („Noch kein Zustellversuch“). **Löschen** stoppt ihn sofort.

Die letzte Zustellung ist der HTTP-Status des Empfängers in den üblichen Farben: grün für Erfolg (`2xx`), blau für eine Weiterleitung (`3xx`; Barynt folgt ihr nicht, nimm die endgültige Adresse), gelb, wenn der Empfänger die Nachricht abgelehnt hat (`4xx`), rot, wenn er gescheitert ist (`5xx`) oder gar keine Antwort kam („Fehlgeschlagen“). Fahr mit der Maus über den Status oder tippe ihn an, um zu lesen, was der Code bedeutet. Wurde eine Zustellung abgelehnt oder ist sie gescheitert, klappt ein Klick auf den Status darunter auf, **was schiefging** und was zu prüfen ist; bei einem Verbindungsfehler zeigt sie auch den Fehler selbst, etwa `fetch failed (ECONNREFUSED)`.

Adresse und Ereignisse eines Webhooks lassen sich nachträglich nicht ändern, seine Projekte schon. Lege dafür einen neuen an und lösche den alten. Dasselbe gilt für ein **neues Secret**, etwa nachdem es durchgesickert ist: Webhook löschen und neu anlegen.

Webhooks gehören zu **einem Workspace** und melden nur Ereignisse dieses Workspace. Issues, Kommentare und geteilte Views der Projekte zählen alle, egal wer sie wo ändert: in der App, über die [REST-API](api.md) oder durch einen KI-Assistenten über [MCP](mcp.md).

### Was ein Webhook sehen darf

Ein Webhook meldet Ereignisse aus den **für ihn gewählten Projekten** und sonst nichts; eine geteilte View des ganzen Workspace zählt für jeden Webhook. Wählen darf man nur Projekte, die man selbst sieht: Ein Manager, der in einem privaten Projekt nicht Mitglied ist, kann dessen Ereignisse also nirgendwohin schicken. Eltern-Issue, Sub-Issues und Relationen eines Issues aus einem Projekt außerhalb der Auswahl fehlen in der Nachricht (`null` bzw. nicht in der Liste).

Ein Webhook gehört dem Workspace, nicht der Person, die ihn eingerichtet hat: Er läuft weiter, wenn sie geht. Gewählte Projekte, die du nicht siehst, erscheinen nur als Zahl („+1 Projekt, das du nicht siehst“); änderst du die Auswahl, bleiben sie gewählt.

Nach einem Update bekommt jeder bestehende Webhook die Projekte, die sein Ersteller in diesem Moment sieht, oder **Alle Projekte**, wenn das alle sind. Ein Webhook, dessen Ersteller schon weg ist, bekommt keine und wird ausgeschaltet. Jeder, der dabei etwas verliert, steht einmal im [Audit-Log](../administration/audit.md) („Webhook auf die Projekte des Erstellers beschränkt“ oder „Webhook ausgeschaltet: der Ersteller ist nicht mehr da“), und das Log des Servers listet sie beim Start auf (`barynt logs`); bei einer Installation aus dem Quellcode macht `bun run webhooks:audit` dasselbe. Bis der Server einmal gestartet ist, zeigt so ein Webhook „Wird beim nächsten Serverstart auf eine Projektauswahl umgestellt“.

## Persönliche Webhooks

Ein Workspace-Webhook ist geteilte Einrichtung für das ganze Team. Für deine **eigene** Automatisierung, etwa einen Zapier-Ablauf, wenn dir ein Issue zugewiesen wird, legst du unter **Konto → Entwickler → Webhooks** einen **persönlichen Webhook** an. Das darf jedes Mitglied außer Gästen (Berechtigung `webhook.personal`, siehe [Rollen und Berechtigungen](../administration/roles.md)).

Er funktioniert wie ein Workspace-Webhook, mit Adresse, Ereignissen, Secret, Status und Schalter, meldet aber anders:

- Er liefert **genau das, was du sehen darfst**, bei jeder Nachricht neu geprüft. Trittst du einem Projekt bei, kommen seine Ereignisse an; verlierst du den Zugriff, hören sie auf. Projekte wählst du keine.
- Unter **Geltungsbereich** wählst du **Alle Ereignisse** oder **Meine Issues**. **Meine Issues** schränkt ihn auf Issues ein, die dir zugewiesen sind, die du erstellt hast oder beobachtest, oder in denen du erwähnt wirst. Ereignisse geteilter Views zählen nie dazu. Das wählst du beim Anlegen und änderst es mit einem Klick auf den Filter in seiner Karte.
- Verlässt du den Workspace oder wird dein Konto deaktiviert, liefert er nichts mehr, ebenso wenn deine Rolle keine persönlichen Webhooks mehr erlaubt. Wird dein Konto gelöscht, wird er mitgelöscht.
- Er schickt nur an **öffentliche Adressen**: nicht an `localhost` oder ein privates Netz wie `10.x` oder `192.168.x`, damit niemand den Server an interne Dienste schicken kann. Laufen deine Automatisierungen im eigenen Netz, kann das erlauben, wer Barynt betreibt: `WEBHOOK_ALLOW_PRIVATE_NETWORKS=true` (siehe [Konfiguration](../getting-started/config.md)).
- Du kannst bis zu zehn pro Workspace haben.

Persönliche Webhooks gehören zu einem Workspace, wie die Kontoseite, von der aus du sie öffnest: Wechsle den Workspace, um für einen anderen einen anzulegen.

Workspace-Admins (wer Webhooks verwalten darf) sehen unter **Workspace-Einstellungen → Webhooks** eine Liste der persönlichen Webhooks der Mitglieder: wem er gehört, auf wie viele Ereignisse er hört, seinen Filter und seinen letzten Status. Adresse und Secret sehen sie nie. Sie können einen **sperren**: Er liefert dann nichts und zeigt seiner Besitzerin oder seinem Besitzer „Gesperrt“; löschen geht, einschalten erst wieder, wenn ein Admin ihn freigibt. Anlegen, Löschen, Sperren und Freigeben stehen im [Audit-Log](../administration/audit.md).

## Ereignisse

| Ereignis | Wann |
| --- | --- |
| `issue.created` | Ein Issue wird angelegt. |
| `issue.updated` | Ein Issue ändert sich. Die Nachricht enthält das **ganze aktuelle Issue**, nicht nur den Unterschied. |
| `issue.deleted` | Ein Issue wird gelöscht. Die Nachricht ist eine kurze Momentaufnahme (ID, Kennung, Projekt, Titel). |
| `comment.created` | Ein Kommentar wird geschrieben (auch eine Antwort). Bearbeiten oder Löschen eines Kommentars sendet nichts. |
| `view.created`, `view.updated`, `view.deleted` | Eine **geteilte** View ändert sich. Private Views lösen nie etwas aus. |

Jedes Ereignis mit einer vollständigen Beispiel-Nachricht steht auf der Seite [Webhook-Ereignisse](../api-reference/webhook-events.md).

## Wie eine Nachricht aussieht

Barynt sendet einen HTTP-`POST` mit diesen Headern und einem JSON-Body:

| Header | Inhalt |
| --- | --- |
| `Content-Type` | `application/json` |
| `X-Barynt-Timestamp` | Wann die Nachricht gesendet wurde, in Millisekunden seit 1970. |
| `X-Barynt-Signature` | Die Signatur der Nachricht, mit deinem Secret erzeugt. |

```json
{
  "event": "issue.created",
  "timestamp": 1772870400000,
  "data": {
    "id": "i_4k2n1x",
    "ref": "WEB-42",
    "title": "Checkout kaputt",
    "status": "backlog",
    "priority": 2,
    "type": "feature",
    "labels": [{ "id": "l_9f2a1b", "name": "frontend" }],
    "assignee": null,
    "reporter": { "id": "u_1a2b3c", "name": "Alex Kim" },
    "project": { "id": "proj_9f8e7d", "name": "Website Relaunch" }
  }
}
```

`event` sagt, was passiert ist, `timestamp` wann, und `data` enthält das Issue, den Kommentar oder die View in derselben Form wie in der [REST-API](../api-reference/issues.md).

## Prüfen, dass eine Nachricht echt ist

Jeder, der die Empfangsadresse kennt, könnte falsche Nachrichten dorthin schicken. Darum ist jede Zustellung **signiert**. Der Empfänger berechnet dieselbe Signatur und vergleicht:

```text
signatur = hex( HMAC-SHA256( secret, timestamp + "." + rawBody ) )
```

Nimm den **Body genau so, wie er ankam**, vor jedem JSON-Parsen, und den Header `X-Barynt-Timestamp`. Die Signatur ist hexadezimal kodiert, ohne Präfix. In Node.js:

```js
import { createHmac, timingSafeEqual } from "node:crypto";

function isGenuine(secret, timestamp, rawBody, signature) {
  const expected = createHmac("sha256", secret)
    .update(`${timestamp}.${rawBody}`) // Timestamp, ein Punkt, der rohe Body
    .digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  return a.length === b.length && timingSafeEqual(a, b);
}
```

In Python:

```python
import hmac, hashlib

def is_genuine(secret: str, timestamp: str, raw_body: bytes, signature: str) -> bool:
    expected = hmac.new(secret.encode(), f"{timestamp}.".encode() + raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, signature)
```

Weise außerdem Nachrichten ab, deren Timestamp älter ist als ein paar Minuten (sagen wir fünf). Das verhindert, dass jemand eine alte Nachricht erneut abspielt: Weil der Timestamp mitsigniert ist, kann er ihn nicht einfach ändern.

Ein kompletter kleiner Empfänger mit Express:

```js
import express from "express";

const app = express();
app.post("/webhooks/barynt", express.raw({ type: "application/json" }), (req, res) => {
  const timestamp = req.get("X-Barynt-Timestamp");
  const signature = req.get("X-Barynt-Signature");
  const fresh = Math.abs(Date.now() - Number(timestamp)) < 5 * 60 * 1000;
  if (!fresh || !isGenuine(process.env.BARYNT_WEBHOOK_SECRET, timestamp, req.body.toString(), signature)) {
    return res.sendStatus(401);
  }
  const { event, data } = JSON.parse(req.body);
  console.log(event, data.ref ?? data.id);
  res.sendStatus(204); // schnell antworten, Langsames danach erledigen
});
app.listen(3000);
```

## Zustellung: was du erwarten kannst

- **Nur ein Versuch.** Barynt sendet jede Nachricht einmal, wartet **zehn Sekunden** auf eine Antwort und versucht es **nicht erneut**. Jede Antwort gilt als zugestellt, egal mit welchem Status; Barynt merkt sich nur den Status. Ist dein Empfänger nicht erreichbar oder zu langsam, verpasst er diese Nachricht. Empfänger sollten schnell mit einem `2xx` antworten und Langsames danach erledigen.
- **Das letzte Ergebnis steht in der Liste** des Webhooks: der HTTP-Status des letzten Versuchs oder der Fehler (etwa ein Timeout oder eine abgelehnte Verbindung). Nur der letzte Versuch wird behalten, es gibt keinen Verlauf.
- **Keine Reihenfolge garantiert.** Zwei schnelle Änderungen können in beliebiger Reihenfolge ankommen. Nimm die Zeit in den Daten (bei einem Issue `updated`), um zu sehen, welche neuer ist, und behandle `timestamp` als Sendezeit.
- **Höchstens einmal, nicht genau einmal.** Eine Nachricht wird nicht doppelt gesendet, aber eine kann verloren gehen. Gleiche, was nicht verpasst werden darf, ab und zu über die [REST-API](api.md) ab (zum Beispiel einmal pro Nacht).
- **Dein Server muss erreichbar sein** vom Barynt-Server aus. Ein Empfänger auf deinem Laptop ist es nicht, außer du nutzt zum Testen ein Tunnel-Werkzeug wie ngrok. Läuft Barynt in deinem Firmennetz, muss auch der Empfänger dort liegen oder von dort erreichbar sein.

## Ausprobieren

1. Besorge dir eine temporäre Empfangsadresse bei einem Dienst wie webhook.site, oder starte das Express-Beispiel oben hinter einem Tunnel.
2. Lege einen Webhook für diese Adresse mit allen Ereignissen an.
3. Lege in Barynt ein Issue an oder ändere eines. Die Nachricht kommt innerhalb einer Sekunde an.
4. Schau in der Liste auf die **letzte Zustellung**: `200` oder `204` heißt, sie ist angekommen.

## Wenn nichts ankommt

| Was du siehst | Wahrscheinliche Ursache |
| --- | --- |
| „Noch kein Zustellversuch“ | Es ist noch nichts passiert, worauf der Webhook hört, er ist ausgeschaltet, oder er gehört zu einem anderen Workspace. |
| Ereignisse aus einem Projekt kommen nie an | Das Projekt ist nicht in der Auswahl des Webhooks: Klicke auf die Projekte in seiner Karte und füge es hinzu, siehe [Was ein Webhook sehen darf](#was-ein-webhook-sehen-darf). |
| Ein persönlicher Webhook zeigt „Gesperrt“ | Ein Workspace-Admin hat ihn gesperrt, siehe [Persönliche Webhooks](#persönliche-webhooks). |
| Ein Fehler wie `fetch failed` oder `The operation was aborted` | Der Empfänger war nicht erreichbar oder brauchte länger als zehn Sekunden. Prüfe Adresse, Firewall und TLS-Zertifikate. |
| Ein Status `4xx`/`5xx` | Der Empfänger wurde erreicht, hat die Nachricht aber abgelehnt. Schau in sein Protokoll: Meist ist es die Signaturprüfung, weil der Body vor dem Prüfen verändert wurde. |
| Signaturen passen nie | Der Body wurde geparst und neu serialisiert, bevor geprüft wurde, das falsche Secret wurde benutzt, oder der Timestamp fehlt im signierten Text. |

Mehr in der [Fehlersuche](../administration/troubleshooting.md).

## Gut zu wissen

- Eine Nachricht enthält den Inhalt des Issues, etwa Titel und Beschreibung. Geh sorgfältig mit der Empfangsadresse um und nimm **HTTPS**.
- Das Secret wird einmal angezeigt und gespeichert, damit Barynt jede Nachricht signieren kann. Bewahre es in der Konfiguration des Empfängers auf, nicht in Code, den du teilst.
