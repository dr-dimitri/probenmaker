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

`npm run pool:review -- private-data/approved eingang.json prompt title` zeigt den Vergleich und die mögliche Teilannahme für Auftrag und Titel. Ohne Feldliste werden alle Felder geprüft. Die Vorschau rekonstruiert den Zielstand aus dem privaten Freigabeordner. Für die erste Prüfung genügt ein leerer Ordner. Eine Vorschau verändert keine Datei. Identische Feldwerte erscheinen als `equal`, fremde Änderungen als `conflict`, bereits bearbeitete Felder als `processed`. Nur die Redaktion gibt Änderungen frei.

## Eine Änderung freigeben

Die [App](https://dr-dimitri.github.io/probenmaker/) und der [Lesepool](https://github.com/dr-dimitri/probenmaker-pool) sind öffentlich. Eingang, Vorschauen, Entscheidungen und Journal liegen gemeinsam in der [privaten Redaktion](https://github.com/dr-dimitri/probenmaker-redaktion).

1. [Vorschläge abholen und prüfen](einreichungen.md#versand-und-prüfung). Ein neuer Kommentar des Inhabers mit `/freigeben` übernimmt alle vorgeschlagenen Felder. `/ablehnen` schließt die Prüfung ohne Veröffentlichung ab.
2. Der Workflow vergleicht den Kommentar, das offene Bot-Issue, die unveränderliche Vorschau und den vorherigen Aufgabenstand. Er prüft Konflikte auch gegen schon freigegebene, noch unveröffentlichte Änderungen. Die Redaktion schreibt einen vollständigen `approval`-Eintrag unter `approved/` und den zugehörigen Beleg unter `decisions/` in einem Commit. Die ersten 107 Aufgaben bleiben als Revision 1 im Journal. Bereits veröffentlichte Einträge und `src/tasks/pool.json` bleiben unverändert.
3. [Freigegebenen Pool veröffentlichen](https://github.com/dr-dimitri/probenmaker/actions/workflows/pool.yml) prüft planmäßig alle 15 Minuten, ob eine neue Freigabe vorliegt. Pro Lauf wird höchstens eine Revision veröffentlicht. GitHub kann Läufe verzögern. Für eine sofortige Prüfung lässt sich derselbe Workflow manuell starten. Die App übernimmt die signierte Fassung beim nächsten Abgleich.

### Getrennte Veröffentlichung

Der Job `prepare` prüft das Journal und die Bilder ohne Signier- und Schreibschlüssel.
`npm run pool:publish -- private-data/approved public-data candidate` benötigt einen
bereits signierten Ausgangsstand. Nur bei einer neuen Revision entsteht der Ordner
`candidate`. Er enthält den öffentlichen Gesamtstand, die Änderung und eine Datei
mit Revision und Prüfsummen. GitHub bewahrt dieses öffentlich zugängliche Laufartefakt einen Tag auf.

Der Job `publish` läuft auf einer frischen Maschine ohne npm-Installation, Bilderkennung
oder privates Journal. Er prüft die Übergabe aus demselben Lauf, die bisherige Signatur,
die nächste Revision und die Prüfsummen. Nur `node scripts/sign-pool.mjs` erhält den
Signierschlüssel. Der Schreibschlüssel wird erst danach für den Lesepool verwendet.
Ein inzwischen geänderter Hauptbranch stoppt den Push. Bei einem Fehler den gesamten
Workflow erneut starten, damit GitHub abgelaufene Artefakte neu erzeugt.

Die Trennung begrenzt den Zugriff der Bild- und Aufgabenverarbeitung auf Schlüssel.
Die inhaltliche Prüfung erfolgt weiterhin im ersten Job. Schreibrechte am App-Projekt
bleiben sicherheitskritisch, weil ein geänderter Workflow die Trennung aufheben könnte.

## Betrieb und Wiederanlauf

Vor der Veröffentlichung erzeugt die Redaktion neue oder geänderte PNG- und
JPEG-Bilder aus den dekodierten Pixeln neu. Die Ausrichtung wird angewendet.
Metadaten und angehängte Dateiinhalte werden verworfen. Die private Einreichung
bleibt im Original erhalten. Sichtbare Namen oder andere persönliche Daten müssen
weiterhin vor der Freigabe geprüft werden. Der Empfangsbeleg enthält den Hash der
Einreichung und den der veröffentlichten Fassung. Eine abweichende Kodierung kann
deshalb als redaktionelle Änderung erscheinen. Bereits veröffentlichte Bilddaten
bleiben bei reinen Textänderungen identisch. Vor Updates der Bildbibliothek das
Journal gegen den letzten signierten Stand prüfen. Bei abweichenden Bytes bricht
die Veröffentlichung zum Schutz der Historie ab.

Die Veröffentlichung verlangt eine erfolgreiche Freigabeprüfung des aktuellen App-Hauptbranches. Der Veröffentlicher liest nur Journal und Belege des privaten Hauptbranches. Er prüft für den nächsten Eintrag Inhaberkennung, Issue- und Kommentarnummer, Vorschlags-ID, Befehl, Revision, vollständige Feldauswahl, Hash des Eintrags und bisherigen Aufgabenstand. Die Autorisierung des Live-Kommentars erfolgt in der privaten Redaktion. Ihr Hauptbranch gehört zur Vertrauensgrenze. Ein fehlender oder abweichender Beleg stoppt die Veröffentlichung.

Bei einem abgebrochenen Redaktionslauf den gesamten Lauf erneut starten, solange das Issue noch offen ist. Ein identischer bereits eingetragener Vorschlag erzeugt keine zweite Revision. Bei einem Konflikt die veraltete Fassung ablehnen und erneut einreichen lassen.

Ein Abbruch vor dem Push belässt den bisherigen Stand. Die letzten 32 Änderungen sind direkt adressierbar. Der vollständige Stand enthält alle Löschungen und Übernahmebestätigungen. Für eine Rücknahme eine neue, höhere Revision freigeben. Frühere öffentliche Daten bleiben in der Historie. Zum Anhalten der Veröffentlichungen die App-Variable `POOL_ENABLED` auf `false` setzen und gegebenenfalls laufende Veröffentlichungen abbrechen.

### Rechte und Schlüssel

- Für App und Redaktion hat nur der Inhaber persönlichen Schreibzugriff. Schreibrechte an Workflows, Variablen oder Freigabedateien sind sicherheitskritisch. Der [Einreichungsdienst](einreichungen.md) besitzt keine GitHub-Zugangsdaten.
- Im App-Projekt liest `REVIEW_READ_KEY` die Redaktion und `PUBLISH_KEY` schreibt in den Lesepool. In der Redaktion liest `APP_READ_KEY` den Prüfcode für die optionale [PR-Prüfung](redaktion.yml). Im Lesepool sind Actions deaktiviert.
- Der private P-256-Schlüssel liegt als Base64-kodiertes PKCS#8 im GitHub-Secret `POOL_PRIVATE_KEY` des App-Projekts. Nur der Signierschritt benötigt ihn. `POOL_KEY_ID` bestimmt die Kennung. App und Veröffentlichungsprozess verwenden dieselben [öffentlichen SPKI-Schlüssel](../src/sync/public-keys.json). Bei einem Wechsel zuerst beide Prüfschlüssel ausliefern, danach den privaten Schlüssel und die Kennung wechseln. Alte Prüfschlüssel erst nach dem Übergang entfernen.
- Der Standardbuild lädt automatisch vom öffentlichen Lesepool. `VITE_POOL_KEYS` und `VITE_POOL_ROOT` überschreiben die Standardkonfiguration für Tests oder eigene Installationen. `VITE_POOL_KEYS='{}'` schaltet den Abruf ab. Keine Zugangsdaten in Vite-Variablen ablegen.
