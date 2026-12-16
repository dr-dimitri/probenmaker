# Von einer fotografierten Aufgabe in den Aufgabenpool

Eine Datei mit der Endung `.aufgaben.json` enthält eine oder mehrere Aufgaben.
Sie lässt sich über **Eigene Aufgaben → Datei importieren** in den lokalen Pool
übernehmen. Das [Beispielpaket](../output/bildaufgaben.aufgaben.json) ist direkt
importierbar. Der [mitgelieferte Pool](../src/tasks/pool.json) nutzt dasselbe
Format. Seine Kennungen sind im Editor bereits belegt.

## Eine Aufgabe vom Foto übertragen

1. Trenne gedanklich den Druckbogen von der einzelnen Aufgabe. Name, Datum, Klasse,
   Nummer, Punktefeld, Seitenränder und Gruß ergänzt die Vorlage. Lass Namen,
   Lösungen, Korrekturen und Handschrift weg. Verwende nur Material, das du
   ohne Urheber- und Lizenzhinweise in der Anwendung und auf dem Ausdruck
   verwenden darfst. Erstelle bei Bedarf eigene Aufgaben und Motive.
2. Ermittle Fach, Lernbereich und Thema im [Themenkatalog](../src/curriculum/grade1.ts).
   Die Kennung setzt sich aus Fachkürzel und Themenziffer zusammen, etwa
   `mathematik/1.2`. Überprüfe die Zuordnung in `topicIndex`.
   Entscheidend ist, was die Kinder zeigen sollen. Das Bestimmen von Artikeln
   zu Wetterwörtern gehört zu `deutsch/4.3`, die Auswertung einer Wettertabelle
   zu `hsu/3.3`. Weitere Beispiele stehen in der [Themenübersicht mit Lösungen](loesungen-deutsch-hsu.md).
3. Übertrage den gedruckten Auftrag nach `prompt`. Prüfe, welche Zahlen,
   Zeichen und Bilder tatsächlich vorgegeben sind. Markiere freie Felder in
   Zahlenreihen oder Rechnungen durch `null`. Eine gedruckte Null bleibt `0`.
4. Stelle das Material aus den unten beschriebenen Bausteinen zusammen. Bei einer
   Illustration, die sich damit nicht darstellen lässt, kann ein bereinigter
   Bildausschnitt eingebettet werden. Die App hat keine automatische Texterkennung.
   Für eine neue wiederkehrende Darstellungsform ergänze das Schema und den
   [gemeinsamen Zeichencode](../src/print/blocks.ts).
5. Löse jede Teilaufgabe einmal zur Kontrolle. Prüfe Zahlenraum, Eindeutigkeit,
   Punkte und Schreibplatz. Vergleiche die Vorschau und den PDF-Ausdruck mit
   dem Ausgangsbild. Beachte dabei auch die Lesbarkeit in Schwarz-Weiß.
6. Importiere die Datei für den eigenen Browser. Für eine dauerhaft mitgelieferte
   Aufgabe ergänze stattdessen den Pool im Projekt gemäß den [Entwicklungsanweisungen](../AGENTS.md).
   Prüfe anschließend mit `npm test`, `npm run build` und `npm run test:e2e`.

## Beispiel mit zwei Bausteinen

```json
{
  "format": "probenmaker-aufgaben",
  "version": 1,
  "grade": 1,
  "tasks": [
    {
      "id": "zahlenweg-12",
      "topicId": "mathematik/1.1",
      "title": "Zahlenweg bis 12",
      "prompt": "Fülle die Lücken. Male dann so viele Punkte wie die letzte Zahl.",
      "points": 4,
      "blocks": [
        {
          "type": "cells",
          "style": "boxes",
          "rows": [[7, null, 9, null, 11, null]]
        },
        { "type": "space", "style": "blank", "rows": 3 }
      ]
    }
  ]
}
```

## Aufbau der Datei

Maßgeblich ist das ausführbare [Zod-Schema](../src/tasks/schema.ts). Das Paket
darf bis zu 200 Aufgaben und 32 MiB enthalten. Die App weist ein Paket mit einer
doppelten, bereits belegten oder ungültigen Kennung vollständig zurück.

