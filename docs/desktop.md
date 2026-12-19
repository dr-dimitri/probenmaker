# Probenmaker auf dem Desktop

Die Desktop-App nutzt denselben React-Editor wie die Web-App. Tauri 2 öffnet ihn auf Windows x64 in WebView2 und auf macOS für Apple Silicon in WKWebView.

## Entwicklung

Für beide Systeme werden Node.js ab 22.18, npm und aktuelles stabiles Rust mit Cargo benötigt. Unter Windows die Visual Studio Build Tools mit „Desktopentwicklung mit C++“, Windows SDK und die WebView2-Runtime installieren. Auf dem Mac die Xcode Command Line Tools installieren. Die [Tauri-Voraussetzungen](https://v2.tauri.app/start/prerequisites/) beschreiben die Einrichtung.

1. Im Projektverzeichnis `npm ci` ausführen.
2. Mit `npm run desktop` die Desktop-App im Entwicklungsmodus starten. Der lokale Vite-Server lauscht auf 127.0.0.1, Port 1420.
3. Mit `npm run desktop:smoke` den Start mit eingebetteten Dateien in einem eigenen Testprofil prüfen. Der Test läuft im Debug-Modus ohne Installer. Aufgaben, Schriften, Bilder und PDF-Erzeugung stehen auch ohne Verbindung zum Aufgabenpool zur Verfügung.

`npm run build` erzeugt weiterhin ausschließlich die Browser-App. Nur diese verwendet den Service Worker für Offlinebetrieb und Updates. Für den Desktop werden die Webdateien getrennt unter `dist-desktop/` erzeugt.
