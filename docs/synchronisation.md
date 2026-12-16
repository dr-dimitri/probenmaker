# Synchronisation

## Datenformat 1

Die verbindlichen, strikten JSON-Schemas stehen in `src/sync/contract.ts`. Aufgaben behalten ihre ID bis über eine Löschung hinaus. Nur eine redaktionelle Wiederherstellung darf eine reservierte ID reaktivieren. Jeder Block trägt innerhalb der Aufgabe eine feste ID. `order` enthält die geordnete Liste dieser IDs. Neben `title`, `prompt`, `points`, `topicId` und dem optionalen `half` gibt es Felder wie `blocks/b1/rows`. Zeilen, Spalten und andere Listen ohne IDs sind jeweils ein Feld.

SHA-256 verarbeitet UTF-8 von kompaktem JSON nach ECMAScript mit rekursiv nach UTF-16 sortierten Objektschlüsseln. Arrays behalten ihre Reihenfolge. Das Format umschließt den Wert mit `[1,Wert]`, ein fehlendes Feld ergibt `[1]`. Der Feldvergleich verwendet nur den dauerhaft gespeicherten Hash der gemeinsamen Fassung. Eine unbekannte Basis hat den Hash `null`. Bearbeitungsnummern zählen lokale Eingaben je Feld, unabhängig von der zentralen Revision und der Formatversion.

Ein vollständiger Stand hat `previous: null`, eine Änderung nennt die Vorgängerrevision. Beispiel für eine Löschung ohne Bestätigung

```json
{"version":1,"revision":3,"previous":2,"tasks":[],"deleted":["beispiel"],"receipts":[]}
```

Die Tests in `src/sync` enthalten ausführbare Beispiele für Aufgaben, Vorschläge und Übernahmebestätigungen. Bestehende Aufgaben- und Probendateien bleiben eigenständige Formate.

## Redaktionelle Vorschau

Im Aufgabenpool unter „Aufgabe ansehen“ die Änderung auswählen. Die JSON-Datei enthält genau einen Vorschlag für eine Aufgabe. Für neue Aufgaben ist eine vollständige Auswahl erforderlich. Bei geänderten Aufgaben lassen sich einzelne Felder auswählen. Änderungen an Blöcken und Reihenfolge werden in der Redaktion als Gruppe geprüft.

`npm run pool:review -- stand.json eingang.json prompt title` zeigt den Vergleich und die mögliche Teilannahme für Auftrag und Titel. Ohne Feldliste werden alle Felder geprüft. Der private Prüfstand enthält den vollständigen Stand als `pool` und die nach Vorschlags-ID indizierten Entscheidungen als `decisions`. Eine Vorschau verändert keine Datei. Identische Feldwerte erscheinen als `equal`, fremde Änderungen als `conflict`, bereits bearbeitete Felder als `processed`. Nur die Redaktion gibt Änderungen frei.
