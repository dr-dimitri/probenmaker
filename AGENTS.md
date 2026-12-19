# Entwicklungsanweisungen für Probenmaker

## Änderungen abschließen

- Jede umgesetzte Änderung prüfen, separat committen und auf GitHub pushen.
- Jede Änderung in `main` mergen und anschließend auch `main` auf GitHub aktualisieren. Ein Push nur auf den Arbeitsbranch reicht nicht aus.
- Vor dem Merge den aktuellen Stand von `origin` abrufen und den lokalen `main` aktualisieren. Vorhandene Änderungen erhalten.
- Nach dem Merge und Push auf `main` wechseln, mit `git fetch --prune origin` veraltete Remote-Verweise entfernen und `main` mit `git merge --ff-only origin/main` aktualisieren. Prüfen, dass der umgesetzte Commit in beiden Branches enthalten ist.
- GitHub löscht die Head-Branches gemergter Pull Requests. Für einen direkten Merge vor Ort genügt es, die Commits über `main` zu pushen. Dafür keinen zusätzlichen Remote-Branch anlegen.
- Nach dem Abgleich `sh scripts/cleanup-branches.sh` ausführen und mit `git branch -vv` kontrollieren. Auch den aktuellen Arbeitsbranch außerhalb von `codex/` nach bestätigtem Merge in beide Hauptbranches lokal mit `git branch -d -- <branch>` entfernen. Andere Worktrees und nicht vollständig gemergte Branches erhalten. Niemals eine Löschung erzwingen.
- Für automatische Bereinigung nach einem Pull auf `main` kann `scripts/cleanup-branches.sh` in diesem Klon als ausführbarer `post-merge`-Hook installiert werden. Vorhandene Hooks erhalten.

## Desktop-Releases

- Einen neuen Desktop-Release einschließlich des Paketbaus ausschließlich auf ausdrückliche Aufforderung starten. Ein Auftrag zur Umsetzung, Prüfung, zum Commit, Merge oder Push ist kein Release-Auftrag. Auch nach einem Fehler erfordert ein neuer Lauf eine ausdrückliche Anforderung.
- Ausschließlich den manuellen Workflow `desktop-release.yml` auf geprüftem `main` mit der angeforderten Version verwenden. `publish` nur bei ausdrücklichem Veröffentlichungsauftrag aktivieren.
- Genau zwei Pakete erzeugen, die Windows-x64-Setup.exe (NSIS) und das DMG für Apple Silicon (arm64). Keine MSI und keine weiteren Installations- oder Updaterpakete.
- Für normale Prüfungen `npm run test:release-rules`, `npm run test:desktop`, `cargo test --locked --manifest-path src-tauri/Cargo.toml` und `npm run desktop:smoke` verwenden. Der Web-Build, GitHub Pages und die Veröffentlichung des Aufgabenpools bleiben getrennt.

## Issues abschließen

- Vor dem Abschluss die Abnahmekriterien der betroffenen Issues mit dem Stand auf `main` und den Testergebnissen abgleichen. Nur vollständig erledigte Issues schließen.
- Bei vollständiger Umsetzung `Closes #<Nummer>` im Commit oder in der PR-Beschreibung verwenden. Nach dem Merge den Status prüfen und erledigte, noch offene Issues schließen. Bei Teilumsetzungen nur die Nummer referenzieren. Sammel-Issues erst nach Abnahme aller erforderlichen Teilaufgaben schließen.

## Aufgaben und Druck

- Webseite, Vorschau und PDF bleiben frei von Copyright-, Lizenz- und Quellenhinweisen zu Aufgaben. Auch bei neuen Aufgaben keine solchen Hinweise einbauen.
- Eigene Aufgaben und Abbildungen oder Material verwenden, das ohne solche Hinweise weitergegeben werden darf. Die Herkunft bei Bedarf intern dokumentieren.
- Jede Aufgabe einem gültigen Lehrplanthema zuordnen. Lehrplanfilter dürfen den Probenentwurf nicht verändern.
- Im Aufgabenpool nur die festen Punktwerte anzeigen. Nur im Entwurf lassen sich Punkte je Aufgabe ändern. Das Eingabefeld bleibt an derselben Stelle und hat keinen Rückgängig-Pfeil.
