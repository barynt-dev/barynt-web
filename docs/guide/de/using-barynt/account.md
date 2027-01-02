---
title: "Konto und persönliche Einstellungen"
description: "Dein Name, wie du dich anmeldest, wie Barynt aussieht, wohin Klicks führen und was in deinen Posteingang gelangt. Das alles gehört nur dir."
sidebar:
  order: 11
---

Alles auf dieser Seite gilt **nur für dich**. Es wird in deinem Konto gespeichert und folgt dir deshalb auf jedes Gerät und in jeden Browser.

Zum Öffnen klicke unten in der Seitenleiste auf **deinen Namen** und wähle **Einstellungen**. Der Tab _Persönlich_ oben ist dieser Bereich. Die anderen beiden Tabs, _Projekt_ und _Workspace_, gehören zu den [Projekt-](../administration/project-settings.md) und [Workspace-Einstellungen](../administration/workspace.md).

In jedem Bereich sind die Abschnitte links in Gruppen sortiert, die du einklappen kannst. **Suchen** rechts neben den Tabs (auf dem Handy über den Abschnitten) durchsucht alle drei Bereiche auf einmal, bis hinunter zu einzelnen Einstellungen wie _Zeitzone_. Wählst du einen Treffer, öffnet Barynt die Seite und hebt die Einstellung hervor.

![Persönliche Einstellungen](../../assets/de/account-general.webp)

## Allgemein

- **Bild, Vorname, Nachname** sind das, wie Kolleginnen und Kollegen dich sehen. Ist kein Bild gesetzt, bekommst du deine Initialen auf einer Farbe deiner Wahl.
- Der **Benutzername** ist dein kurzes Kürzel für `@Erwähnungen` und für Filteradressen wie `?assignee=@mara`. Er ist einmalig und darf Kleinbuchstaben, Ziffern und Bindestriche enthalten.
- **Anmeldung** zeigt die E-Mail-Adresse, mit der du dich anmeldest.

## Aussehen

![Einstellungen zum Aussehen](../../assets/de/account-appearance.webp)

- **Design:** dunkel, hell oder _System_, das deinem Rechner folgt.
- **Sprache:** Deutsch oder Englisch. Sie gilt für die ganze Oberfläche.
- **Datumsanzeige:** relativ („vor 2 Tagen“) oder das tatsächliche Datum, auf Karten, in Listen und im Posteingang.
- **Wochenanfang:** Montag oder Sonntag, für Kalender.
- **Zeitzone:** automatisch aus deinem Browser oder eine, die du wählst.

## Navigation

Wohin Klicks führen, wo du startest und wie sich Aufgaben öffnen.

![Navigationseinstellungen](../../assets/de/account-navigation.webp)

| Einstellung | Was sie bestimmt |
| --- | --- |
| **Klick auf einen Projektnamen** | Ob sich beim Öffnen eines Projekts das _Board_, die Liste (_Issues_) oder das _Dashboard_ zeigt. Ein Projekt mit Start-View öffnet immer diese. |
| **Startseite nach der Anmeldung** | Wo du landest: der _Workspace_ (die Übersicht), _Meine Issues_, die _Inbox_, das _Dashboard_ oder eine View deiner Wahl. |
| **Reihenfolge der Projekte** | Alphabetisch oder neueste zuerst. |
| **Seitenleiste eingeklappt starten** | Nur Symbole, bis du sie ausklappst. |
| **Release Notes nach Updates zeigen** | Nach einem Update mit neuen Funktionen öffnen sich die Neuigkeiten einmal von selbst. Reine Fehlerbehebungen öffnen sie nie. Der Schalter unten im Release-Notes-Fenster schaltet das ebenfalls ab. |
| **Issue öffnen** | Was ein Klick auf eine Aufgabe tut: ein _Seitenpanel_, eine _eigene Seite_, einen _neuen Tab in Barynt_ oder einen _neuen Browser-Tab_ öffnen. |
| **„Vollständig öffnen“ im Issue** | Was die Schaltfläche oben in einer Aufgabe (und die Taste `O`) tut. |
| **Reihenfolge der Kommentare** | Neueste (Standard) oder älteste Kommentare oben. Auch mit dem Knopf bei den Kommentaren umschaltbar. |
| **Standard-Gruppierung, Standard-Sortierung** | Was Boards und Listen nutzen, bis du in einer View etwas anderes wählst. |
| **Unteraufgaben im Board zeigen** | Die Voreinstellung für Views, bei denen du noch nichts entschieden hast. |

