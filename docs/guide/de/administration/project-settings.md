---
title: "Projekteinstellungen"
description: "Alles, was du für ein Projekt einstellen kannst: Details und Sichtbarkeit, wer dabei ist, Status, Prioritäten, Typen und Labels, welche Felder Aufgaben haben und das Aktivitätsprotokoll."
sidebar:
  order: 7
---

Öffne ein Projekt und klicke auf **Einstellungen** (oder auf den Tab _Projekt_ oben auf jeder Einstellungsseite). Das Menü links hat zehn Einträge. Die meisten brauchen die Rolle **Project Admin**, siehe [Rollen und Berechtigungen](roles.md).

![Die allgemeinen Projekteinstellungen](../../assets/de/project-settings.webp)

## Allgemein

- **Bild, Name und Farbe** kennzeichnen das Projekt in der Seitenleiste, auf Tabs und auf dem Board. Die **Beschreibung** ist eine Zeile für die Übersicht.
- Der **Bezeichner** ist das Präfix jeder Aufgabennummer, wie `NIM` in `NIM-12`. Wähle ihn sorgfältig: Er ist Teil der Nummern, die Leute zitieren.
- Der **Projektpfad** ist der Teil der Adresse, der zum Projekt gehört, etwa `/project/web-app`. Er ändert sich nicht, wenn du das Projekt umbenennst, damit geteilte Links weiter funktionieren.
- **Sichtbarkeit:** **Öffentlich** (jedes Workspace-Mitglied wird automatisch hinzugefügt) oder **Privat** (nur von Hand hinzugefügte Menschen). Auf privat umzustellen nimmt niemandem, der schon drin ist, den Zugriff. Entferne Menschen, die du nicht mehr willst, unter _Mitglieder_.

Ganz unten löscht die **Gefahrenzone** das Projekt samt allen Aufgaben endgültig. Barynt sagt dir, wie viele Aufgaben das sind, und lässt dich bestätigen.

## Mitglieder

Alle, die im Projekt sind, mit ihrer **Rolle** und ihrem Status.

![Die Mitglieder eines Projekts](../../assets/de/project-members.webp)

- **Mitglied hinzufügen** öffnet einen Dialog mit zwei Tabs: **Aus dem Workspace** (bestehende Mitglieder wählen, mit Suchfeld) und **Per E-Mail** (jemand Neues einladen, siehe [Mitglieder und Einladungen](members.md)).
- Die **Rolle** einer Person änderst du mit dem Dropdown in ihrer Zeile. Eine Rolle mit dem Hinweis _aus dem Workspace geerbt_ ist der Startwert aus der Workspace-Rolle. Eine mit _über Team_ kommt von einem [Team](teams.md). Lege hier eine Rolle fest, um sie für diese Person zu überschreiben.
- **Projektrolle entziehen** nimmt jemanden aus dem Projekt. Er bleibt im Workspace.

## Einladungen

Offene Einladungen in dieses Projekt und der **Einladungslink** des Projekts: Wähle eine Rolle (für Menschen von außen _Guest_) und wie lange er gilt, dann erzeuge den Link.

## Rollen & Rechte

Die Rollen, die **nur in diesem Projekt** existieren, neben den geteilten Standardrollen und den Projektrollen des Workspace. Nutze das, um eine Rolle für einen Sonderfall anzulegen. Wie Rollen funktionieren, steht unter [Rollen und Berechtigungen](roles.md).

## Status, Prioritäten und Typen

Drei Seiten, **Status**, **Prioritäten** und **Issue-Typen**, zeigen, was Aufgaben in diesem Projekt bekommen können. Dafür braucht es _Status, Prioritäten und Issue-Typen verwalten_ im Projekt, was die Rolle Project Admin hat.

![Die Status eines Projekts](../../assets/de/project-workflow.webp)

