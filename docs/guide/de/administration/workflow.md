---
title: "Status, Prioritäten und Typen"
description: "Status, Prioritäten und Issue-Typen deines Workspace anlegen, umbenennen, umfärben, umsortieren und löschen."
sidebar:
  order: 2
---

Jeder Workspace startet mit den üblichen Status (Backlog, Todo, In Progress, In Review, Done, Canceled), Prioritäten (No priority, Low, Medium, High, Urgent) und Issue-Typen (Feature, Bug, Improvement, Task, Chore). Jede Art hat ihre eigene Seite unter **Workspace Einstellungen**: **Status**, **Prioritäten** und **Issue-Typen**, gleich neben Labels. Dafür braucht es _Status, Prioritäten und Issue-Typen verwalten_, was Owner, Admins und Manager haben, siehe [Rollen und Berechtigungen](roles.md).

![Die Seite mit den Status](../../assets/de/workflow.webp)

Änderungen gelten sofort in allen Projekten des Workspace, die den Wert verwenden. Ein Projekt kann außerdem Workspace-Werte ausschalten, die es nicht braucht, und eigene Werte anlegen, siehe [Projekteinstellungen](project-settings.md#status-prioritäten-und-typen). Wer gerade ein Board oder eine Liste offen hat, bekommt einen Hinweis, den neuen Stand zu laden.

Welche Statuswechsel erlaubt sind und was ein Issue vorher braucht, legst du auf der Seite **Workflow** fest, siehe [Workflow-Regeln](workflow-rules.md).

## Status

Die Status sind nach ihrer **Kategorie** gruppiert. Sie entscheidet, was ein Status bedeutet:

| Kategorie | Bedeutung |
| --- | --- |
| **Backlog** | Offen, noch nicht eingeplant. Neue Issues starten im ersten Backlog-Status, außer ein anderer ist als Standard markiert. |
| **Nicht begonnen** | Offen und eingeplant, aber noch nicht begonnen. |
| **In Arbeit** | Offen, es wird daran gearbeitet. Bei zwei oder mehr zählt der letzte im Dashboard als „In Review“. |
| **Erledigt** | Geschlossen und fertig. Ein Issue hierhin zu verschieben schließt es. |
| **Abgebrochen** | Geschlossen, ohne erledigt zu sein. Zählt nicht als geschaffte Arbeit. |

Mit **Neuer Status** gibst du ihm einen Namen und wählst Kategorie, Farbe und Icon (**Automatisch** nimmt das Icon der Kategorie). Der **Kurzname** erscheint, wo wenig Platz ist. Zwei Schalter legen fest, ob der Status eine eigene **Spalte im Board** bekommt und ob er der **Standard** für neue Issues ist.

Ein neuer Status landet am Ende seiner Kategorie. Zum Umsortieren ziehst du eine Zeile an ihrem Griff (oder fokussierst den Griff und nimmst `Leertaste`, die Pfeiltasten und wieder `Leertaste`). Landet sie in der Gruppe einer anderen Kategorie, wechselt der Status dorthin. Die Issues folgen: Wechselt ein Status von einer offenen Kategorie zu Erledigt oder Abgebrochen, werden seine Issues geschlossen, umgekehrt wieder geöffnet.

Ein Workspace behält immer mindestens einen offenen und einen erledigten Status, damit Issues sich weiter beginnen und abschließen lassen.

## Prioritäten

Die Prioritäten stehen von der niedrigsten zur höchsten. **No priority** bleibt immer unten: Sie lässt sich umbenennen und umfärben, aber weder verschieben noch löschen. Markierst du eine Priorität als **Dringend**, zählen Dashboards ihre Issues als dringend; die höchste nicht dringende Priorität zählt außerdem bei „Braucht Aufmerksamkeit“ mit.

Eine neue Priorität kommt ganz nach oben. Ziehst du Prioritäten in eine neue Reihenfolge, behält jedes Issue seine Priorität, ebenso gespeicherte Views und Dashboard-Filter.

## Issue-Typen

Typen haben einen Namen, eine Farbe und ein Icon. Zieh sie in die Reihenfolge, in der die Auswahl sie zeigen soll. Ein Workspace behält mindestens einen Typ.

## Schlüssel

Jeder Wert bekommt beim Anlegen einen **Schlüssel** aus seinem Namen, etwa `in_qa` für „In QA“. Der Schlüssel ändert sich nie, auch nicht beim Umbenennen. Die [API](../integrations/api.md) und [MCP](../integrations/mcp.md) nennen Status und Typen über ihren Schlüssel, so laufen Skripte nach einer Umbenennung weiter.

Prioritäten werden dagegen über ihre **Stufe** genannt (die Zahl neben dem Schlüssel, wenn du eine bearbeitest; 0 ist „No priority“). Umsortieren ändert die Stufen. Ein Skript mit einer festen Zahl sollte die aktuellen Stufen daher erst abfragen (`list_priorities` oder die Prioritäten des Workspace in der API).

## Einen Wert löschen

Klick auf den Mülleimer einer Zeile. Ein Wert, den kein Issue verwendet, wird nach einer Rückfrage gelöscht. Verwenden Issues ihn, wählst du unter **Verschieben nach**, wohin sie wechseln: Diese Issues und alle gespeicherten Views, Dashboard-Widgets und Regeln in Issue-Layouts, die den Wert nennen, wechseln zu deiner Wahl. Issues einer gelöschten Priorität wechseln zu **No priority**, außer du wählst eine andere.

> [!NOTE]
> Löschen lässt sich nicht rückgängig machen. Das [Audit-Log](audit.md) hält fest, wer Werte angelegt, geändert, umsortiert oder gelöscht hat.
