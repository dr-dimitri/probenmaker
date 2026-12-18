# Vorschläge ohne GitHub-Konto

## Versand und Prüfung

Der Standardbuild nutzt die [öffentliche Einreichungs-API](https://probenmaker-eingang.gvcqd9g8bz.chatgpt.site). In der App unter **Aufgabe ansehen → Änderung vorschlagen** die Felder auswählen und **Zur Prüfung senden** anklicken. Erst diese Bestätigung startet den Versand. Die Redaktion erhält nur den gewählten Vorschlag mit technischen Kennungen. Niemals personenbezogene Daten einreichen. Eine Änderung in einer Probe bleibt bei der Probe.

Unter **Poolstand und Sicherung** steht nach der Bestätigung zunächst **Privat eingegangen · Abholung ausstehend**. Der Inhaber startet die [einmalige Abholung](https://github.com/dr-dimitri/probenmaker-eingang#vorschläge-einmalig-abholen) bei Bedarf über **Actions → Private Vorschläge abholen → Run workflow** auf `main`. Nach der Abholung erscheint **Zur Prüfung eingegangen**. Der Statusabruf benötigt ein zufälliges Geheimnis je Vorschlag und gibt keine Aufgabeninhalte zurück. Bei fehlender Verbindung bleibt der JSON-Export verfügbar.

1. Im [privaten Posteingang](https://github.com/dr-dimitri/probenmaker-eingang/issues) die verlinkte JSON-Datei öffnen. Die Datei liegt auf einem eigenen Branch unter `vorschlag/<ID>`. Zur Ablehnung das Issue als **nicht geplant** schließen.
2. Zum Annehmen die gewünschten Felder in der [privaten Redaktion](https://github.com/dr-dimitri/probenmaker-redaktion) prüfen und wie im [Freigabeablauf](synchronisation.md#eine-änderung-freigeben) beschrieben einen neuen Journaleintrag erstellen. Das Eingangs-Issue als **erledigt** schließen. Für den Statusabgleich die Abholung erneut starten. Der Dienst prüft bestehende Issues frühestens eine Stunde nach ihrem letzten Abgleich.
3. Nur die persönliche Freigabe des geprüften Redaktionscommits startet die Veröffentlichung. Weder ein Vorschlag noch das Schließen des Issues gibt Aufgaben frei. Für die App zählen ausschließlich die Übernahmebestätigungen im signierten Pool.

## Zugriffsrechte und Betrieb

Der [Worker](../server/inbox/worker.ts) hat keinerlei Zugang zu GitHub. Er speichert die Warteschlange in einer privaten D1-Datenbank. HTTPS-Apps sowie lokale Vorschauen auf localhost oder 127.0.0.1 können Vorschläge einreichen. Die API hat keine öffentlich abrufbare Liste. Der Inhaber und die Betreiber der verwendeten Infrastruktur sind beim Umgang mit vertraulichen Inhalten zu berücksichtigen.

- Die App löst eine SHA-256-Rechenaufgabe mit 16 führenden Nullbits. Die signierte Herausforderung bindet Inhalt, Zeit, Zufallswert, Herkunft, Statusgeheimnis und Dienstadresse für höchstens fünf Minuten. Der HMAC-Schlüssel wird in der privaten Datenbank erzeugt. Eine gelöste Aufgabe kann keinen zweiten Auftrag anlegen. Das Verfahren erschwert automatisierten Massenversand, es ist kein Nachweis der Identität.
- Eine [D1-Transaktion](https://developers.cloudflare.com/d1/worker-api/d1-database/#batch) reserviert Kapazität und speichert die Nutzdaten in Blöcken. Pro Minute gelten 80 Prüf- oder Sendeanfragen je Herkunft und 400 insgesamt. Fehlt die von der Plattform gesetzte Herkunftsadresse, gilt ein gemeinsames Limit. Pro Stunde gelten 20 Einreichungen je Herkunft, 10 je Aufgabe, 120 Tickets insgesamt und 12 neue Aufträge. Pro Tag sind höchstens 40 neue Aufträge und 40 neue Issues vorgesehen. Die Warteschlange enthält höchstens 20 offene Aufträge. Ein Vorschlag umfasst höchstens 4 MiB und 80 Änderungen.
- Der Abholworkflow signiert jeden einzelnen Abruf mit `INBOX_SIGNING_KEY` (P-256, Base64-PKCS#8). Der öffentliche Gegenpart `INBOX_VERIFY_KEY` (Base64-SPKI) liegt in den Sites-Umgebungsvariablen. Signierte Abrufe sind an Methode, Adresse, Inhalt, Zeit und einmalige Kennung gebunden. Der Schlüssel ist unabhängig vom Signierschlüssel des veröffentlichten Aufgabenpools.
- Der [Abholer](../server/inbox/collector.ts) prüft den signierten Poolstand und die eingereichte Aufgabe einschließlich Bilddaten und Druckmaßen. Er legt genau eine JSON-Datei und ein privates Issue an. Serielle Läufe und die Vorschlags-ID verhindern Duplikate bei Wiederholung. Der [kurzlebige GitHub-Token](https://docs.github.com/en/actions/concepts/security/github_token) hat nur Inhalts- und Issue-Schreibzugriff im privaten Eingang. Die PR-Genehmigung durch Actions ist deaktiviert. Redaktion und Lesepool erhalten keine automatischen Schreibzugriffe aus dem Eingang.
- Nach erfolgreicher Abholung oder Ablehnung entfernt der Worker den Vorschlagsinhalt aus D1. Die private GitHub-Datei bleibt erhalten. Der Worker entfernt Herkunftskennungen nach Ablauf der Stunde bei der nächsten Einreichung oder Abholung. Abgeschlossene Statusdaten löscht er nach 90 Tagen bei der nächsten Abholung.
- `INBOX_ENABLED=false` in den GitHub-Variablen des Posteingangs stoppt die Abholung. `WRITE_ENABLED=false` in Sites stoppt neue Eingänge und Abholungen ab dem nächsten Deployment. Das Lesen bereits gesendeter Statusmeldungen bleibt möglich. Ein manueller Lauf dauert höchstens drei Minuten und bearbeitet bis zu 20 Einträge. Es wurde kein kostenpflichtiger Tarif aktiviert. Die übrige Nutzung des gemeinsamen Actions-Kontingents ist separat zu berücksichtigen.

### Aktualisieren

`node scripts/build-inbox.mjs <Sites-Checkout> <Eingangs-Checkout>` erzeugt die beiden getrennten Bundles, kopiert die SQL-Migration und den Workflow. Den Worker über Sites mit D1-Bindung `DB` und dem vorhandenen Projekt veröffentlichen. Das private Eingangsrepository enthält die gepinnte Bildbibliothek und das Abholprogramm. Bei einem Wechsel des öffentlichen Poolprüfschlüssels auch das Abholprogramm aktualisieren. `VITE_INBOX_ORIGIN` überschreibt die Adresse im Browser-Build. Ein leerer Wert schaltet den direkten Versand ab, sofern kein Turnstile-Schlüssel gesetzt ist.

`npm run test:service` prüft die Transaktionen und die Abholung mit einem simulierten GitHub-Dienst. `npm run test:flow` prüft auch den browserübergreifenden Versand über zwei getrennte lokale Adressen. Beide laufen ohne externe Netzwerkverbindung.

## Alternative für einen eigenen Server

Der folgende Node-Dienst mit Turnstile ist eine gesonderte Betriebsart. Er verlangt ein geschütztes Redaktionsrepository und ist im gehosteten Betrieb deaktiviert.

### Grenzen vor der Freischaltung

Der Dienst ist für eine private Testumgebung auf einem einzelnen, fest budgetierten Server ausgelegt. Alle Prozesse verwenden dieselbe lokale SQLite-Datei mit Transaktionen und Schreibsperre. Keine Replik mit eigener Datenbank, kein Netzdateisystem und keine automatische Skalierung. Ohne funktionierende Datenbank oder Bot-Prüfung entstehen keine Aufträge. Der Leseweg für Aufgaben und die lokale App brauchen diesen Dienst nicht.

| Grenze | Standard |
| --- | --- |
| Anfrage | 4 MiB, eine Aufgabe, höchstens 80 Feldoperationen |
| Herkunft | 80 Versuche pro Minute, 20 Aufträge pro Stunde |
| Aufgabe | 10 Anträge pro Stunde |
| Global | 12 neue Aufträge pro Stunde, 40 pro 24 Stunden, 20 wartende |
| GitHub | ein schreibender Prozess, höchstens 40 neue PRs und zugehörige Eingangsprüfungen in 24 Stunden |

Der Probelauf verwendet ausschließlich lokale Simulationen und kostet 0 Euro an externen Aufrufen. Für den Betrieb ist das zusätzliche Ausgabenlimit 0 Euro. Vor Aktivierung die enthaltenen CI-Minuten und das feste Hostingkontingent prüfen, bei Bedarf die Grenzen senken und kostenpflichtige Überschreitungen im Anbieterkonto sperren. Die PR-Prüfung ist auf fünf Minuten je Lauf beschränkt. Keine automatische Tarifumstellung. Ab 80 Prozent des täglichen Limits wird nur eine aggregierte Warnung ausgegeben. Ein voller Zähler liefert 429 mit Wartehinweis. Ausfälle führen zu 503.

Die Herkunft ist ein kurzzeitig gespeicherter HMAC der vom vertrauenswürdigen Transport ermittelten Adresse. Keine vom Client gelieferten Weiterleitungsheader zulassen. Rohadressen, Inhalte und Tokens auch in Proxy-Logs ausschließen. Einwegnachweise nach der [Turnstile-Prüfung](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/) zusätzlich transaktional gegen Wiederverwendung sperren. Der Client erzeugt vor dem Senden ein zufälliges Statusgeheimnis. Die Datenbank hält nur seinen Hash.

### Isolierte Prüfung

`npm run test:service` startet nach der Vorbereitung unter macOS mit eigenem Sandboxprofil und unter Linux in einem separaten Netzwerk-Namespace. Ausgehende Internetverbindungen sind gesperrt. Der Prozess bekommt ein leeres Profil ohne Git-Zugänge und ohne produktive Konfiguration. Fehlt die Isolation, endet die Prüfung vor der ersten simulierten Einreichung mit einem Fehler. Die Simulation verwendet mehrere Verbindungen zur gleichen temporären Datenbank, eine kontrollierte Uhr und lokale Funktionsaufrufe.

### Betrieb in der Testumgebung

Den Dienst mit Node 24 oder neuer und `npm run service` hinter einem lokalen HTTPS-Proxy starten. Nur `/api/proposals` und `/api/status/<ID>` an `127.0.0.1:8791` weiterleiten. Den Header `X-Real-IP` aus der tatsächlichen Verbindung setzen und eingehende Fremdwerte ersetzen. Lesezugriffe auf den Aufgabenpool gehen direkt an die Datenadresse.

* `REVIEW_DIR` enthält die geschützte Warteschlange und eine schreibgeschützte, aktuell gehaltene Kopie von `approved/`. Der Dienst benötigt ein dauerhaftes, lokales Volume. Das Projektverzeichnis darf kein öffentliches Webverzeichnis sein.
* `APP_ORIGIN` ist der genaue HTTPS-Ursprung der App. `ORIGIN_HMAC` und `TURNSTILE_SECRET` sind serverseitige Geheimnisse. In der App ist nur der öffentliche Widget-Schlüssel zulässig.
* `GH_APP_ID`, `GH_INSTALLATION` und `GH_APP_KEY` stammen von einer nur im privaten Redaktionsprojekt installierten GitHub App. Die [Installationstoken](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-an-installation-access-token-for-a-github-app) werden auf dieses Repository, Inhalte und Pull Requests beschränkt. Keine Workflow- oder Administrationsrechte. Den Hauptbranch mit verpflichtendem Review schützen, auch gegen die App. Nur die App darf unter `vorschlag/` schreiben. Keine Ausnahmen oder automatische Zusammenführung.
* Ohne `WRITE_ENABLED=true` oder bei vorhandener Datei `REVIEW_DIR/STOP` werden keine neuen Aufträge oder GitHub-Zugriffe gestartet. Bereits bestätigte Aufträge bleiben gespeichert. Konto- und Kostengrenzen vor dem Einschalten überprüfen.

Bei einem Abbruch findet der nächste Prozess die bekannten Ressourcen über die Vorschlags-ID. Der Dienst erstellt ausschließlich einen Entwurfs-PR mit einer hinzugefügten Datei in `inbox/`. Bereits geschlossene PRs werden nicht neu angelegt. [GitHub-Wartehinweise](https://docs.github.com/en/rest/using-the-rest-api/best-practices-for-using-the-rest-api#handle-rate-limit-errors-appropriately) sperren die gemeinsame Warteschlange. Die Prüfung nach einem Merge läuft bis zur signierten Veröffentlichung weiter.

### Versand mit Turnstile

Der öffentliche Widget-Schlüssel `VITE_TURNSTILE_SITE_KEY` wählt beim Build den lokalen API-Pfad und die Turnstile-Prüfung aus. Erst „Zur Prüfung senden“ speichert die bestätigte Auswahl und startet die Bot-Prüfung. Bei unklarer Antwort fragt die App zuerst nach dem vorhandenen Auftrag. Ein abgelaufener Nachweis erfordert eine neue Prüfung. Die Übersicht unter „Poolstand und Sicherung“ zeigt eingereichte und lokal gespeicherte Vorschläge einschließlich ihrer Kennungen. Das Ergebnis einzelner Felder stammt ausschließlich aus der signierten Veröffentlichung.
