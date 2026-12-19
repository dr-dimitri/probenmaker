import { useState } from 'react'
import { FileUp, FolderOpen, Plus, RefreshCw } from 'lucide-react'
import { chooseFolder, importDocuments, libraryState, selectDocuments } from './storage/documents'
import type { SavedProbe } from './storage'

export interface DesktopLibraryProps {
  records: SavedProbe[]
  loading: boolean
  onRefresh: () => void
  onNew: () => void
  onOpenFile: (path?: string, copy?: boolean) => void
  onDelete: (record: SavedProbe) => void
}

export function DesktopLibrary({ records, loading, onRefresh, onNew, onOpenFile, onDelete }: DesktopLibraryProps) {
  const [results, setResults] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const { root, missing, unreadable } = libraryState

  async function changeFolder(importing: boolean) {
    setBusy(true)
    setResults([])
    try {
      if (importing) {
        const paths = await selectDocuments(true)
        if (!paths.length) return
        setResults(await importDocuments(paths))
      } else if (!await chooseFolder()) return
      onRefresh()
    } catch { setResults(['Dateizugriff fehlgeschlagen. Prüfe den Ordner und die Zugriffsrechte.']) }
    finally { setBusy(false) }
  }

  return <section aria-busy={loading || busy}>
    <div className="title-row">
      <h1>Meine Proben</h1>
      <div className="toolbar" inert={busy || loading}>
        <button className="btn" onClick={() => changeFolder(false)}><FolderOpen />Ordner wählen</button>
        <button className="btn" onClick={() => changeFolder(true)}><FileUp />Proben importieren</button>
        <button className="btn" onClick={() => onOpenFile()}>Datei öffnen</button>
        <button className="btn primary" onClick={onNew}><Plus />Neue Probe</button>
      </div>
    </div>
    <div className="storage-note">
      <button className="icon-btn" title="Aktualisieren" disabled={busy || loading} onClick={onRefresh}><RefreshCw /></button>
      <span>{root}</span>
    </div>
    {missing && <p role="alert" className="error">Der Probenordner ist nicht erreichbar. Verbinde das Laufwerk erneut oder wähle einen Ordner.</p>}
    {!!unreadable.length && <p role="alert" className="error">Nicht lesbar · {unreadable.join(', ')}</p>}
    {!!results.length && <details open className="panel p-4 mb-4"><summary>Ergebnis des Imports</summary>
      {results.map((result, i) => <p key={i}>{result}</p>)}</details>}
    {loading || busy ? <p role="status">Proben werden geladen …</p> :
      <section className="grid gap-3" aria-label="Gespeicherte Proben">
        {!records.length && <p className="empty">Öffne eine Probe oder importiere die Sicherung aus dem Browser.</p>}
        {records.map(record => <article key={record.id} className="panel saved-row">
          <div className="saved-name"><div><h2>{record.probe.title}</h2><p className="detail">{record.id}</p></div></div>
          <div className="toolbar">
            <button className="btn" onClick={() => onOpenFile(String(record.id))}>Öffnen</button>
            <button className="btn" onClick={() => onOpenFile(String(record.id), true)}>Als Kopie öffnen</button>
            <button className="btn" onClick={() => onDelete(record)}>Datei löschen</button>
          </div>
        </article>)}
      </section>}
  </section>
}
