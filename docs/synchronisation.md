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

App und [Redaktion](https://github.com/dr-dimitri/probenmaker-redaktion) bleiben privat. Der [Lesepool](https://github.com/dr-dimitri/probenmaker-pool) ist öffentlich. Sein [Manifest](https://raw.githubusercontent.com/dr-dimitri/probenmaker-pool/main/manifest.json) und alle veröffentlichten Fassungen sind ohne Anmeldung abrufbar. Vor jeder Freigabe die ausgewählten Inhalte, Bilder und mögliche personenbezogene Daten prüfen. Lokale Änderungen, ein Vorschlag unter `inbox/` und das Zusammenführen eines PR lösen keine Veröffentlichung aus.

1. Bei direkten Vorschlägen zuerst die verlinkte JSON-Datei im [privaten Posteingang](https://github.com/dr-dimitri/probenmaker-eingang/issues) prüfen. Im privaten Redaktionsprojekt genau einen neuen Eintrag unter `approved/` vorbereiten. Für Revision 1 wurde der mitgelieferte Stand von 107 Aufgaben mit `{"version":1,"kind":"update","tasks":[],"deleted":[]}` bestätigt. Danach folgt `00000002.json`. Bereits veröffentlichte Einträge und `src/tasks/pool.json` bleiben unverändert.
2. Für eine Annahme `{"version":1,"kind":"approval","patch":…,"paths":["prompt"]}` mit dem unveränderten Vorschlag verwenden. Optional enthält `edited` die vollständige redaktionelle Zielfassung. Nur gewählte Felder dürfen abweichen. Eine direkte Pflege oder Rücknahme verwendet `{"version":1,"kind":"update","tasks":[],"deleted":["beispiel"]}`. Wiederhergestellte Aufgaben zusätzlich unter `restore` per ID benennen. Eine Ablehnung erzeugt keinen Eintrag.
3. Die Eingangsprüfung des PR und die konkreten Änderungen kontrollieren. Nach dem Zusammenführen die vollständige, 40-stellige Commit-ID auf [Redaktion → main](https://github.com/dr-dimitri/probenmaker-redaktion/commits/main/) kopieren. Pro Revision eine Freigabe abschließen, bevor die nächste vorbereitet wird.
4. Im privaten App-Projekt [Pooländerung freigeben](https://github.com/dr-dimitri/probenmaker/actions/workflows/freigabe.yml) öffnen. **Run workflow** wählen, Branch `main` belassen, die Commit-ID einfügen und bestätigen. Nur das GitHub-Konto `dr-dimitri` kann diesen Stand freigeben. Hat sich der Redaktionsbranch inzwischen geändert, die neue Fassung erneut prüfen.
5. [Freigegebenen Pool veröffentlichen](https://github.com/dr-dimitri/probenmaker/actions/workflows/pool.yml) startet danach automatisch. Ein erfolgreicher Lauf der Freigabeprüfung für den aktuellen App-Commit ist erforderlich. Das signierte Manifest und die geprüften Daten werden zusammen in einem Commit veröffentlicht. Den Erfolg im Veröffentlichungslauf kontrollieren. Ohne neue Revision entfällt der zweite Job.

### Getrennte Veröffentlichung

Der Job `prepare` prüft das Journal und die Bilder ohne Signier- und Schreibschlüssel.
`npm run pool:publish -- private-data/approved public-data candidate` benötigt einen
bereits signierten Ausgangsstand. Nur bei einer neuen Revision entsteht der Ordner
`candidate`. Er enthält den öffentlichen Gesamtstand, die Änderung und eine Datei
mit Revision und Prüfsummen. GitHub bewahrt dieses private Laufartefakt einen Tag auf.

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

Der Veröffentlicher liest über die [GitHub-API für Workflow-Läufe](https://docs.github.com/en/rest/actions/workflow-runs) die letzte erfolgreiche persönliche Freigabe auf `main`. Der Titel des Laufs bindet die vollständige Commit-ID. Er lädt genau diesen Redaktionsstand. Der stündliche Wiederanlauf und ein manueller Neustart der Veröffentlichung verwenden dieselbe Freigabe. Ein identischer Stand erzeugt keinen neuen Commit. Ohne verfügbaren Freigabelauf wird nichts verteilt. Ist der Nachweis abgelaufen, kann die Redaktion den geprüften Stand erneut freigeben.

Ein Abbruch vor dem Push belässt den bisherigen Stand. Die letzten 32 Änderungen sind direkt adressierbar. Der vollständige Stand enthält alle Löschungen und Übernahmebestätigungen. Für eine Rücknahme eine neue, höhere Revision freigeben. Frühere öffentliche Daten bleiben in der Historie. Zum Anhalten der Veröffentlichungen die App-Variable `POOL_ENABLED` auf `false` setzen und gegebenenfalls laufende Veröffentlichungen abbrechen.

### Rechte und Schlüssel

- Für App und Redaktion hat nur der Inhaber Schreibzugriff. Der aktuelle Tarif bietet dort weder geschützte Branches noch [geschützte Environments](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments). Die Zugangsdaten sind Repository-Secrets. Wer Workflows im App-Projekt ändern kann, könnte diese Rechte nutzen. Der [Einreichungsdienst](einreichungen.md) verwendet deshalb ein eigenes privates Repository ohne Zugang zu diesen Projekten.
- Drei getrennte [SSH-Deploy-Keys](https://docs.github.com/en/authentication/connecting-to-github-with-ssh/managing-deploy-keys) verbinden die Projekte. In der App liest `REVIEW_READ_KEY` die Redaktion und `PUBLISH_KEY` schreibt in den Lesepool. In der Redaktion liest `APP_READ_KEY` den Prüfcode der App. Die [Eingangsprüfung](redaktion.yml) verarbeitet nur eine neue Datendatei und führt keinen eingereichten Code aus. Im Lesepool sind Actions deaktiviert.
- Der private P-256-Schlüssel liegt als Base64-kodiertes PKCS#8 in `POOL_PRIVATE_KEY` der privaten App. Nur der Signierschritt benötigt ihn. `POOL_KEY_ID` bestimmt die Kennung. App und Veröffentlichungsprozess verwenden dieselben [öffentlichen SPKI-Schlüssel](../src/sync/public-keys.json). Bei einem Wechsel zuerst beide Prüfschlüssel ausliefern, danach den privaten Schlüssel und die Kennung wechseln. Alte Prüfschlüssel erst nach dem Übergang entfernen.
- Der Standardbuild lädt automatisch vom öffentlichen Lesepool. `VITE_POOL_KEYS` und `VITE_POOL_ROOT` überschreiben die Standardkonfiguration für Tests oder eigene Installationen. `VITE_POOL_KEYS='{}'` schaltet den Abruf ab. Keine Zugangsdaten in Vite-Variablen ablegen.