- Werte mit dem Abzeichen **Workspace** kommen aus dem Workspace und werden dort geändert, siehe [Status, Prioritäten und Typen](workflow.md). Der Schalter in ihrer Zeile entscheidet, ob dieses Projekt den Wert **verwendet**. Ein Wert, den es nicht verwendet, wird in den Auswahlen nicht mehr angeboten. Aufgaben, die ihn schon haben, behalten ihn, und das Board zeigt seine Spalte nur, solange noch solche Aufgaben da sind.
- **Neuer Status** (und so weiter) legt einen Wert an, den es **nur in diesem Projekt** gibt. Er funktioniert wie ein Workspace-Wert: bearbeiten, in die Reihenfolge ziehen, löschen mit **Verschieben nach**. Auf dem Board steht ein eigener Status des Projekts in seiner Kategorie hinter denen des Workspace.
- Ein Projekt behält immer einen offenen und einen Done-Status und mindestens einen Typ; den letzten davon kannst du nicht ausschalten. **No priority** lässt sich nicht ausschalten.

Projektübergreifende Ansichten wie das Workspace-Board zeigen die eigenen Werte eines anderen Projekts nur dort, wo Aufgaben sie verwenden, mit dem Projektnamen neben dem Wert („Security Review · Platform“). Eine Aufgabe, die in ein Projekt verschoben wird, das ihre Werte nicht anbietet, bekommt neue, siehe [Aufgaben](../using-barynt/issues.md).

Auf der Seite **Workflow** des Projekts kommen Regeln für Statuswechsel zu denen des Workspace hinzu, siehe [Workflow-Regeln](workflow-rules.md#regeln-in-einem-projekt).

## Labels

Labels gruppieren Aufgaben quer zu Status und Priorität. Es gibt zwei Arten, auf zwei Tabs:

- **Projekt-Labels** gehören zu diesem Projekt und gelten nur hier. Lege sie mit **Neues Label** an, wähle eine Farbe und sieh, wie viele Aufgaben jedes nutzen. Eines zu löschen entfernt es endgültig von allen Aufgaben des Projekts.
- **Workspace-Labels** kommen aus dem Workspace. Hier kannst du die **ausblenden**, die dieses Projekt nicht will, und später wieder einblenden.

## Felder

Nicht jedes Team will jedes Feld. Schalte sie für dieses Projekt ein und aus:

| Feld | Voreinstellung |
| --- | :---: |
| Priorität | an |
| Anhänge | an |
| Labels | an |
| Beziehungen | an |
| Fälligkeitsdatum | aus |
| Story Points | aus |
| Zeitschätzung | aus |

Ein ausgeschaltetes Feld verschwindet für alle von der Aufgabenseite, aus der Liste, von den Board-Karten, aus dem Filter-Menü und dem Druck. Bereits eingegebene Daten bleiben erhalten, du kannst es also später wieder einschalten.

Wo ein Feld auf der Aufgabenseite steht, legst du im Layout der Aufgabe fest (**Anpassen** im Kopf einer Aufgabe). Dort lässt sich ein Feld auch direkt aus- und wieder einschalten, ohne diese Seite zu öffnen: in den Einstellungen seines Widgets bzw. unter **Widget hinzufügen**. Siehe [Aufgaben im Detail](../using-barynt/issues.md#die-seite-anordnen).

## Custom Felder

Die eigenen Custom Felder des Projekts, neben denen, die jedes Projekt aus dem Workspace bekommt (zur Orientierung aufgelistet; geändert werden sie in den Workspace-Einstellungen). Sie funktionieren gleich, siehe [Custom Felder](workspace.md#custom-felder). Unter **Felder** hat jedes Custom Feld, das hier gilt, einen eigenen Schalter, so kann das Projekt ein Workspace-Feld ausschalten, das es nicht braucht.

## Aktivität

Ein Protokoll dessen, was in diesem Projekt passiert ist: angelegte und gelöschte Aufgaben, Status- und Zuständigkeitsänderungen, hinzugefügte und entfernte Mitglieder, Rollen- und Sichtbarkeitsänderungen. Es braucht die Berechtigung _Das Audit-Log ansehen_ im Projekt. Siehe [Audit-Log](audit.md).
