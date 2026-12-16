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
   übernehmen darfst. Halte Quelle, Bearbeitung und Lizenz fest.
2. Ermittle Fach, Lernbereich und Thema im [Themenkatalog](../src/curriculum/grade1.ts).
   Die Kennung setzt sich aus Fachkürzel und Themenziffer zusammen, etwa
   `mathematik/1.2`. Überprüfe die Zuordnung in `topicIndex`.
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
   Aufgabe ergänze stattdessen den Pool im Projekt und die [Quellen](../src/tasks/QUELLEN.md).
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
| `card` | Optional. Ausschließlich die passende Kartenkennung für eine Bearbeitung der verzeichneten LISUM-Quelle. Für weitere Quellen die Zuordnung und die Ausgabe im PDF ergänzen. |
| `blocks` | 1–8 Bausteine in Druckreihenfolge. |

## Bausteine

| `type` | Felder und Wirkung |
| --- | --- |
| `text` | `text` enthält bis zu 240 Zeichen Fließtext. Der Umbruch erfolgt automatisch. |
| `space` | `rows` von 1 bis 10. `style` ist `grid` für etwa 7 mm große Kästchen, `lines` für einfache Linien, `primary` für vierlinige Schreibzeilen oder `blank` für ein Zeichenfeld. |
| `cells` | `style` ist `boxes` für Kästchen oder `equations` für Rechnungen. `rows` enthält 1–10 Arrays mit je 1–12 Feldern. Ein Feld enthält eine Zahl von 0 bis 100, bis zu drei Zeichen oder `null`. Beispiel für eine freie Ergebnislinie ist `[[6,"+",2,"=",null]]`. |
| `pictures` | `items` enthält 1–4 Gruppen mit `symbol` und `count` von 1 bis 10. `answer` ist `count`, `letter`, `word`, `sum` oder `none`. Nur bei `sum` kommt `second` für eine zweite Bildreihe dazu, zusammen höchstens 10. Bei `none` sind bis zu 8 Symbole je Zeichenfeld möglich. |
| `pattern` | `items` enthält bis zu 10 Symbole oder `null` für eine Lücke. |
| `tens` | `filled` enthält 1–6 Anzahlen von 0 bis 10. Pro Wert erscheinen ein Zehnerstreifen und eine Ergänzungsaufgabe. |
| `counters` | `pairs` enthält bis zu 6 Paare wie `[[3,4],[5,2]]` mit Summe bis 10. `mode` ist `color` zum Ausmalen oder `read` zum Ablesen. |
| `house` | `roof` enthält die Zielzahl bis 20. `left` enthält bis zu 8 vorgegebene Summanden. Die rechte Spalte bleibt frei. |
| `image` | `alt` beschreibt das Bild in bis zu 120 Zeichen. `heightMm` reserviert 10–125 mm Höhe. `data` enthält die Bilddaten als PNG- oder JPEG-Data-URL in Base64, bis 3 Millionen Zeichen und 8 Megapixel. |

Unterstützte Symbole sind `apple`, `fish`, `sun`, `flower`, `star`, `circle`,
`square` und `triangle`. Für ein einzelnes Bild kannst du **Aufgabe anlegen**
nutzen und die Aufgabe anschließend über **Aufgabe sichern** exportieren.
Dabei werden JPEG und PNG bis 16 MiB direkt im Browser neu kodiert. Für importierte
Bilddaten entferne private Metadaten bereits vor dem Einbetten. Fremde URLs,
frei eingegebener SVG-Code und HTML werden nicht als Bilder geladen.

## Druck und Speicherung

DIN A4 im Hochformat misst 210 × 297 mm. Nach Abzug von je 15 mm Seitenrand,
17 mm Punktespalte und Innenabstand bleiben rund 156 mm Aufgabenbreite.
Bei einem Paar sind es rund 66 mm je Aufgabe. Die App prüft beim Import beide
benötigten Breiten. Bilder behalten ihr Seitenverhältnis. Eine zu hohe Aufgabe
muss in kleinere Aufgaben aufgeteilt werden. Vorschau und PDF nutzen die
gleichen Positionen, Schriftmaße und Umbrüche.

Die `.probenmaker.json` ist eine separate Sicherung einer konkreten Probe.
Version 2 bewahrt auch die eingesetzten Aufgaben, Bilddaten, abweichenden
Punkte und Umbrüche auf. Beim Öffnen entsteht ein unabhängiger Entwurf.
Der Aufgabenpool des Geräts bleibt dabei unverändert.