| Feld | Inhalt |
| --- | --- |
| `id` | Eindeutige, stabile Kennung mit 1–64 Kleinbuchstaben von a bis z, Ziffern oder Bindestrichen. Das erste Zeichen muss ein Buchstabe oder eine Ziffer sein. |
| `topicId` | Gültige Themenkennung. Sie bestimmt das Fach. |
| `title` | Kurzer Titel für Suche und Entwurf, bis 80 Zeichen. |
| `prompt` | Arbeitsauftrag im Druck, bis 150 Zeichen. |
| `points` | Ganze Zahl von 0 bis 99. Die Lehrkraft kann die Wertung im Entwurf ändern. |
| `half` | Optional. Mit `true` dürfen zwei aufeinanderfolgende passende Aufgaben nebeneinander stehen. Ein Umbruch vor der zweiten verhindert die Paarung. |
| `blocks` | 1–8 Bausteine in Druckreihenfolge. |

## Bausteine

| `type` | Felder und Wirkung |
| --- | --- |
| `text` | `text` enthält bis zu 240 Zeichen Fließtext. Der Umbruch erfolgt automatisch. |
| `space` | `rows` von 1 bis 10. `style` bestimmt die Lineatur oder mit `blank` ein leeres Zeichenfeld. Die Maße stehen in der Tabelle unten. |
| `cells` | `style` ist `boxes` für Kästchen oder `equations` für Rechnungen. `rows` enthält 1–10 Arrays mit je 1–12 Feldern. Ein Feld enthält eine Zahl von 0 bis 100, bis zu drei Zeichen oder `null`. Beispiel für eine freie Ergebnislinie ist `[[6,"+",2,"=",null]]`. |
| `pictures` | `items` enthält 1–4 Gruppen mit `symbol` und `count` von 1 bis 10. `answer` ist `count`, `letter`, `word`, `sum`, `difference` oder `none`. Bei `sum` gibt `second` die Anzahl in der zweiten Bildreihe an, zusammen höchstens 10. Bei `difference` werden von den `count` Bildern genau `second` durchgestrichen. Sonst entfällt `second`. Bei `none` sind bis zu 8 Symbole je Zeichenfeld möglich. |
| `pattern` | `items` enthält bis zu 10 Symbole oder `null` für eine Lücke. |
| `match` | `left` und `right` enthalten jeweils 2–5 Einträge. Beide Spalten müssen gleich lang sein und jeder Eintrag darf in seiner Spalte nur einmal vorkommen. |
| `choices` | `rows` enthält 1–6 Zeilen mit einem Hinweis `cue` und 2–3 verschiedenen Texten in `options` mit bis zu je 22 Zeichen. Die Kästchen bleiben leer. |
| `table` | `rows` enthält 1–6 Zeilen mit jeweils 2–5 Feldern. Alle Zeilen und die optionale Kopfzeile `headers` sind gleich breit. Überschriften haben bis zu 18 Zeichen. `null` erzeugt eine Schreibfläche. |
| `wordGrid` | `rows` enthält 2–10 gleich lange Buchstabenreihen mit je 2–12 Großbuchstaben von A bis Z, Ä, Ö oder Ü. Die 1–6 verschiedenen Suchwörter in `words` müssen je genau einmal nach rechts oder unten zu lesen sein. |
| `tens` | `filled` enthält 1–6 Anzahlen von 0 bis 10. Pro Wert erscheinen ein Zehnerstreifen und eine Ergänzungsaufgabe. |
| `counters` | `pairs` enthält bis zu 6 Paare wie `[[3,4],[5,2]]` mit Summe bis 10. `mode` ist `color` zum Ausmalen oder `read` zum Ablesen. |
| `house` | `roof` enthält die Zielzahl bis 20. `left` enthält bis zu 8 vorgegebene Summanden. Die rechte Spalte bleibt frei. |
| `walls` | `items` enthält 1–3 Zahlenmauern mit jeweils sechs Steinen. Jeder Stein ist eine Zahl von 0 bis 20 oder eine Lücke (`null`). |
| `money` | `unit` ist `euro` oder `cent`. `mode` bestimmt die Aufgabe für alle 1–4 Einträge in `rows`. |
| `prices` | `symbols` enthält zwei verschiedene Bildmotive. Zwei Einkäufe in `receipts` bestimmen die beiden Einzelpreise in Euro. |
| `image` | `alt` beschreibt das Bild in bis zu 120 Zeichen. `heightMm` reserviert 10–125 mm Höhe. `data` enthält die Bilddaten als PNG- oder JPEG-Data-URL in Base64, bis 3 Millionen Zeichen und 8 Megapixel. |

