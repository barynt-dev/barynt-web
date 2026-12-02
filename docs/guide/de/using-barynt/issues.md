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

Jedes Feld einer Aufgabe ist ein **Widget**, wie auf einem [Dashboard](dashboards.md). Es gibt zwei Arten: **Eigenschaften** (Typ, Status, Priorität, Zuständig, Labels, die Planungsfelder und die Details) und **Inhalte** (Titel, Beschreibung, Unteraufgaben, Beziehungen, Anhänge, Kommentare, Aktivität). Hauptspalte und Seitenleiste sind jeweils ein Widget-Raster.

Mit **Ansicht anpassen** im Kopf der Aufgabe änderst du die Anordnung. Genauso geht es, wenn du ein Widget etwa eine Sekunde **gedrückt hältst**, mit der Maus oder dem Finger: auf einer freien Stelle, einer Überschrift oder einem Tab. Auf Buttons, Links, Listenzeilen und in Texten, die du bearbeiten kannst, auch dem Titel der Aufgabe, passiert dabei nichts. Solange du das tust, lassen sich die Felder selbst nicht bearbeiten. In diesem Modus kannst du:

- **Widget verschieben:** Ziehe es an eine beliebige Stelle, in seiner Spalte oder in die andere. Ein gestrichelter Platzhalter zeigt, wo es landet. Mit der Tastatur: Widget fokussieren, `↑`/`↓` verschieben es im Bereich, `←`/`→` in einen anderen. Auf dem Touchscreen beginnst du das Ziehen seitlich; nach oben oder unten wischen scrollt.
- **Größe ändern** mit dem Schalter an seiner Unterkante. **XS** ist eine Spalte, **S** zwei, **M** vier, **L** sechs, **W** die ganze Zeile. Die Hauptspalte hat acht Spalten, die Seitenleiste vier. Eigenschaften bieten S, M und W und haben eine feste Höhe; Inhalte bieten M, L und W und wachsen mit ihrem Inhalt. Den Titel gibt es in M, L und W, so passen Eigenschaften daneben. Typ, Status, Priorität, Zuständig, Fälligkeit und Story Points gibt es zusätzlich in **XS**: eine kleine Kachel nur mit Symbol und Wert. Ein XS-Widget hat keinen Schalter; klicke es an, um die Größe zu ändern.
- **Bearbeiten:** Klicke ein Widget an, um ihm einen eigenen Titel, einen Stil wie auf dem Dashboard (**Standard** ohne Karte, **Getönt**, **Verlauf**, **Voll**) und Farben zu geben: der **Akzent** färbt das ganze Widget; danach können **Hintergrund** (wo das Widget einen hat), **Titel**, **Symbol** und **Text** eigene Farben bekommen. Ein erneuter Akzent setzt diese zurück. Die Palette bietet außerdem **On surface**, die neutrale Textfarbe. Ein Verlauf hat einen dünnen Rahmen und eine **Startfarbe** und **Endfarbe** mit jeweils eigener **Deckkraft**. Der Deckkraft-Regler steht unter den Farben des Reiters **Hintergrund** bzw. **Startfarbe**/**Endfarbe**; die der Endfarbe erscheint, sobald sie eine Farbe hat. Beim Titel der Aufgabe färbt **Titel** den Titel selbst. Ein zweiter Klick auf die Farbe eines Teils nimmt sie wieder zurück. Eine Gruppe gibt ihre Farben an ihre Eigenschaften weiter, bei einer Tab-Gruppe lassen sich die Tab-Namen färben. Im selben Panel verschiebst du es um eine Stelle oder entfernst es.
- **Was die Größe ausmacht:** Eine Eigenschaft in **S** zeigt den Namen über dem Wert, in **M** den Wert groß, in **W** Name und Wert in einer Zeile. Ein Fälligkeitsdatum sagt dazu, wie weit es entfernt ist, und wird als **Überfällig** markiert, wenn es bei einer offenen Aufgabe verstrichen ist. Schmale Widgets stapeln die Details und lassen in Listen die Kennungen weg.
- **Ausblenden und zurückholen:** Das `×` am Widget blendet es aus; **Widget hinzufügen** in der Bearbeiten-Leiste holt es zurück. Titel, Kommentare und Aktivität lassen sich nicht ausblenden.
- **Karten einklappen:** jede Karte (Beschreibung, Anhänge, Kommentare, Details, Unteraufgaben, Beziehungen und die Blocker-Karte) klappt ihren Inhalt hinter dem Kopf weg: mit dem Pfeil rechts oder mit einem Klick auf den Kopf. Wählst du dort **Hinzufügen** oder das Stift-Symbol, klappt sie vorher auf. Eine leere Karte hat nichts zum Einklappen und zeigt keinen Pfeil. Beim Neuladen ist sie wieder offen.
- **Labels:** die Labels erscheinen getönt (ein zarter Grund in der Labelfarbe). Beim Anpassen wählst du unter **Darstellung** **Standard** oder **Karte** (mit Symbol, Name und Anzahl, einklappbar), unter **Aussehen** **Getönt**, **Gefüllt** (die Farbe selbst) oder **Umrandet**, unter **Symbol** **Ohne**, **Punkt** oder **Label-Symbol**, unter **Form** **Rund** oder **Eckig** und unter **Größe der Labels** **Klein**, **Mittel** oder **Groß**. Mehr als fünf Labels klappen hinter **+N** zusammen, ein Klick zeigt alle. Zum Hinzufügen steht am Ende ein gestricheltes **+ Label** (ohne Labels **+ Label hinzufügen**).
- **Beschreibung:** unter **Darstellung** wählst du **Standard** oder **Karte**: Kachel und Name mit einem Stift zum Bearbeiten, der Text auf eigenem Grund.
- **Anhänge:** unter **Darstellung** wählst du **Standard** oder **Karte**: Kachel, Name und Anzahl, die Dateien (bzw. das Ablagefeld) auf eigenem Grund.
- **Kommentare:** neben dem Namen stehen **Reagieren**, **Antworten** und ein **⋯**-Menü (bearbeiten, Link kopieren, löschen); an Handy und Tablet nur das Menü, **Antworten** unter dem Text. Antworten liegen auf einer Ebene, eine Linie führt vom beantworteten Kommentar zu ihnen. Eine Antwort auf eine Antwort zitiert sie in der Farbe der Person, oder nennt nur **↩ Name**, wenn sie direkt darüber steht; beim Überfahren leuchtet das Original auf. Antworten anderer auf deine Kommentare sind mit **Antwort an dich** hervorgehoben, und das Antwortfeld trägt die Farbe der Person, der du antwortest. Ein geschlossener Thread zeigt, wer wie oft und wann zuletzt geantwortet hat; ein offener die letzten zwei, die früheren auf Wunsch. Das Kommentarfeld ruht als eine Zeile, bis du es anklickst; am Handy bleibt es unten, dort schreibst du auch Antworten. In den Einstellungen des Widgets wählst du unter **Darstellung** **Standard** oder **Karte** und davon unabhängig unter **Kommentaransicht** **Threads**, **Karten** (jeder Kommentar mit seinen Antworten in einer eigenen Karte) oder **Verlauf** (alle Kommentare, Antworten und Änderungen nach Zeit auf einer Linie, mit Tagesmarken und Filter; eine Antwort zitiert, worauf sie antwortet, und wird im Kommentarfeld unten geschrieben). **Antworten** bestimmt, wie viele Antworten ein Thread von sich aus zeigt, und lange Kommentare werden nach einigen Zeilen gekürzt, außer du schaltest das ab. An Handy und Tablet öffnet Gedrückt-Halten (oder **⋯**) ein Menü von unten mit Reaktionen und allen Aktionen. Ob die ältesten oder neuesten Kommentare oben stehen, stellst du selbst ein: mit dem Knopf rechts neben der Überschrift oder unter Konto → Navigation bei **Reihenfolge der Kommentare**. Das Eingabefeld bleibt in beiden Fällen unter den Kommentaren.
- **Details:** unter **Darstellung** wählst du **Standard** (die schlichten Zeilen) oder **Karte**: Name und Kennung der Aufgabe auf einem Hintergrund deiner Wahl, jede Angabe in einer eigenen Zeile, wie bei der Karte der Unteraufgaben.
- **Ein Trenner:** seine Linie ist in der dezenten Rahmenfarbe, bis du einen **Akzent** wählst (ein zweiter Klick nimmt ihn zurück). Unter **Linie** wählst du den Stil (**Durchgezogen**, **Gestrichelt**, **Gepunktet**, **Doppelt**, **Dick**, **Auslaufend**, **Drei Punkte** oder **Ohne**, dann bleiben nur Platz und Überschrift). **Abstand** bestimmt den Platz darum: **Eng** (Standard), **Normal** oder **Weit**.
- **Der Titel:** beim Anpassen anklicken und **Pfad** (Projekt, übergeordnete Aufgabe und Kennung über dem Titel; ein Klick auf die Kennung kopiert sie) oder **Fortschritt der Unteraufgaben** einschalten (Balken darunter mit der Zahl der erledigten; bei Aufgaben ohne Unteraufgaben ausgeblendet).
- **Übergeordnet:** die Aufgabe, zu der diese gehört, als eigenes Widget wie die Blocker: als **Karte**, einzeiliges **Banner** (der Standard in neuen Layouts) oder **Liste**, mit Hintergrund und Farben wie dort. Die **Listenansicht** (bei Karte und Liste) gibt es wie bei den Unteraufgaben als **Modern** (jede Aufgabe eine eigene Zeile) oder **Klassisch** (eine Liste im Rahmen); das gilt auch für **Blocker**. Hat die Aufgabe keine übergeordnete, ist das Widget außerhalb des Anpassens ausgeblendet. Das **×** löst die Verbindung. Beziehungen zeigen sie nicht mehr; ein bereits gespeichertes Layout bekommt das Widget über **Widget hinzufügen**.
- **Widgets zur Aufgabe:** **Blocker** (offene Aufgaben, die diese blockieren, und solche, die sie selbst blockiert; als **Karte** mit allen Aufgaben, als einzeiliges **Banner** oder als **Liste** mit Symbol und Titel wie die anderen Widgets, umschaltbar in den Einstellungen des Widgets. Beim Banner legt **Warnen bei** fest, ob es **Beide Richtungen** zeigt (Standard) oder **Nur „Blockiert durch“**, also nichts zu Aufgaben meldet, die diese selbst blockiert. Der **Hintergrund** (Standard, Getönt, Verlauf, Voll) gilt für Karte bzw. Banner selbst; ohne gewählten Akzent sind sie orange für „blockiert durch“ und rot für „blockiert“), **Fortschritt** (Unteraufgaben), **Restzeit** (bis zur Fälligkeit), **Zeit im Status**, **Beteiligte** und **Aufgabenfamilie** (Elternaufgabe mit Geschwistern). Gibt es nichts zu zeigen, ist das Widget außerhalb des Anpassens ausgeblendet, in einem Tab sagt es, dass nichts da ist. Ist das zugehörige Feld im Projekt abgeschaltet, wird es nicht angeboten.
- **Unteraufgaben und Beziehungen gestalten:** Klicke das Widget beim Anpassen an und wähle unter **Darstellung** **Standard** oder **Karte** und davon unabhängig unter **Listenansicht** **Modern** (jede Aufgabe eine eigene Zeile, der Standard) oder **Klassisch** (eine durchgehende Liste im Rahmen). Die Karte zeigt Name, Zusammenfassung (bei Unteraufgaben mit Fortschrittsbalken) und die Liste auf einem Hintergrund deiner Wahl.
- **Eigene Inhalte:** **Notiz**, **Aufgabenliste** (offene Aufgaben mit gleichem Label, gleicher Zuständigkeit, gleichem Ersteller oder die zuletzt geänderten), **Links**, **Einbettung** (Website oder Bild, nur `https`) und **Kennzahl** zum Projekt. Klicke das Widget beim Anpassen an, um den Inhalt festzulegen. Er gehört zum Layout: Als Projektstandard gespeichert sehen ihn alle in jeder Aufgabe des Projekts.
- **Struktur hinzufügen:** **Widget hinzufügen** öffnet wie auf dem Dashboard eine Galerie: links die Widgets mit Suche, rechts eine Vorschau in jeder Größe. Ein Klick auf eine Vorschau fügt das Widget so hinzu. Sie bietet außerdem einen **Trenner** (eine Linie, mit Titel als Überschrift; bis zu zwölf, in Hauptspalte oder Seitenleiste), eine **Eigenschaftsgruppe** (Eigenschaften wählen) und **Tabs** (mindestens zwei Inhalte wählen). Ein neuer Trenner steht am Ende der Hauptspalte; zieh ihn an seinen Platz.
- **Eigenschaften gruppieren:** Halte eine Eigenschaft über eine andere, bis die Vorschau erscheint, und lass los. Beide teilen sich dann ein Widget; weitere Eigenschaften ziehst du hinein. Eine Gruppe kann außerdem ein Symbol vor ihrem Titel tragen. Beim Anpassen steht über der Gruppe eine Zeile mit ihrem Namen und **Auflösen**. Ziehst du am Namen, verschiebst du die ganze Gruppe; ein Klick darauf oder **Gruppe bearbeiten** im Panel einer ihrer Eigenschaften öffnet die Einstellungen: Titel, Symbol, Größe, Anordnung, Spalten (nebeneinander: höchstens 2, 3 oder 4), Namen ein- oder ausgeblendet, Trennlinien, Hintergrund und Akzent. Unter **Darstellung** gibt es **Standard** oder **Karte**: der Hintergrund rundum, jede Eigenschaft als Kachel darauf; eine Kopfzeile gibt es nur, wenn die Gruppe einen Titel oder ein Symbol hat. Auch ein Klick auf jede freie Stelle der Gruppe, die keine ihrer Eigenschaften ist, öffnet die Einstellungen.
- **Inhalte in Tabs legen:** Halte ein Inhalts-Widget über ein anderes, bis die Tab-Vorschau erscheint. Lässt du ein Widget auf einer Tab-Leiste fallen, bekommt es dort einen eigenen Tab; auf einem geöffneten Tab kommt es dazu. Ziehe einen Tab seitlich, um ihn umzusortieren (`Alt` + `←`/`→`), auf eine andere Tab-Leiste, um ihn dorthin zu verschieben, oder aus der Leiste heraus, damit er wieder zu Widgets wird; genauso kannst du das Widget aus dem Inhalt eines Tabs herausziehen. Ein Tab ohne Widget verschwindet, und bleibt nur einer übrig, verschwindet die Leiste und er ist wieder ein normales Widget. Doppelklick oder `F2` benennt ihn um.
- **Zahlen an den Tabs:** Kommentare, Unteraufgaben (erledigt/gesamt) und Beziehungen zeigen ihre Anzahl als Badge. Unteraufgaben und Beziehungen fügst du in einem Tab über die letzte Zeile der Liste hinzu, bei leerer Liste über den gestrichelten Button. Lässt sich eine Leiste scrollen, verblasst sie an der Seite, an der es weitergeht.
- **Tab-Gruppe gestalten:** Beim Anpassen öffnet ein Klick auf jede freie Stelle der Gruppe (nicht auf einen Tab oder ein Widget darin) wie bei einem Widget die Einstellungen. Sie bieten Tab-Stil (Unterstrich, Pillen, Segmente), Tab-Breite, Symbole in Tabs (von sich aus an, wenn Kommentare, Aktivität oder Details dabei sind), Tab-Namen, Hintergrund und Akzent, für Tabs in der Hauptspalte auch die Größe.

Das Layout gilt immer für **alle Aufgaben eines Projekts**, nie für eine einzelne. Es gibt **zwei Versionen**: eine **mit Seitenspalte** (Issue-Seite am Desktop, großer Dialog) und eine **ohne** (Handy, Tablet und Seitenpanel). Auf Seite und Dialog wählst du beim Anpassen oben **Desktop** oder **Handy**: **Handy** zeigt eine Vorschau in Handybreite, in der du diese Version einrichtest. Im Seitenpanel, auf dem Tablet und auf dem Handy bearbeitest du nur die Version ohne Seitenspalte. Speichern sichert alle Versionen, die du geändert hast. Solange es für die Version ohne Seitenspalte nichts Eigenes gibt, sieht sie aus wie die andere. **Für mich speichern** merkt es sich nur für dich, **Abbrechen** stellt den zuletzt gespeicherten Stand her. `Esc` tut dasselbe und fragt vorher, wenn etwas verloren ginge. Wird das Panel geschlossen, sind ungespeicherte Änderungen weg. Projekt-Admins können es mit **Als Projektstandard speichern** für das ganze Projekt festlegen, auch ohne vorher etwas zu ändern; Workspace-Inhaber und -Admins als Standard für den Workspace. Dein eigenes Layout geht vor dem des Projekts, das des Projekts vor dem des Workspaces. Wer einen Standard speichert, folgt danach selbst diesem Standard. Im Seitenpanel und auf dem Handy gibt es keine Seitenleiste; ihre Widgets stehen direkt unter dem Titel. Felder, die im Projekt abgeschaltet sind (_Projekteinstellungen → Felder_), bleiben unabhängig vom Layout verborgen.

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
