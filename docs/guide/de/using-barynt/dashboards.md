---
title: "Dashboards"
description: "Zahlen und Diagramme, die beantworten: Was ist offen, was ist spät, wer hat viel zu tun, und werden wir schneller? Du ordnest sie selbst an."
sidebar:
  order: 7
  badge: Neu
---

Ein **Dashboard** macht aus den Aufgaben eines Projekts oder des ganzen Workspace ein Bild. Es besteht aus **Widgets**: kleinen Kacheln mit einer Zahl, einem Diagramm oder einer Liste. Du entscheidest, welche du willst und wo sie sitzen.

![Das Dashboard eines Projekts](../../assets/de/dashboard.webp)

## Wo du es findest

- **Workspace-Dashboard:** _Dashboard_ oben in der Seitenleiste. Es umfasst alle Projekte, die du sehen kannst.
- **Projekt-Dashboard:** der Tab _Dashboard_ (oder Seitenleisten-Eintrag) in einem Projekt.

## Ein Dashboard lesen

Zwei Schalter oben steuern alles auf der Seite:

- **Zeitraum:** 7 Tage, 30 Tage, 90 Tage oder 12 Monate. Die Trendpfeile vergleichen immer mit dem Zeitraum davor.
- **Umfang:** **Alle** zeigt das ganze Projekt oder den ganzen Workspace, **Meine** nur deine eigenen Aufgaben. _Alle_ zu sehen braucht eine Berechtigung (_Dashboard-Zahlen des ganzen Projekts sehen_). Ohne sie (der übliche Fall für Teammitglieder) siehst du deine eigenen Zahlen, und die Seite sagt es dir.

### Was die Standard-Widgets dir sagen

| Widget | Die Frage, die es beantwortet |
| --- | --- |
| **Über** | Was ist dieses Projekt, wer ist dabei, wie viele Aufgaben sind offen? |
| **Offen, In Bearbeitung, Überfällig, Geschlossen** | Die vier Zahlen, die eine Leitung zuerst prüft, jeweils mit dem Trend gegenüber dem Zeitraum davor. |
| **Status** | Wie verteilt sich die Arbeit auf Rückstand, Offen, In Bearbeitung, Erledigt? |
| **Angelegt und geschlossen** | Was hereinkam und was erledigt wurde, pro Tag, Woche oder Monat. Wo die blauen Balken die grünen überragen, wächst der Rückstau. |
| **Braucht Aufmerksamkeit** | Was gefährdet ist: überfällig, dringend und nicht zugewiesen, dringend, oder in Bearbeitung, aber seit zwei Wochen unberührt. Standardmäßig nur, was dich betrifft: dir zugewiesen, von dir erstellt oder dringend ohne Zuständige in einem Projekt, in dem du Mitglied bist. **Zeigen: Alle** im Filter-Fenster des Widgets listet jede solche Aufgabe, die das Dashboard umfasst (**Meine** im Dashboard schränkt weiterhin auf deine ein). Der Titel öffnet die ganze Aufgabenliste (mit Unteraufgaben, wie das Widget sie zählt) mit demselben Filter, und **Alle anzeigen** darunter erscheint, wenn nicht alles hineinpasst. Das Widget Aufgabenliste macht es genauso. |
| **Auslastung** | Wer wie viel offen hat, aufgeteilt in in Bearbeitung und noch nicht begonnen. |
| **Fortschrittsbalken** | Wie viel einer gewählten Menge erledigt ist, zum Beispiel alles mit dem Label `Release 2.4`. |
| **Projekte** | Jedes Projekt mit seinen offenen Aufgaben, einen Klick entfernt (Workspace-Dashboard). |

## Weitere Widgets