Unterstützte Symbole sind `apple`, `fish`, `sun`, `flower`, `star`, `circle`,
`square`, `triangle`, `ball`, `kite`, `ice`, `moon`, `mouse`, `tree`, `house`,
`cloud`, `rain`, `snow`, `bee`, `leaf`, `bird`, `eye`, `nose`, `ear` und `book`.
Ein Apfelbaum im Jahreslauf lässt sich mit `springTree`, `summerTree`,
`autumnTree` und `winterTree` darstellen.

Für ein einzelnes Bild kannst du **Aufgabe anlegen**
nutzen und die Aufgabe anschließend über **Aufgabe sichern** exportieren.
Dabei werden JPEG und PNG bis 16 MiB direkt im Browser neu kodiert. Für importierte
Bilddaten entferne private Metadaten bereits vor dem Einbetten. Fremde URLs,
frei eingegebener SVG-Code und HTML werden nicht als Bilder geladen.

### Verbinden, Ankreuzen, Tabellen und Suchgitter

Für beide Spalten bei `match`, den Hinweis bei `choices` und die Tabellenfelder
kannst du Text mit bis zu 48 Zeichen oder ein Bild wie `{"symbol":"nose"}`
verwenden. Bei Zuordnungen gib beide Spalten in Druckreihenfolge an. Mische die
rechte Spalte von Hand und prüfe, ob jede Zuordnung eindeutig ist. Trage die
Lösungen nur in das separate Lösungsblatt ein.

```json
{"type":"match","left":[{"symbol":"nose"},{"symbol":"ear"}],"right":["hören","riechen"]}
```

```json
{"type":"choices","rows":[{"cue":"Wolke","options":["der","die","das"]}]}
```

```json
{"type":"table","headers":["Gestern","Heute","Morgen"],"rows":[[null,"Montag",null]]}
```

```json
{"type":"wordGrid","words":["TAG","OMA"],"rows":["TO","AM","GA"]}
```

### Zahlenmauern und Geld

Bei einer Zahlenmauer folgen auf die drei Grundsteine die zwei mittleren Steine
und zuletzt die Spitze. Jede Reihe beginnt links. Jede Lücke muss sich Schritt
für Schritt durch Addieren oder Subtrahieren füllen lassen. Die App prüft die
Vorgaben beim Import.

```json
{"type":"walls","items":[[2,4,3,null,null,null],[null,4,2,null,6,13]]}
```

In einer Geldaufgabe enthält `pieces` pro Reihe 1–5 Münzen oder Scheine mit den
Werten 1, 2, 5, 10 oder 20. Die Summe und der Zielbetrag dürfen jeweils höchstens
20 betragen. Bei `count` zählen die Kinder das Geld, hier entfällt `target`.
Bei `remove` muss nach dem Streichen genau einer Münze oder eines Scheins der
Zielbetrag `target` übrig bleiben. Bei `complete` fehlt ein Betrag bis zum Ziel.
Bei `change` ist `target` der Preis und `pieces` das bezahlte Geld.

```json
{"type":"money","unit":"euro","mode":"change","rows":[{"pieces":[10,5],"target":9}]}
```

Ein Einkauf im Preisrätsel enthält die Anzahl des ersten Motivs, die Anzahl
des zweiten Motivs und den Gesamtpreis bis 20 Euro. Pro Einkauf sind insgesamt
1–3 Artikel möglich. Die beiden Einzelpreise müssen eindeutig bestimmbar,
positiv und ganzzahlig sein. Im Beispiel kostet ein zusätzlicher Ball 4 Euro.

