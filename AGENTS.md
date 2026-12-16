# Entwicklungsanweisungen für Probenmaker

## Änderungen abschließen

- Jede umgesetzte Änderung prüfen, separat committen und auf GitHub pushen.
- Jede Änderung in `main` mergen und anschließend auch `main` auf GitHub aktualisieren. Ein Push nur auf den Arbeitsbranch reicht nicht aus.
- Vor dem Merge den aktuellen Stand von `origin` abrufen und den lokalen `main` aktualisieren. Vorhandene Änderungen erhalten.
- Nach dem Merge und Push auf `main` wechseln, den lokalen `main` mit `origin/main` abgleichen und prüfen, dass der umgesetzte Commit in beiden enthalten ist. Anschließend den vollständig gemergten Arbeitsbranch lokal mit `git branch -d` löschen. Remote-Branches bleiben bestehen.

## Aufgaben und Druck

- Webseite, Vorschau und PDF bleiben frei von Copyright-, Lizenz- und Quellenhinweisen zu Aufgaben. Auch bei neuen Aufgaben keine solchen Hinweise einbauen.
- Eigene Aufgaben und Abbildungen oder Material verwenden, das ohne solche Hinweise weitergegeben werden darf. Die Herkunft bei Bedarf intern dokumentieren.
- Jede Aufgabe einem gültigen Lehrplanthema zuordnen. Lehrplanfilter dürfen den Probenentwurf nicht verändern.
- Im Aufgabenpool nur die festen Punktwerte anzeigen. Nur im Entwurf lassen sich Punkte je Aufgabe ändern. Das Eingabefeld bleibt an derselben Stelle und hat keinen Rückgängig-Pfeil.