Klicke auf **Anpassen**, dann auf **Widget hinzufügen** (auf Tablet und Handy auf den schwebenden Plus-Knopf). Links öffnet sich ein Fenster, das nach dem Hinzufügen **offen bleibt**; das Dashboard rückt daneben ein und bleibt hell und bedienbar (unter 900 px Breite kommt das Fenster von unten). Auch die Einstellungen eines Widgets stehen daneben, ohne das Dashboard abzudunkeln. Ein Klick daneben schließt sie nicht (das tun **Fertig**, ✕ und `Esc`); ein Klick auf ein anderes Widget zeigt dessen Einstellungen. Jedes Widget ist eine Karte mit Name und Vorschau. Ein Klick darauf öffnet es im selben Fenster in Detail: eine große Vorschau, die Beschreibung, alle Größen zur Auswahl und die wichtigsten Einstellungen (Titel, was es zeigt, Hintergrund, alle Farben), die die Vorschau sofort zeigt; unter **Weitere Optionen** liegen Filter und Elemente; **Hinzufügen** setzt es ans Ende und führt zurück zu den Karten, ein Zähler zeigt, wie viele schon dazugekommen sind. Mit der Maus kannst du eine Karte, die große Vorschau im Detail oder eine der Größen (dann in dieser Größe) auch **aufs Dashboard ziehen**: Die Abdunklung verschwindet, eine gestrichelte Fläche in der Größe des Widgets zeigt, wo es landet (vor dem Widget unter dem Zeiger, ab dessen rechter Hälfte danach), und beim Loslassen steht es dort; aus dem Detail mit allem, was du eingestellt hast. Loslassen über dem Fenster oder `Esc` bricht ab. Das Suchfeld ist sofort aktiv: Tippen filtert, **↓** springt auf die Karten, die Pfeiltasten bewegen sich darüber, **Enter** öffnet die Karte, **Esc** geht einen Schritt zurück und schließt dann das Fenster. Mit den Reitern darüber wählst du eine Gruppe. Die Breite des Panels lässt sich am Rand ziehen; die Einstellungen eines Widgets haben immer dieselbe Breite (auch auf der Aufgabe), egal an welchem der beiden du ziehst, und der Browser merkt sie sich. Eigene Widgets stehen unter **Eigene Widgets**; dort bearbeitest, entfernst oder baust du sie (**Neues Widget**), alles im selben Fenster.

| Gruppe | Widgets |
| --- | --- |
| **Zahlen** | Kennzahl (offen, in Bearbeitung, überfällig, geschlossen, Durchlaufzeit und mehr), Fortschrittsbalken |
| **Diagramme** | Verteilung (Ring oder Balken nach Status, Priorität, Typ, Zuständigkeit, Label oder Projekt), Angelegt & geschlossen, Fortschritt (Burn-up), Durchlaufzeit, Cumulative Flow, Zeit je Status, Auslastung, Matrix (zwei Eigenschaften gegeneinander, als Heatmap), Alter offener Aufgaben |
| **Listen** | Braucht Aufmerksamkeit, Aufgabenliste (beliebiger Filter), Aktivität |
| **Überblick** | Über, Mitglieder, Teams, Labels, Projekte, Links, Schnellzugriff |
| **Frei** | Notiz (Ziele, Text, Links), Einbettung (eine Website oder ein Bild), Eigenes Widget |

Die meisten Widgets können einen **eigenen Filter** zusätzlich zu dem des Dashboards haben, sodass eine Kachel „nur Bugs“ zeigt, während eine andere alles zeigt.

Auch Custom Fields funktionieren in Widgets: nach ihnen filtern, eine Verteilung oder Matrix nach einem Auswahl-, Personen- oder Ja/Nein-Feld gruppieren, eine Zeitreihe danach aufteilen oder statt Issues zu zählen ein Zahlenfeld aufsummieren (zum Beispiel den Auftragswert pro Kunde). Ein Klick auf einen Teil öffnet das Board, gefiltert auf diesen Wert.

## Mach es zu deinem

Klicke oben rechts auf **Anpassen** oder halte ein Widget etwa eine Sekunde gedrückt. Jetzt kannst du:

