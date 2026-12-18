# Vorschläge ohne GitHub-Konto

## Versand und Prüfung

Der Standardbuild nutzt die [öffentliche Einreichungs-API](https://probenmaker-eingang.gvcqd9g8bz.chatgpt.site).
Unter **Aufgabe ansehen** für eigene Aufgaben **Aufgabe vorschlagen** wählen. Die Vorschau und alle Bilder prüfen und **Ganze neue Aufgabe auswählen** markieren. Bei einer Änderung an einer vorhandenen Aufgabe unter **Änderung vorschlagen** die gewünschten Felder auswählen. Erst **Zur Prüfung senden** übermittelt die Auswahl und technische Kennungen. Keine personenbezogenen Daten einreichen. Bei fehlender Verbindung bleibt der JSON-Export verfügbar.

Unter **Poolstand und Sicherung** steht nach der Bestätigung zunächst **Privat eingegangen · Abholung ausstehend**. Der Statusabruf benötigt ein zufälliges Geheimnis je Vorschlag und gibt keine Aufgabeninhalte zurück.

### Sammelversand aus dem Editor

**Geänderte Aufgaben** bündelt den offenen Entwurf und die lokalen Änderungen aller Fächer. Weitere gespeicherte Proben lassen sich hinzunehmen. Pro Aufgabenkennung wählt die Lehrkraft eine Fassung. Der Vergleich zeigt die zentrale Aufgabe und den Vorschlag. Die App hält die angezeigten Inhalte für die Auswahl fest, selbst wenn ein anderer Tab den Aufgabenpool ändert.

Der Versand verwendet das bestehende Vorschlagsformat. Pro Aufgabe gibt es eine Kennung, eine separate Spamprüfung und einen eigenen Status. Neue Aufgaben können nur einzeln zur Auswahl hinzugefügt werden. Die App sendet keine Probendateien oder Kopfdaten. Die Mengenbegrenzungen gelten weiterhin je Vorschlag. Bei einer fehlgeschlagenen Prüfung fährt die App mit der nächsten Aufgabe fort. Unter **Poolstand und Sicherung** lassen sich offene Prüfungen nachholen.

### Redaktionelle Bearbeitung

1. In der privaten Redaktion [Private Vorschläge abholen](https://github.com/dr-dimitri/probenmaker-redaktion/actions/workflows/eingang.yml) auf `main` einmal mit **Run workflow** starten. Pro gültigem Vorschlag entsteht ein [privates Issue](https://github.com/dr-dimitri/probenmaker-redaktion/issues). In der App steht nun **In Prüfung bei der Redaktion**.
2. Titel, Fach, Lehrplanthema, Auftrag, Punkte, Bilder und mögliche personenbezogene Daten kontrollieren. Bei einer Änderung zeigt das Issue auch die bisherige Fassung. Über die verlinkte Originaldatei lassen sich Einzelheiten prüfen.
3. Als `dr-dimitri` allein `/freigeben` oder `/ablehnen` in einem neuen Kommentar schreiben. Die Entscheidung gilt für die gesamte Auswahl. Bearbeitete Kommentare, Pull Requests und bloßes Schließen zählen nicht. Bei einer veralteten Vorschau einen neuen Vorschlag anfordern und den alten ablehnen.
4. Die Redaktion trägt die Entscheidung ein, meldet sie an den Dienst und schließt das Issue. Die App zeigt **Abgelehnt** oder **Freigegeben · Bestätigung im Aufgabenpool ausstehend**. Erst der [signierte Pool](synchronisation.md#eine-änderung-freigeben) bestätigt die Übernahme.

## Zugriffsrechte und Betrieb

Der [Worker](../server/inbox/worker.ts) hat keinerlei Zugang zu GitHub. Er speichert die Warteschlange in einer privaten D1-Datenbank. HTTPS-Apps sowie lokale Vorschauen auf localhost oder 127.0.0.1 können Vorschläge einreichen. Die API hat keine öffentlich abrufbare Liste. Der Inhaber und die Betreiber der verwendeten Infrastruktur sind beim Umgang mit vertraulichen Inhalten zu berücksichtigen.

- Die App löst eine SHA-256-Rechenaufgabe mit 16 führenden Nullbits. Die signierte Herausforderung bindet Inhalt, Zeit, Zufallswert, Herkunft, Statusgeheimnis und Dienstadresse für höchstens fünf Minuten. Der HMAC-Schlüssel wird in der privaten Datenbank erzeugt. Eine gelöste Aufgabe kann keinen zweiten Auftrag anlegen. Das Verfahren erschwert automatisierten Massenversand, es ist kein Nachweis der Identität.
- Eine [D1-Transaktion](https://developers.cloudflare.com/d1/worker-api/d1-database/#batch) reserviert Kapazität und speichert die Nutzdaten in Blöcken. Pro Minute gelten 80 Prüf- oder Sendeanfragen je Herkunft und 400 insgesamt. Fehlt die von der Plattform gesetzte Herkunftsadresse, gilt ein gemeinsames Limit. Pro Stunde gelten 20 Einreichungen je Herkunft, 10 je Aufgabe, 120 Tickets insgesamt und 12 neue Aufträge. Pro Tag sind höchstens 40 neue Aufträge und 40 neue Issues vorgesehen. Die Warteschlange enthält höchstens 20 offene Aufträge. Ein Vorschlag umfasst höchstens 4 MiB und 80 Änderungen.
- Der Abholworkflow signiert jeden einzelnen Abruf mit `INBOX_SIGNING_KEY` (P-256, Base64-PKCS#8). Der öffentliche Gegenpart `INBOX_VERIFY_KEY` (Base64-SPKI) liegt in den Sites-Umgebungsvariablen. Signierte Abrufe sind an Methode, Adresse, Inhalt, Zeit und einmalige Kennung gebunden. Der Schlüssel ist unabhängig vom Signierschlüssel des veröffentlichten Aufgabenpools.
- Der [Abholer](../server/inbox/collector.ts) prüft den signierten Pool, die Aufgabe, Bilddaten und Druckmaße ohne GitHub-Schreibrechte. Ein zweiter Job legt die JSON-Datei und gerenderte PNGs in einem eigenen Commit unter `vorschlag/<ID>` ab. Das Issue verweist auf diesen festen Stand. Eine Wiederholung verwendet den vorhandenen Vorschlag. Das private Übergabeartefakt bleibt einen Tag verfügbar.
- GitHub erteilt dem zweiten Job Inhalts- und Issue-Schreibzugriff für das Redaktionsrepository. Die Begrenzung auf neue Vorschlagsbranches bei der Abholung und auf freigegebene Journaleinträge beim Entscheiden erfolgt im geprüften Code. Nur der Inhaber darf die Workflows oder den festgelegten App-Commit ändern. Weder Pool-Signier- noch Pool-Schreibschlüssel liegen in der Redaktion.
- Nach erfolgreicher Abholung oder Ablehnung entfernt der Worker den Vorschlagsinhalt aus D1. Die private GitHub-Datei bleibt erhalten. Der Worker entfernt Herkunftskennungen nach Ablauf der Stunde bei der nächsten Einreichung oder Abholung. Abgeschlossene Statusdaten löscht er nach 90 Tagen bei der nächsten Abholung.
- `INBOX_ENABLED=false` in der Redaktion stoppt Abholung und Entscheidungen. `WRITE_ENABLED=false` in Sites stoppt neue Eingänge und Statusänderungen ab dem nächsten Deployment. Statusabfragen bleiben möglich. Ein manueller Lauf holt höchstens 20 wartende Einträge ab. Bereits abgeholte Vorschläge belegen keine Warteschlangenplätze. Jeder Job ist auf acht Minuten begrenzt. Private Läufe nutzen das gemeinsame Actions-Kontingent.

### Aktualisieren

`node scripts/build-inbox.mjs <Sites-Checkout>` erzeugt das Worker-Bundle und kopiert die SQL-Migration. Den Worker über Sites mit D1-Bindung `DB` im vorhandenen Projekt veröffentlichen. Die [Workflow-Vorlage](../server/inbox/eingang.yml) liegt in der privaten Redaktion als `.github/workflows/eingang.yml`. Die Variable `APP_COMMIT` verweist auf einen geprüften, vollständigen Commit des öffentlichen App-Projekts. Bei Änderungen des Prüfprogramms oder der öffentlichen Poolschlüssel diesen Stand nach erfolgreicher Freigabeprüfung aktualisieren. `VITE_INBOX_ORIGIN` überschreibt die Adresse im Browser-Build. Ein leerer Wert schaltet den direkten Versand ab, sofern kein Turnstile-Schlüssel gesetzt ist.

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
