# Probenmaker auf dem Desktop

Die Desktop-App nutzt denselben React-Editor wie die Web-App. Tauri 2 öffnet ihn auf Windows x64 in WebView2 und auf macOS für Apple Silicon in WKWebView. Halte WebView2 bzw. macOS und Safari aktuell, damit die Systemdialoge und das A4-Drucklayout funktionieren.

## Entwicklung

Für beide Systeme werden Node.js ab 22.18, npm und aktuelles stabiles Rust mit Cargo benötigt. Unter Windows die Visual Studio Build Tools mit „Desktopentwicklung mit C++“, Windows SDK und die WebView2-Runtime installieren. Auf dem Mac die Xcode Command Line Tools installieren. Die [Tauri-Voraussetzungen](https://v2.tauri.app/start/prerequisites/) beschreiben die Einrichtung.

1. Im Projektverzeichnis `npm ci` ausführen.
2. Mit `npm run desktop` die Desktop-App im Entwicklungsmodus starten. Der lokale Vite-Server lauscht auf 127.0.0.1, Port 1420.
3. Mit `npm run desktop:smoke` den Start mit eingebetteten Dateien in einem eigenen Testprofil prüfen. Der Test läuft im Debug-Modus ohne Installer. Aufgaben, Schriften, Bilder und PDF-Erzeugung stehen auch ohne Verbindung zum Aufgabenpool zur Verfügung.

`npm run build` erzeugt weiterhin ausschließlich die Browser-App. Nur diese verwendet den Service Worker für Offlinebetrieb und Updates. Für den Desktop werden die Webdateien getrennt unter `dist-desktop/` erzeugt.

## Proben speichern und übertragen

Beim ersten Speichern wählst du im Systemdialog eine neue Datei mit der Endung `.probenmaker`. Weitere Änderungen speicherst du in derselben Datei. „Speichern unter …“ legt eine eigene Fassung am gewählten Ort an. Wähle dafür einen freien Dateinamen. Auch bei unverändertem Titel bleibt das Original erhalten. Die Datei enthält die Aufgaben, Bilder, Punkte, Schreibflächen und Seitenumbrüche. Eine später geänderte Poolaufgabe verändert eine gespeicherte Probe nicht.

Unter **Meine Proben → Ordner wählen** bestimmst du, welchen Ordner die App samt Unterordnern durchsucht. Als Ausgangspunkt dient der Ordner Probenmaker in deinen Dokumenten. Du kannst einen lokal verfügbaren synchronisierten Ordner wählen. Warte vor dem Wechsel des Rechners, bis der Synchronisationsdienst die Datei vollständig übertragen hat. Vermeide gleichzeitiges Bearbeiten. Wenn sich der gespeicherte Stand inzwischen geändert hat, kannst du deine Arbeit als Kopie sichern.

### Vom Browser zum Desktop

1. Im bisherigen Browserprofil unter **Meine Proben → Alle Proben sichern** eine Sammlung herunterladen. Einzelne Proben lassen sich auch über „Als Datei sichern“ übertragen.
2. In der Desktop-App unter **Meine Proben → Proben importieren** die Sammlung oder mehrere einzelne Dateien auswählen. Die App prüft jede Probe und meldet das Ergebnis. Gleichnamige, unterschiedliche Proben erhalten eigene Dateinamen.
3. Eigene Poolaufgaben, Varianten und Vorschläge über **Poolstand und Sicherung → Pool sichern** übertragen und dort mit **Sicherung einlesen** übernehmen. Der Import sendet keine Vorschläge.

Die Desktop-App liest bisherige Probendateien der Versionen 1 bis 4. „Datei öffnen“ öffnet eine einzelne JSON-Sicherung als Entwurf. Die Web-App kann einzelne `.probenmaker`-Dateien ebenfalls als Entwurf öffnen. Eine einzelne Probe darf bis zu 32 MiB, eine Sammlung bis zu 128 MiB enthalten.

Der Suchindex, die Einstellungen und der lokale Aufgabenpool liegen in `probenmaker.sqlite3` im lokalen App-Datenverzeichnis. Die laufende Datenbank bleibt auf diesem Gerät. Lege Sicherungen der Probendateien und des Pools getrennt an.

## Bibliothek und Wiederherstellung

„Meine Proben“ durchsucht Dateipfad, Titel, Aufgabentexte und eigene Schlagwörter. Du kannst nach Fach, Thema, Schuljahr ab August, Klasse und Probendatum filtern. Mit dem Stern merkst du dir einen Favoriten. Über „Weitere Aktionen“ kannst du die Datei umbenennen, ihren Ordner anzeigen und Schlagwörter bearbeiten. „Ausblenden“ wirkt nur auf die Liste. Über „Ausgeblendet“ blendest du sie wieder ein. „Datei löschen“ entfernt die Datei nach einer Bestätigung auch vom Datenträger.

Eine kurze Pause nach einer Änderung sichert den offenen Entwurf auf diesem Gerät. Die eigentliche Datei ändert sich erst beim Speichern. Nach einem unerwarteten Ende bietet die App die letzte lokale Sicherung an. Wurde die ursprüngliche Datei inzwischen geändert oder verschoben, öffnet sich die Sicherung als Kopie.

Über „Frühere Fassungen“ kannst du vor dem Überschreiben gespeicherte Stände als Kopie öffnen. Die App behält pro Datei bis zu fünf Stände mit zusammen höchstens 48 MiB. Diese lokalen Stände werden beim Löschen über die App mit entfernt.

## Dateimenü und Drucken

Ein Doppelklick auf eine `.probenmaker`-Datei öffnet die installierte App. Unter Windows gelten die Tastenkürzel Strg+N, Strg+O, Strg+S, Strg+Umschalt+S, Strg+E und Strg+P für Neu, Öffnen, Speichern, Speichern unter, PDF-Export und Drucken. Auf dem Mac verwendest du jeweils ⌘ anstelle von Strg.

Der Druckdialog verwendet die A4-Seiten der Vorschau. Wähle A4, 100 % und schalte zusätzliche Kopf- und Fußzeilen des Drucksystems aus. Für den Duplexdruck eignet sich die Bindung an der langen Kante.

Der veröffentlichte Aufgabenpool und die Prüfung seiner Signaturen bleiben identisch zur Web-App. Für die Standardeinreichung verwendet der Desktop einen eigenen HTTPS-Client mit festem Dienst und der Anwendungsherkunft `https://probenmaker.localhost`. Unterstützt werden nur die Spamprüfung, der Statusabruf und der ausdrücklich ausgewählte Vorschlag. Bei fehlender Verbindung kannst du Vorschläge als JSON sichern.

## Prüfen ohne Release

- `npm run test:release-rules` prüft die Auslöser, erlaubten Paketformate und Dateinamen mit synthetischen Testdaten.
- `npm run test:desktop` prüft die Desktop-Oberfläche mit simulierten Betriebssystemzugriffen in Chromium und WebKit, darunter Speichern, Konflikte, Wiederherstellung und A4-Seiten.
- `cargo test --locked --manifest-path src-tauri/Cargo.toml` prüft den nativen Code mit temporären Dateien und SQLite-Datenbanken.
- `npm run desktop:smoke` startet das echte Systemfenster dreimal im selben temporären Debug-Profil. Der Test beendet den Prozess zweimal ohne Schließen-Dialog. Er stellt Änderungen an einer bestehenden Datei und einen neuen Entwurf aus SQLite wieder her.

Die Testdatei `verification/tauschprobe.probenmaker` stammt aus einem Browserexport. Beide Systemfenster und beide Browser prüfen denselben Auftrag mit eigenem Bild, sieben Punkten und einer Schreibfläche nach einem Seitenumbruch. Nach dem Speichern muss der vollständige JSON-Inhalt in jedem System mit der Vorlage übereinstimmen. Der native Test simuliert außerdem eine Wiederverbindung mit einem eigens signierten lokalen Testpool. Er benutzt weder produktive Schlüssel noch externe Dienste.

Die [Desktop-Prüfung](https://github.com/dr-dimitri/probenmaker/actions/workflows/desktop.yml) läuft bei Push und Pull Request auf Windows x64 und macOS arm64. Die Web- und Desktop-Oberflächentests laufen in der [Freigabeprüfung](https://github.com/dr-dimitri/probenmaker/actions/workflows/checks.yml). Ein erfolgreicher Lauf baut keine Installationspakete.

## Desktop-Release nur auf ausdrückliche Aufforderung

**Schon der Bau eines neuen Releases erfordert einen ausdrücklichen Auftrag.** Das gilt auch für Wiederholungen nach einem Fehlschlag. Push, Merge, Tag und das Abschließen von Issues lösen keinen Paketbau aus.

### Signierung vorbereiten

Die GitHub-Umgebung `desktop-signing` für den geschützten Hauptbranch einrichten und den Zugriff auf die Signierschlüssel einschränken. Die folgenden Geheimnisse sind ausschließlich für die jeweilige Signierung vorgesehen.

| Plattform | GitHub-Secrets |
| --- | --- |
| Windows | `WINDOWS_PFX` als Base64-kodiertes Code-Signing-Zertifikat mit privatem Schlüssel und `WINDOWS_PFX_PASSWORD` für den Import in den temporären Zertifikatspeicher des Runners |
| macOS | `APPLE_CERTIFICATE` als Base64-kodierte Developer-ID-Application-P12-Datei, `APPLE_CERTIFICATE_PASSWORD` und `APPLE_SIGNING_IDENTITY` |
| Apple-Notarisierung | `APPLE_ID`, anwendungsspezifisches `APPLE_PASSWORD` und `APPLE_TEAM_ID` |

### Angeforderten Lauf starten

1. Im [manuellen Desktop-Workflow](https://github.com/dr-dimitri/probenmaker/actions/workflows/desktop-release.yml) „Run workflow“ wählen, auf `main` bleiben und die angeforderte Version als `X.Y.Z` ohne Präfix eingeben. Die Option zur Veröffentlichung bleibt aus, sofern der Auftrag nicht auch die Veröffentlichung umfasst.
2. Der Workflow prüft den aktuellen Commit sowie die Ergebnisse der beiden Prüfworkflows für diesen Stand. Beide Runner verwenden dieselbe Commit-ID und Versionsnummer. Windows erhält die Offlineinstallation für WebView2. Der Mac-Build ist auf Apple Silicon beschränkt.
3. Der vollständige Satz besteht aus `Probenmaker-<Version>-Setup.exe` und `Probenmaker-<Version>-arm64.dmg`. Nur bei erfolgreicher gemeinsamer Prüfung und ausdrücklicher Auswahl der Veröffentlichungsoption stellt der Workflow beide Dateien als GitHub-Release bereit. Andernfalls bleiben die Pakete sieben Tage als Laufartefakte verfügbar.
4. Bei einem Fehler die Logs prüfen und die Ursache beheben. Ein einzelnes Paket oder ein unvollständiger Entwurf darf nicht freigegeben werden. Vor einem erneut angeforderten Lauf Versionsnummer, bestehenden Tag und gegebenenfalls den unveröffentlichten Entwurf kontrollieren. Die Aktion „Re-run jobs“ löst keinen Paketbau aus.

### Installationsprüfung beim nächsten beauftragten Release

Auf jedem Zielsystem die Signatur und Version kontrollieren, die App installieren und ohne Netz starten. Eine Datei mit Leerzeichen und Umlauten per Doppelklick bei geschlossener und laufender App öffnen. Die Beispielproben einschließlich eigener Bilder über den Systemdruckdialog auf A4 prüfen. Einen vorhandenen Datenbestand nach einem Update öffnen, eine Probe zwischen beiden Systemen austauschen und einen Entwurf wiederherstellen. Die Ergebnisse zusammen mit Plattform, Version und Commit beim jeweiligen Release dokumentieren.