- Ein Widget an eine neue Stelle **ziehen**.
- Seine **Größe** mit den kleinen Schaltflächen darunter ändern: **S**, **M**, **L**, **T** (hoch), **XL** oder **W** (volle Breite).
- Ein Widget anklicken und unter **Farben** den **Akzent** wählen, er färbt das ganze Widget. Danach lassen sich **Hintergrund** (außer bei **Standard** ohne Fläche), **Titel**, **Symbol** und **Text** einzeln färben; ein neuer Akzent setzt sie zurück. Die Palette bietet außerdem **On surface**, die neutrale Textfarbe. Ein Verlauf hat einen dünnen Rahmen und eine **Startfarbe** und **Endfarbe** mit jeweils eigener **Deckkraft**. Der Deckkraft-Regler steht unter den Farben des Reiters **Hintergrund** bzw. **Startfarbe**/**Endfarbe**; die der Endfarbe erscheint, sobald sie eine Farbe hat. Ein zweiter Klick auf die Farbe eines Teils nimmt sie wieder zurück.
- Es mit dem **×** in der Ecke **entfernen**: mit der Maus erscheint es, wenn du über das Widget fährst, auf Touch-Geräten ist es immer da.
- Mit _Widget hinzufügen_ weitere **hinzufügen**. Auf Tablet und Handy ist das der schwebende Plus-Knopf.
- Mit **↶** und **↷** in der Mitte der Leiste Schritte **zurücknehmen** und **wiederholen**, auch mit `⌘Z` und `⇧⌘Z`.
- Mit **Breit** und **Kompakt** prüfen, wie die Anordnung auf einem schmalen Bildschirm aussieht. Es ist dieselbe Anordnung, nur in der Breite eines Handys gezeigt.

> [!NOTE]
> Auf dem Handy fehlen Pfeile und Größenwahl am Widget, nur das × zum Entfernen bleibt. Für den Rest tippe auf das Widget: Die Einstellungen haben **Größe**, die Pfeile zum Verschieben und ebenfalls **Entfernen**.

Wenn du fertig bist, wählst du, wie gespeichert wird. Der Knopf zeigt den häufigsten Weg, die anderen liegen hinter dem Pfeil daneben; ein Punkt **Ungespeichert** zeigt, dass etwas offen ist:

| Schaltfläche | Was sie bewirkt |
| --- | --- |
| **Für mich speichern** | Deine eigene Anordnung. Alle anderen behalten die Vorgabe. |
| **Für alle speichern** | Macht dies zur Vorgabe für alle, die nichts selbst geändert haben. Braucht die Berechtigung _Standard-Dashboard-Layout festlegen_, die Workspace-Owner, Admins, Manager und Project Admins haben. |
| **Als neue View** | Behält dieses Dashboard samt Filter als eigene [View](views.md), zum Beispiel „Dashboard des Mobile-Teams“. |
| **Abbrechen** | Geht zurück zum zuletzt gespeicherten Stand. |

![Das Dashboard im Bearbeitungsmodus](../../assets/de/dashboard-edit.webp)

## Eigene Widgets

Findest du nicht, was du brauchst? Baue ein **eigenes Widget** aus Bausteinen: Zahlen, Fortschrittsbalken, Verteilungen, Zeitreihen, Matrizen und Aufgabenlisten, jeweils mit eigenem Filter. Beginne mit einer Vorlage (_Sprint-Status_ ist beliebt), gib ihm einen Namen und hake **Im Workspace teilen** an, wenn alle es in ihrer Galerie finden sollen. Ein geteiltes Widget kannst nur du ändern. Bereits platzierte Widgets bleiben, wenn das eigene gelöscht wird.

![Die Widget-Galerie](../../assets/de/widget-gallery.webp)

## Gut zu wissen

- Die **Durchlaufzeit** ist die Zeit vom Anlegen einer Aufgabe bis zu ihrem Abschluss, gezeigt als Median, P75 und P95. Es zählen nur geschlossene Aufgaben.
- Eine _geschlossene_ Aufgabe ist eine, deren Status _Erledigt_ oder _Abgebrochen_ wurde. Sie wieder zu öffnen nimmt sie aus den Geschlossen-Zahlen heraus.
- Alles auf einem Dashboard beachtet Berechtigungen: Du siehst immer nur Aufgaben aus Projekten, die du sehen kannst.