```json
{"type":"prices","symbols":["ball","kite"],"receipts":[[1,1,9],[2,1,13]]}
```

## Schreibflächen

Eine Zeile in `rows` ist eine vollständige Schreibzeile oder eine Reihe Kästchen.
Bei `pictures` mit `answer` gleich `word` und bei `table` mit leeren Feldern
legt `writing` einen `space`-Baustein für alle Antwortflächen im selben Block fest.
Standard ist eine Zeile der Lineatur 1. Für ein Zeichenfeld eignet sich
`"writing":{"type":"space","style":"blank","rows":4}`.

| Gruppe | Lineatur | `style` | Druckmaß bei 100 % |
| --- | --- | --- | --- |
| Linien | 0 | `line0` | Vier Linien mit 6 mm Abstand und Häuschen |
| Linien | 1 | `primary` | Vier Linien mit 5 mm Abstand |
| Linien | 2 | `line2` | Vier Linien mit 4 mm Abstand |
| Linien | 3 | `line3` | Zwei Linien mit 3,5 mm Abstand |
| Linien | 4 | `lines` | Einzellinien im Abstand von 10 mm |
| Kästchen | R | `gridR` | 10 × 10 mm |
| Kästchen | 7 | `grid` | 7 × 7 mm |
| Kästchen | 5 | `grid5` | 5 × 5 mm |

Die bisherigen Kennungen `primary`, `lines` und `grid` bleiben gültig.
Die Druckmaße gelten auch bei halber Aufgabenbreite. Am Rand bleiben nur
ganze Kästchen. Bei großen Lineaturen passen eventuell weniger als zehn
Zeilen zusammen mit dem Auftrag auf eine A4-Seite.

## Druck und Speicherung

DIN A4 im Hochformat misst 210 × 297 mm. Nach Abzug von je 15 mm Seitenrand,
17 mm Punktespalte und Innenabstand bleiben rund 156 mm Aufgabenbreite.
Bei einem Paar sind es rund 66 mm je Aufgabe. Die App prüft beim Import beide
benötigten Breiten. Bilder behalten ihr Seitenverhältnis. Eine zu hohe Aufgabe
muss in kleinere Aufgaben aufgeteilt werden. Vorschau und PDF nutzen die
gleichen Positionen, Schriftmaße und Umbrüche.

Die `.probenmaker.json` ist eine separate Sicherung einer konkreten Probe.
Die Sicherung bewahrt die eingesetzten Aufgaben samt Auftrag, Bilddaten, abweichenden
Punkte und Umbrüche auf. Proben mit freien Schreibflächen verwenden Version 3.
Jede dieser Flächen hat eine eigene `spaceId` und einen `space`-Baustein.
Nur Aufgaben und ältere Themenabschnitte tragen eine `topicId`.
Version 1 und 2 bleiben lesbar. Beim Öffnen entsteht ein unabhängiger Entwurf.
Der Aufgabenpool des Geräts bleibt dabei unverändert.

## Angepasste Vorlagen bei Updates

Die Kennung einer mitgelieferten Aufgabe bleibt über Veröffentlichungen hinweg
stabil. Vergib für eine andere Aufgabe eine neue Kennung. Halte auch die
Themenkennungen und Bausteine gespeicherter Fassungen lesbar.

Beim Bearbeiten im Pool legt die App die komplette Aufgabe mit dem geänderten
`prompt` unter ihrer `id` in der bestehenden IndexedDB-Tabelle `tasks` ab.
`mergePool` führt diese Kopien beim Lesen mit den mitgelieferten Aufgaben
zusammen. Lokale Daten haben Vorrang. Ein Update schreibt keine Vorlagen in
die Tabelle und entfernt keine Einträge. Gespeicherte Proben behalten jeweils
ihre eigene Kopie.

**Aufgabe sichern** verwendet für eine angepasste Vorlage eine `.aufgaben.json`
mit `format` gleich `probenmaker-anpassung`, Version 1 und genau einer Aufgabe.
Nur diese Sicherung darf nach Bestätigung eine mitgelieferte Vorlage überlagern.
Für normale Pakete gelten weiterhin die Regeln zu doppelten Kennungen.
