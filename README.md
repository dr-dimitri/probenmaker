# Probenmaker

Browseranwendung zum Zusammenstellen von Proben für die erste Klasse in Bayern.

## Proben bearbeiten

Im **Editor** ein Fach wählen, nach Stichwörtern suchen und Themen mit dem Plus
übernehmen. Die Reihenfolge lässt sich per Pfeil ändern. Der Titel ist frei wählbar,
das Datum optional. Aufgaben und Word-Vorlagen folgen später.

**Speichern** legt den aktuellen Entwurf in IndexedDB ab. Unter **Meine Proben**
kannst du ihn wieder öffnen, als separate Kopie weiterbearbeiten oder löschen.
Änderungen an einer geöffneten Probe werden erst beim erneuten Speichern übernommen.
Der Speicher ist an Browserprofil und Webadresse einschließlich Port gebunden.
Beim Löschen der Websitedaten oder am Ende einer privaten Sitzung können Proben
verloren gehen.

Mit **Als Datei sichern** neben dem jeweiligen Eintrag lädst du eine bearbeitbare
`.probenmaker.json` herunter. **Datei öffnen** liest die Sicherung auf diesem
oder einem anderen Gerät als neuen Entwurf ein. Bestehende Proben bleiben erhalten.

**Vorschau** zeigt das schlichte A4-Layout. **PDF exportieren** lädt die aktuelle
Fassung direkt herunter, auch ohne vorheriges Speichern. Jeder Abschnitt bekommt
Platz zum Schreiben, in Mathematik mit Kästchen. Ein Entwurf ohne Themen ergibt
ein leeres Schreibblatt. Die PDF-Datei und die Schriftarten werden lokal verarbeitet.

## Ohne Internet arbeiten

Nach dem ersten vollständigen Laden der gebauten App sind auch Suche, Speichern,
Vorschau und PDF-Export offline verfügbar. Nur die Links zu den Originallehrplänen
benötigen Internet. Die App hat kein Backend und lädt keine Proben hoch.

Für den Offlinebetrieb einmal `npm run build` und dann `npm run preview` ausführen.
Alternativ den Inhalt von `dist/` auf einem statischen HTTPS-Host bereitstellen.
Der Service Worker läuft auf localhost und über HTTPS, auch in einem Unterverzeichnis.
Ein neuer Build wird aktiv, sobald alle Tabs mit der vorherigen Version geschlossen sind.

## Lehrplan und Quellen

Grundlage sind die [Stundentafel der Grundschule](https://www.gesetze-bayern.de/Content/Document/BayVSO-ANL_1)
und das [Jahrgangsstufenprofil des ISB](https://www.lehrplanplus.bayern.de/jahrgangsstufenprofil/grundschule/1).
Die zwölf Fachlehrpläne fassen Klasse 1 und 2 zusammen. Welche Themen bereits in der ersten
Klasse behandelt wurden, entscheidet die Lehrkraft. [Deutsch als Zweitsprache](https://www.lehrplanplus.bayern.de/fachlehrplan/grundschule/1/daz)
gilt für die gesamte Grundschule.

Der [Themenkatalog](src/curriculum/grade1.ts) verknüpft die Nummern der Lernbereiche
und Teilbereiche mit kurzen eigenen Bezeichnungen und Suchbegriffen. Jeder Fachlink führt
zum vollständigen LehrplanPLUS Bayern. Ein Lernbereich ohne nummerierte Unterteilung
ist selbst als Thema wählbar. Die Kennungen bleiben beim Umbenennen erhalten.

## Entwicklung

Ab Node.js 22.18 mit `npm ci` installieren. `npm run check` prüft die Typen und
`npm test` startet die Tests.

- `npm run dev` startet den lokalen Editor.
- `npm run build` erstellt die statische Anwendung unter `dist/`.
- `npm run preview` zeigt den letzten Build im Browser an.
- `npx playwright install chromium webkit` installiert die Testbrowser einmalig.
  Nach dem Build prüft `npm run test:e2e` die Desktop- und Mobilansicht.
