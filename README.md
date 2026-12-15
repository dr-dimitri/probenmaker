# Probenmaker

Browseranwendung zum Zusammenstellen von Proben für die erste Klasse in Bayern.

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
