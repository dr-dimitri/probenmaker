# Optionaler Einreichungsdienst

## Grenzen vor der Freischaltung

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

## Isolierte Prüfung

`npm run test:service` startet nach der Vorbereitung unter macOS mit eigenem Sandboxprofil und unter Linux in einem separaten Netzwerk-Namespace. Ausgehende Internetverbindungen sind gesperrt. Der Prozess bekommt ein leeres Profil ohne Git-Zugänge und ohne produktive Konfiguration. Fehlt die Isolation, endet die Prüfung vor der ersten simulierten Einreichung mit einem Fehler. Die Simulation verwendet mehrere Verbindungen zur gleichen temporären Datenbank, eine kontrollierte Uhr und lokale Funktionsaufrufe.

## Betrieb in der Testumgebung

Den Dienst mit Node 24 oder neuer und `npm run service` hinter einem lokalen HTTPS-Proxy starten. Nur `/api/proposals` und `/api/status/<ID>` an `127.0.0.1:8791` weiterleiten. Den Header `X-Real-IP` aus der tatsächlichen Verbindung setzen und eingehende Fremdwerte ersetzen. Lesezugriffe auf den Aufgabenpool gehen direkt an die Datenadresse.

* `REVIEW_DIR` enthält die geschützte Warteschlange und eine schreibgeschützte, aktuell gehaltene Kopie von `approved/`. Der Dienst benötigt ein dauerhaftes, lokales Volume. Das Projektverzeichnis darf kein öffentliches Webverzeichnis sein.
* `APP_ORIGIN` ist der genaue HTTPS-Ursprung der App. `ORIGIN_HMAC` und `TURNSTILE_SECRET` sind serverseitige Geheimnisse. In der App ist nur der öffentliche Widget-Schlüssel zulässig.
* `GH_APP_ID`, `GH_INSTALLATION` und `GH_APP_KEY` stammen von einer nur im privaten Redaktionsprojekt installierten GitHub App. Die [Installationstoken](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-an-installation-access-token-for-a-github-app) werden auf dieses Repository, Inhalte und Pull Requests beschränkt. Keine Workflow- oder Administrationsrechte. Den Hauptbranch mit verpflichtendem Review schützen, auch gegen die App. Nur die App darf unter `vorschlag/` schreiben. Keine Ausnahmen oder automatische Zusammenführung.
* Ohne `WRITE_ENABLED=true` oder bei vorhandener Datei `REVIEW_DIR/STOP` werden keine neuen Aufträge oder GitHub-Zugriffe gestartet. Bereits bestätigte Aufträge bleiben gespeichert. Konto- und Kostengrenzen vor dem Einschalten überprüfen.

Bei einem Abbruch findet der nächste Prozess die bekannten Ressourcen über die Vorschlags-ID. Der Dienst erstellt ausschließlich einen Entwurfs-PR mit einer hinzugefügten Datei in `inbox/`. Bereits geschlossene PRs werden nicht neu angelegt. [GitHub-Wartehinweise](https://docs.github.com/en/rest/using-the-rest-api/best-practices-for-using-the-rest-api#handle-rate-limit-errors-appropriately) sperren die gemeinsame Warteschlange. Die Prüfung nach einem Merge läuft bis zur signierten Veröffentlichung weiter.

## Versand aus der App

Nur der öffentliche Widget-Schlüssel `VITE_TURNSTILE_SITE_KEY` schaltet beim Build den optionalen Versandknopf frei. Ohne Schlüssel bleibt „JSON exportieren“ verfügbar. Erst „Zur Prüfung senden“ speichert die bestätigte Auswahl und startet die Bot-Prüfung. Bei unklarer Antwort fragt die App zuerst nach dem vorhandenen Auftrag. Ein abgelaufener Nachweis erfordert eine neue Prüfung. Die Übersicht unter „Poolstand und Sicherung“ zeigt eingereichte und lokal gespeicherte Vorschläge einschließlich ihrer Kennungen. Das Ergebnis einzelner Felder stammt ausschließlich aus der signierten Veröffentlichung.
