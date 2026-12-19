import { collection } from './collection'
import { useEffect, useRef, useState } from 'react'
import { Copy, FileDown, FileText, FileUp, FolderOpen, HardDrive, Plus, Trash2 } from 'lucide-react'
import { download, FileButton } from './fileAccess'
import { askUser } from './confirm'
import { backup, readBackup } from './files'
import { subjectOf, type Probe } from './probe'
import type { SavedProbe } from './storage'

interface Props {
  records: SavedProbe[]
  loading: boolean
  onOpen: (record?: SavedProbe, asCopy?: boolean) => void
  onDelete: (record: SavedProbe) => void
  onImport: (probe: Probe) => void
}

const modified = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeStyle: 'short' })

export function Library({ records, loading, onOpen, onDelete, onImport }: Props) {
  const pendingImport = useRef<File | undefined>(undefined)
  useEffect(() => () => { pendingImport.current = undefined }, [])
  const [invalid, setInvalid] = useState(false)

  async function importFile(file?: File) {
    if (!file) return
    pendingImport.current = file
    setInvalid(false)
    try {
      const probe = await readBackup(file)
      // Image decoding can finish after the teacher left the library or chose a different file.
      if (pendingImport.current === file) onImport(probe)
    } catch {
      if (pendingImport.current === file) setInvalid(true)
    } finally {
      if (pendingImport.current === file) pendingImport.current = undefined
    }
  }

  return <>
    <div className="title-row">
      <h1>Meine Proben</h1>
      <div className="toolbar">
        {!!records.length && <button className="btn" disabled={loading} onClick={() => {
          try { void download(collection(records)) }
          catch { void askUser('Die Sammlung ist zu groß. Sichere die Proben einzeln.', true) }
        }}><FileDown />Alle Proben sichern</button>}
        <FileButton accept=".probenmaker,.json,application/json" onFile={importFile}><FileUp />Datei öffnen</FileButton>
        <button className="btn primary" onClick={() => onOpen()}><Plus />Neue Probe</button>
      </div>
    </div>
    <div className="storage-note">
      <HardDrive size={18} />Die Proben sind nur in diesem Browser gespeichert. Für ein anderes Gerät kannst du sie als Datei sichern.
    </div>
    {invalid && <p className="error mb-4" role="alert">Diese Datei lässt sich nicht öffnen. Wähle eine gültige Datei mit der Endung .probenmaker oder .probenmaker.json.</p>}
    <section className="grid gap-3" aria-label="Gespeicherte Proben" aria-busy={loading}>
      {loading ? <p role="status">Proben werden geladen …</p> : records.length === 0 ?
        <div className="empty">
          <FolderOpen size={42} color="var(--primary)" />
          <h4>Noch keine Proben gespeichert</h4>
          <p>Speichere deinen Entwurf im Editor, um ihn hier wiederzufinden.</p>
        </div>
        : records.map(record => {
          const { probe, updatedAt, id } = record
          const count = probe.sections.length
          return (
            <article key={id} className="panel saved-row">
              <div className="saved-name">
                <FileText size={23} color="var(--primary)" />
                <div>
                  <h2>{probe.title}</h2>
                  <p className="detail">{subjectOf(probe).name} · {count} {probe.template
                    ? (count === 1 ? 'Aufgabe' : 'Aufgaben') : (count === 1 ? 'Schreibfläche' : 'Schreibflächen')} · Geändert am {modified.format(updatedAt)}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button className="btn" onClick={() => onOpen(record)}>Öffnen</button>
                <button className="icon-btn" title="Als Datei sichern" aria-label={probe.title + ' als Datei sichern'}
                  onClick={() => download(backup(probe))}><FileDown /></button>
                <button className="icon-btn" title="Als Kopie öffnen" aria-label={probe.title + ' als Kopie öffnen'}
                  onClick={() => onOpen(record, true)}><Copy /></button>
                <button className="icon-btn delete" title="Löschen" aria-label={probe.title + ' löschen'}
                  onClick={() => onDelete(record)}><Trash2 /></button>
              </div>
            </article>
          )
        })}
    </section>
  </>
}