Hältst du beim Klicken `Strg` (oder `⌘`) gedrückt oder nutzt die mittlere Maustaste, öffnet sich immer ein Browser-Tab.

## Benachrichtigungen

Wähle für jedes Ereignis, ob du es **in der App**, **per E-Mail**, beides oder keines von beiden willst. Die Einzelheiten stehen unter [Meine Aufgaben, Posteingang und Benachrichtigungen](my-work.md).

![Benachrichtigungseinstellungen](../../assets/de/account-notifications.webp)

## Sicherheit

![Sicherheitseinstellungen](../../assets/de/account-security.webp)

- **Passkeys** lassen dich mit Fingerabdruck, Gesicht oder einer Geräte-PIN anmelden, ganz ohne Passwort. Klicke auf jedem Gerät, das du nutzt, auf **Passkey hinzufügen**. Ein Passkey, der über deinen Passwortmanager oder dein Cloud-Konto synchronisiert wird (iCloud-Schlüsselbund, Google Passwortmanager, 1Password), ist als _synchronisiert_ markiert.
- Die **E-Mail** ist dein Anmeldename. Eine bestätigte Adresse schaltet außerdem Anmelde-Links, Einladungen und E-Mail-Benachrichtigungen frei und ist dein **Weg zurück hinein**, falls du je deinen Passkey verlierst. Füge eine hinzu.
  Eine Adresse, die du selbst hinzugefügt hast (oder die noch nie bestätigt wurde), steht auf **Nicht bestätigt** und hat einen Button **Code senden**. Barynt schickt dir einen Bestätigungscode per Mail: Gib ihn in das Feld ein, das dann erscheint, und klicke auf **Bestätigen**. Der Button in der Mail öffnet diese Seite mit dem Code schon eingetragen. In einem anderen Browser oder einer Mail-App geöffnet, fragt er nur nach der Anmeldung und bestätigt oder entfernt dort nichts. Solange die Adresse nicht bestätigt ist, zählt sie nicht als Weg zurück ins Konto, und Einladungen an sie werden abgelehnt. Ohne Mailversand auf dem Server (SMTP) lässt sie sich nicht bestätigen; die Seite sagt das dann.
- **Verbundene Konten** (wenn deine Administration Firmen-Logins aktiviert hat) listet die Anbieter, mit denen du dich anmelden kannst. Hast du einen Passkey, kannst du sie jederzeit trennen. Ohne einen lässt sich das letzte verbundene Konto nicht entfernen, weil du dich damit aussperren würdest.

> [!TIP]
> Barynt erinnert dich einmal daran, einen Passkey einzurichten. Das dauert zehn Sekunden und ist zugleich der sicherste Weg hinein.

## API-Schlüssel, MCP und Webhooks

Drei Bereiche unter **Entwickler** dienen dazu, andere Werkzeuge zu verbinden. Sie stehen im Kapitel Integrationen: [REST-API](../integrations/api.md) für persönliche API-Schlüssel, [MCP-Server](../integrations/mcp.md), um einen KI-Assistenten zu verbinden, und [persönliche Webhooks](../integrations/webhooks.md#persönliche-webhooks), die deinen eigenen Werkzeugen melden, wenn etwas passiert, das du sehen kannst.

## Tastenkombinationen

Du siehst und änderst sie im Bereich _Shortcuts_ und schaltest dort **Vor dem Löschen nachfragen** ein oder aus. Siehe [Suche und Tastenkombinationen](shortcuts.md).
