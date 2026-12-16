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

## Betrieb und Freigabe

Der App-Code und `dr-dimitri/probenmaker-redaktion` bleiben privat. Nur die geprüften Daten in `dr-dimitri/probenmaker-pool` sind für einen öffentlichen Lesezugriff vorgesehen. Die Einrichtung setzt die Freigabe dieser Sichtbarkeit voraus. Die feste Leseadresse ist `https://raw.githubusercontent.com/dr-dimitri/probenmaker-pool/main/manifest.json`. Ohne konfigurierte Schlüssel läuft die App mit der lokalen Datenbank. Keine Zugangsdaten in Vite-Variablen ablegen.

1. Im privaten Prüfprojekt die geschützte Hauptbranch mit `approved/` und `inbox/` einrichten. `docs/redaktion.yml` ist die Vorlage für die Eingangsprüfung mit einem reinen Lesetoken für die App. Nur die einzelne Datendatei aus dem PR wird gelesen. Eingereichten Code niemals ausführen. Die redaktionelle Freigabe als separaten, geprüften Commit unter `approved/00000001.json` und fortlaufend ergänzen. Das Startpaket in `src/tasks/pool.json` und bereits veröffentlichte Einträge bleiben unverändert.
2. Für eine Annahme `{"version":1,"kind":"approval","patch":…,"paths":["prompt"]}` mit dem unveränderten Vorschlag verwenden. Optional enthält `edited` die vollständige redaktionelle Zielfassung. Nur gewählte Felder dürfen abweichen. Eine direkte Pflege oder Rücknahme verwendet `{"version":1,"kind":"update","tasks":[],"deleted":["beispiel"]}`. Wiederhergestellte Aufgaben zusätzlich unter `restore` per ID benennen. Eine Ablehnung erzeugt keinen Eintrag. Der Prüfstand für die Vorschau ist der Rückgabewert von `publish` beziehungsweise `advance`.
3. Ein P-256-Schlüsselpaar außerhalb des Repositorys erzeugen. Im geschützten GitHub-Environment `pool` ausschließlich den privaten PKCS#8-Schlüssel als Base64 in `POOL_PRIVATE_KEY`, einen Lesetoken für die Redaktion und einen auf Inhalte des öffentlichen Datenrepositorys begrenzten Schreibtoken hinterlegen. Die Variablen `POOL_KEY_ID` und `POOL_KEYS` (JSON-Objekt von Schlüsselkennung auf Base64-SPKI) sowie beim App-Build `VITE_POOL_KEYS` setzen. Beim Wechsel zuerst beide öffentlichen Schlüssel ausliefern, anschließend mit dem neuen signieren. Alte Schlüssel erst nach dem Übergang entfernen.
4. Die geschützte Veröffentlichung bleibt ohne `POOL_ENABLED=true` aus. Die GitHub Action verarbeitet das Journal seriell und stündlich, prüft vor dem Wechsel alle Dateien und veröffentlicht sie zusammen mit dem signierten Manifest in einem Commit. Die letzten 32 Änderungen sind direkt adressierbar. Der vollständige Stand enthält alle Löschungen und Übernahmebestätigungen. Ein Abbruch vor dem Push belässt den bisherigen Stand. Der nächste Lauf holt unveröffentlichte Freigaben nach.

Die Trennung von Eingangsprüfung und Veröffentlichungsrechten folgt den [Sicherheitshinweisen für GitHub Actions](https://docs.github.com/en/actions/reference/security/secure-use).
