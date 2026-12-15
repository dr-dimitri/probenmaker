import { Copy, FileText, FolderOpen, HardDrive, Plus, Trash2 } from 'lucide-react'
import { subjectOf } from './probe'
import type { SavedProbe } from './storage'

interface Props {
  records: SavedProbe[]
  loading: boolean
  onOpen: (record?: SavedProbe, asCopy?: boolean) => void
  onDelete: (record: SavedProbe) => void
}

const modified = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeStyle: 'short' })

export function Library({ records, loading, onOpen, onDelete }: Props) {
  return <>
    <div className="title-row">
      <h1>Meine Proben</h1>
      <button className="btn primary" onClick={() => onOpen()}><Plus />Neue Probe</button>
    </div>
    <div className="storage-note">
      <HardDrive size={18} />Die Proben sind nur in diesem Browser auf diesem Gerät gespeichert.
    </div>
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
                  <p className="detail">{subjectOf(probe).name} · {count} {count === 1 ? 'Thema' : 'Themen'} · Geändert am {modified.format(updatedAt)}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button className="btn" onClick={() => onOpen(record)}>Öffnen</button>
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
