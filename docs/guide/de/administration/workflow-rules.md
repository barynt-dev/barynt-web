---
title: "Workflow-Regeln"
description: "Festlegen, welche Statuswechsel erlaubt sind, was ein Issue vorher braucht und was beim Ankommen passiert."
sidebar:
  order: 3
---

Ohne Regeln kann ein Issue von jedem Status in jeden anderen wechseln. Unter **Workspace Einstellungen → Workflow** änderst du das, Status für Status: den Weg zurück in den Backlog sperren, nur Projekt-Admins Issues schließen lassen, einen Assignee verlangen, bevor die Arbeit beginnt, oder das Issue automatisch dem zuweisen, der es verschiebt. Dafür braucht es _Status, Prioritäten und Issue-Typen verwalten_, wie für die [Status](workflow.md) selbst.

![Die Workflow-Seite mit Bausteinen oben und einer Karte pro Status](../../assets/de/workflow-rules.webp)

## Bausteine

Die Seite hat zwei Teile: oben die **Bausteine**, darunter eine **Karte pro Status**, nach Kategorie gruppiert. Für eine Regel ziehst du einen Baustein auf einen Status. Am Handy oder ohne Maus tippst du den Baustein an und dann den Status. Ein Baustein, der eine Auswahl braucht (welche Status, Rollen oder Felder), fragt vorher danach. Ein Klick auf eine Regel in der Karte ändert ihre Auswahl, das **×** entfernt sie.

| Baustein | Gruppe | Was er auf seinem Status tut |
| --- | --- | --- |
| **Nur vorwärts** | Wechsel | Von hier nur zu Status weiter hinten im Board. |
| **Kein Zurück** | Wechsel | Von hier nie zurück in einen Backlog- oder nicht begonnenen Status. |
| **Nur aus …** | Wechsel | In diesen Status nur aus den gewählten Status. |
| **Von überall** | Wechsel | In diesen Status aus jedem Status, egal was die anderen Wechsel-Regeln derselben Ebene sagen. Praktisch für Canceled. |
| **Nur Rollen …** | Bedingungen | Nur Personen mit einer der gewählten Projektrollen dürfen Issues hierhin verschieben. |
| **Pflichtfelder** | Bedingungen | Ein Issue braucht die gewählten Felder (Assignee, Story Points, Schätzung, Fälligkeit, Labels), bevor es hierhin darf. |
| **Sub-Issues erledigt** | Bedingungen | Alle Sub-Issues müssen vorher geschlossen sein. |
| **Verschieber zuweisen** | Automatik | Beim Ankommen bekommt das Issue, wer es verschoben hat, falls niemand zugewiesen ist. |
| **Eltern nachziehen** | Automatik | Beim Ankommen: Sind alle Sub-Issues des Eltern-Issues in der Kategorie dieses Status, kommt das Eltern-Issue mit hierhin. Nur wenn der Verschieber es auch von Hand verschieben dürfte: Er darf es bearbeiten, und die Regeln seines Projekts erlauben den Wechsel. |

Mit dem Pfeil neben dem Namen öffnest du eine Karte und siehst **Darf weiter nach**: jeden anderen Status als Chip. Ein Tipp sperrt den Wechsel von diesem Status dorthin, ein zweiter erlaubt ihn wieder. Ein gestrichelter Chip ist durch eine andere Regel gesperrt (etwa **Kein Zurück**) und ändert sich mit ihr.

Wer den Workflow verwalten darf, kommt durch jede **Nur Rollen …**-Regel, damit sich niemand selbst aussperrt.

## Vorlagen

**Vorlage anwenden …** ersetzt die Regeln der Seite durch einen fertigen Satz. Vorlagen gehen nach Kategorie und passen so zu deinen eigenen Status:

- **Frei**: keine Regeln.
- **Mit Review**: Done nur aus dem Review-Status (dem letzten In-Arbeit-Status), kein Zurück aus dem Review, ein Assignee, bevor die Arbeit beginnt.
- **Schritt für Schritt**: einmal begonnen, nie zurück in den Backlog; Abbrechen geht immer.
- **Freigabe**: nur Projekt-Admins schließen Issues, mit Assignee und allen Sub-Issues erledigt.

Nach einer Vorlage lässt sich jede Regel ändern wie eine von Hand hinzugefügte.

## So merkt man es bei der Arbeit

- **Board**: Beim Ziehen einer Karte sind die Spalten gestreift, in die sie nicht darf. Lässt du sie dort trotzdem los, bleibt sie, wo sie war, und eine Meldung sagt warum.
- **Status-Auswahl**: Ein gesperrter Status ist ausgegraut, mit dem Grund daneben („nicht aus In Review“, „nur Project Admin“).
- **Pflichtfelder**: Statt eines Fehlers fragt ein kleines Fenster nach den fehlenden Feldern und verschiebt das Issue mit ihnen.
- **API und MCP**: Ein abgelehnter Wechsel antwortet mit `422` und dem Code `transition_not_allowed` oder `missing_fields`. Schick die fehlenden Felder in derselben Anfrage mit.

Ein Issue in ein anderes Projekt verschieben, Importe und Integrationen prüfen die Regeln nicht: Sie ordnen Werte zu, niemand hat einen Wechsel gewählt.

## Regeln in einem Projekt

Ein Projekt hat dieselbe Seite in seinen Einstellungen. Die Regeln des Workspace gelten dort auch und sind mit **Workspace** markiert. Im Projekt hinzugefügte Regeln gelten nur dort, zusätzlich zu denen des Workspace. Sie können nur weiter einschränken: **Von überall** im Projekt hebt die Wechsel-Regeln des Projekts auf, nicht die des Workspace. Eine Vorlage im Projekt ersetzt nur die eigenen Regeln des Projekts.

> [!NOTE]
> Wird ein Status gelöscht, gehen seine Regeln mit. Das [Audit-Log](audit.md) hält jede Änderung an den Regeln fest.
