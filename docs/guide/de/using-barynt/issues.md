---
title: "Aufgaben im Detail"
description: "Eine Aufgabe anlegen, beschreiben, zuweisen, voranbringen und besprechen: alles, was du mit einem Stück Arbeit tust."
sidebar:
  order: 1
---

Eine **Aufgabe** (englisch _Issue_) ist ein Stück Arbeit: eine To-do, ein Fehler, eine Idee. Alles andere in Barynt, vom Board bis zum Dashboard, ist nur eine Art, Aufgaben anzusehen. Diese Seite handelt von der Aufgabe selbst.

![Eine Aufgabe mit Eigenschaften, Unteraufgaben und Diskussion](../../assets/de/issue-detail.webp)

## Eine Aufgabe anlegen

Es gibt mehrere Wege, die alle zum selben kleinen Dialog führen:

- Drücke **`C`** irgendwo in der App (solange du nicht in einem Feld tippst).
- Klicke oben in der Seitenleiste auf **Neue Aufgabe**.
- Klicke auf das **+** am Kopf einer Spalte im Board, das wählt gleich den Status dieser Spalte vor.
- Drücke `⌘K` / `Strg+K` und wähle _Neue Aufgabe erstellen_.

Nur der **Titel** ist Pflicht. Alles andere kannst du jetzt oder später ausfüllen. `⌘↵` / `Strg+Enter` legt die Aufgabe an.

![Der Dialog für eine neue Aufgabe](../../assets/de/new-issue.webp)

> [!TIP]
> Aufgaben kommen auch von außen: über die [REST-API](../integrations/api.md) oder von einem KI-Assistenten über [MCP](../integrations/mcp.md). Die Aufgabe zeigt dann, woher sie kam („Erstellt über MCP“).

## Die Aufgabenseite

Klicke irgendwo auf eine Aufgabe (Board, Liste, Posteingang, Suche), und sie öffnet sich. Standardmäßig öffnet sie sich in einem **Seitenpanel** neben deiner Liste, damit du deinen Platz nicht verlierst. Mit `E` wechselst du zwischen Seitenpanel und Dialog, mit `O` öffnest du sie als ganze Seite. Was ein Klick bewirkt, stellst du unter _Persönliche Einstellungen → Navigation_ ein, siehe [Konto und persönliche Einstellungen](account.md).

Die Seite hat zwei Teile:

- **Links** steht die Geschichte: Titel, Beschreibung, Unteraufgaben, Beziehungen, Anhänge und darunter die Tabs **Kommentare** und **Aktivität**.
- **Rechts** stehen die Eigenschaften.

### Eigenschaften

| Eigenschaft | Wofür sie da ist |
| --- | --- |
| **Typ** | Die Art der Arbeit: Feature, Bug, Improvement, Task oder Chore. |
| **Status** | Wo sie steht: Rückstand, Offen, In Bearbeitung, In Überprüfung, Erledigt oder Abgebrochen. |
| **Priorität** | Wie dringend: Keine Priorität, Niedrig, Mittel, Hoch oder Dringend. |
| **Zuständig** | Die eine verantwortliche Person. |
| **Labels** | Beliebig viele Schlagwörter, aus dem Projekt oder dem Workspace. |
| **Projekt, Ersteller, Daten** | Wo sie liegt, wer sie geschrieben hat, wann sie erstellt und zuletzt geändert wurde. |

Klicke auf eine Eigenschaft, um sie zu ändern, oder fahre über die Aufgabe und nutze die Einzeltasten: `S` Status, `P` Priorität, `A` Zuständig, `I` mir zuweisen, `L` Labels.

### Planungsfelder

Drei optionale Felder helfen beim Planen. Sie sind standardmäßig aus und lassen sich pro Projekt unter _Projekteinstellungen → Felder_ einschalten, siehe [Projekteinstellungen](../administration/project-settings.md).

- Das **Fälligkeitsdatum** ist ein Kalendertag. Es speist die Zahl der _überfälligen_ Aufgaben im Dashboard und die Fälligkeitsfilter.
- **Story Points** sind eine ganze Zahl, meist 1, 2, 3, 5, 8 oder 13, für Teams, die in Punkten schätzen.
- Die **Zeitschätzung** ist eine Dauer. Du kannst sie in Stunden, Tagen, Wochen, Monaten oder Jahren eingeben, und Barynt merkt sich die Einheit, die du benutzt hast.

Du kannst eines, beide oder keines nutzen. Zwischen ihnen wird nicht umgerechnet.

### Die Seite anordnen

Es gibt zwei Arten von Feldern: **Eigenschaften** (Typ, Status, Priorität, Zuständig, Labels, die Planungsfelder und die Details) sind kurze Zeilen und stehen rechts; **Inhalte** (Titel, Beschreibung, Unteraufgaben, Beziehungen, Anhänge, Kommentare, Aktivität) sind ganze Abschnitte und stehen links. Beides kannst du umstellen:

