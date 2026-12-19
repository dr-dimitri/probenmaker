# Probenmaker auf dem Desktop

Die Desktop-App nutzt denselben React-Editor wie die Web-App. Tauri 2 öffnet ihn auf Windows x64 in WebView2 und auf macOS für Apple Silicon in WKWebView.

## Entwicklung

Für beide Systeme werden Node.js ab 22.18, npm und aktuelles stabiles Rust mit Cargo benötigt. Unter Windows die Visual Studio Build Tools mit „Desktopentwicklung mit C++“, Windows SDK und die WebView2-Runtime installieren. Auf dem Mac die Xcode Command Line Tools installieren. Die [Tauri-Voraussetzungen](https://v2.tauri.app/start/prerequisites/) beschreiben die Einrichtung.

1. Im Projektverzeichnis `npm ci` ausführen.
2. Mit `npm run desktop` die Desktop-App im Entwicklungsmodus starten. Der lokale Vite-Server lauscht auf 127.0.0.1, Port 1420.
3. Mit `npm run desktop:smoke` den Start mit eingebetteten Dateien in einem eigenen Testprofil prüfen. Der Test läuft im Debug-Modus ohne Installer. Aufgaben, Schriften, Bilder und PDF-Erzeugung stehen auch ohne Verbindung zum Aufgabenpool zur Verfügung.

`npm run build` erzeugt weiterhin ausschließlich die Browser-App. Nur diese verwendet den Service Worker für Offlinebetrieb und Updates. Für den Desktop werden die Webdateien getrennt unter `dist-desktop/` erzeugt.

## Proben speichern und übertragen

Beim ersten Speichern wählst du im Systemdialog eine Datei mit der Endung `.probenmaker`. Weitere Änderungen speicherst du in derselben Datei. „Speichern unter …“ legt eine eigene Fassung am gewählten Ort an. Die Datei enthält die Aufgaben, Bilder, Punkte, Schreibflächen und Seitenumbrüche. Eine später geänderte Poolaufgabe verändert eine gespeicherte Probe nicht.

Unter **Meine Proben → Ordner wählen** bestimmst du, welchen Ordner die App samt Unterordnern durchsucht. Als Ausgangspunkt dient der Ordner Probenmaker in deinen Dokumenten. Du kannst einen lokal verfügbaren synchronisierten Ordner wählen. Warte vor dem Wechsel des Rechners, bis der Synchronisationsdienst die Datei vollständig übertragen hat. Vermeide gleichzeitiges Bearbeiten. Wenn sich der gespeicherte Stand inzwischen geändert hat, kannst du deine Arbeit als Kopie sichern.

### Vom Browser zum Desktop

1. Im bisherigen Browserprofil unter **Meine Proben → Alle Proben sichern** eine Sammlung herunterladen. Einzelne Proben lassen sich auch über „Als Datei sichern“ übertragen.
2. In der Desktop-App unter **Meine Proben → Proben importieren** die Sammlung oder mehrere einzelne Dateien auswählen. Die App prüft jede Probe und meldet das Ergebnis. Gleichnamige, unterschiedliche Proben erhalten eigene Dateinamen.
3. Eigene Poolaufgaben, Varianten und Vorschläge über **Poolstand und Sicherung → Pool sichern** übertragen und dort mit **Sicherung einlesen** übernehmen. Der Import sendet keine Vorschläge.

Die Desktop-App liest bisherige Probendateien der Versionen 1 bis 4. „Datei öffnen“ öffnet eine einzelne JSON-Sicherung als Entwurf. Die Web-App kann einzelne `.probenmaker`-Dateien ebenfalls als Entwurf öffnen. Eine einzelne Probe darf bis zu 32 MiB, eine Sammlung bis zu 128 MiB enthalten.

Der Suchindex, die Einstellungen und der lokale Aufgabenpool liegen in `probenmaker.sqlite3` im lokalen App-Datenverzeichnis. Die laufende Datenbank bleibt auf diesem Gerät. Lege Sicherungen der Probendateien und des Pools getrennt an.