- **Wo ein Feld steht, bestimmt sein Aussehen.** In der Hauptspalte reihen sich Eigenschaften nebeneinander zu einer Leiste (Beschriftung über dem Wert), Inhalte sind ganze Abschnitte. In einem Tab bilden Eigenschaften ein Datenblatt mit einer Zeile pro Wert, und ein Feld allein in einem gleichnamigen Tab verzichtet auf die Überschrift, die der Tab schon zeigt. In der Seitenleiste sind Eigenschaften kompakte Zeilen und Inhalte bekommen eine kleine Überschrift. Im Seitenpanel und auf dem Handy gibt es keine Seitenleiste: Ihre Felder stehen als Leiste direkt unter dem Titel.
- **Feld verschieben:** Fahre mit der Maus darüber und ziehe es an seiner Überschrift oder am Griff links daneben in die andere Spalte oder an eine andere Stelle derselben. Ein gestrichelter Platzhalter zeigt, wo es landet.
- **Felder in Tabs legen:** Halte einen Inhaltsabschnitt kurz über einen anderen, bis die Tab-Vorschau erscheint, und lass los. Beide teilen sich dann eine Tab-Leiste. Lässt du ein beliebiges Feld auf einer Tab-Leiste fallen, bekommt es dort einen eigenen Tab; auf einem geöffneten Tab kommt es zu dessen Inhalt dazu. Beim Ziehen öffnet sich ein Tab, wenn du kurz über ihm verweilst.
- **Tabs ordnen:** Ziehe einen Tab seitlich, um ihn umzusortieren, oder aus der Tab-Leiste in eine Spalte, damit seine Felder wieder normale Abschnitte werden. Mit der Tastatur: Tab fokussieren und `Alt` + `←`/`→` drücken.
- **Eigenschaften gruppieren:** Halte eine Eigenschaft kurz über eine andere, bis die Vorschau erscheint, und lass los. Beide teilen sich dann eine Karte; weitere Eigenschaften ziehst du einfach hinein. Fahre über die Karte für ihre Werkzeugleiste: Am Griff verschiebst du die ganze Gruppe, du wechselst zwischen **nebeneinander** (Beschriftung über dem Wert, in Spalten) und **untereinander**, gibst ihr einen Titel (oder doppelklickst ihn) oder hebst die Gruppierung auf. Eine neue Gruppe steht nebeneinander, in der Seitenleiste untereinander.
- **Tab benennen:** Doppelklicke ihn oder fokussiere ihn und drücke `F2`. `Enter` übernimmt den Namen, `Esc` bricht ab, ein leerer Name stellt den automatischen wieder her.
- **Ausblenden und zurückholen:** Das `×` neben einem Feld blendet es aus; **Feld hinzufügen** im Kopf der Aufgabe holt es zurück, sortiert nach Eigenschaften und Inhalten.

Änderungen zeigt eine Leiste mit **Ungespeichert** an. **Speichern** merkt sich das Layout für dich in diesem Projekt. Projekt-Admins können es zusätzlich als Vorlage für das Projekt speichern, Workspace-Inhaber und -Admins als Vorlage für den Workspace. Dein eigenes Layout geht vor dem des Projekts, das des Projekts vor dem des Workspaces. Felder, die im Projekt abgeschaltet sind (_Projekteinstellungen → Felder_), bleiben unabhängig vom Layout verborgen.

## Eine Aufgabe voranbringen

Ändere den Status in den Eigenschaften, mit `S` oder indem du die Karte im [Board](boards.md) ziehst. Wird eine Aufgabe **Erledigt** oder **Abgebrochen**, merkt sich Barynt den Zeitpunkt. Daran misst das Dashboard, wie viel dein Team schafft und wie lange Dinge dauern. Kommt sie zurück in Arbeit, wird dieser Zeitpunkt wieder gelöscht.

## Darüber sprechen

Unter der Beschreibung steht die Diskussion. Schreibe einen Kommentar, erwähne mit `@` eine Kollegin oder einen Kollegen oder verweise mit `#` auf eine andere Aufgabe. Antworten und Emoji-Reaktionen halten lange Threads lesbar. Zuständige und Ersteller erfahren von neuen Kommentaren, wen du erwähnst, bekommt eine Benachrichtigung, ebenso die Autorin eines Kommentars, auf den du antwortest. Siehe [Posteingang und Benachrichtigungen](my-work.md).

Der Tab **Aktivität** ist die andere Hälfte der Geschichte. Er listet jede Änderung an dieser Aufgabe: wer den Status, die zuständige Person oder die Labels geändert hat, und wann. Nichts davon lässt sich bearbeiten, du kannst dich also darauf verlassen.

Mehr zum guten Schreiben unter [Schreiben und Formatieren](editor.md).

## Aufteilen und verknüpfen

- **Unteraufgaben** zerlegen eine große Aufgabe in kleinere Schritte, jeder mit eigener Zuständigkeit und eigenem Status.
- **Beziehungen** sagen, wie Aufgaben voneinander abhängen: _blockiert_, _wird blockiert von_, _verknüpft_, _ist Duplikat von_.
- **Anhänge** enthalten Dateien und Links.

Alle drei behandelt [Unteraufgaben, Beziehungen und Anhänge](relations.md).

## Teilen und löschen

Das **…**-Menü oben an der Aufgabe bietet:

- **Teilen**, das einen schreibgeschützten öffentlichen Link für Menschen ohne Konto erstellt, siehe [Eine Aufgabe teilen](sharing.md).
- **Aufgabe löschen**, das sie endgültig entfernt. Unteraufgaben werden nicht mitgelöscht: Sie rücken eine Ebene nach oben.

Die Aufgabennummer kopierst du mit `⌘.` / `Strg+.`, einen Link darauf mit `⌘⇧,` / `Strg+Umschalt+,`.

## Wer was darf

Was du ändern kannst, hängt von deiner Rolle im Projekt ab:

- Ein **Contributor** (die übliche Rolle) kann Aufgaben anlegen, **eigene** bearbeiten und löschen (von ihm erstellt oder ihm zugewiesen), Aufgaben zuweisen und alles kommentieren, was er sieht.
- Ein **Project Admin** kann jede Aufgabe bearbeiten und löschen.
- Ein **Viewer** kann lesen und kommentieren.

Die Einzelheiten stehen unter [Rollen und Berechtigungen](../administration/roles.md).
