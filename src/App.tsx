import { useEffect, useState } from 'react'
import { Check, FolderOpen, PencilLine, Plus, Save } from 'lucide-react'
import { Curriculum } from './Curriculum'
import { Editor } from './Editor'
import { Library } from './Library'
import { defaultTitle, newProbe, subjectOf, toggleTopic, withTitle, type Probe } from './probe'
import { listProbes, removeProbe, saveProbe, StaleProbeError, type SavedProbe } from './storage'
import type { Subject } from './curriculum/grade1'

export function App() {
  const [probe, setProbe] = useState(() => newProbe())
  const [record, setRecord] = useState<SavedProbe>()
  const [library, setLibrary] = useState(false)
  const [records, setRecords] = useState<SavedProbe[]>([])
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  function edit(next: Probe) {
    setDirty(true)
    setProbe(next)
  }

  async function accessStorage(operation: () => Promise<void>) {
    setBusy(true)
    setError('')
    try {
      await operation()
    } catch (reason) {
      setError(reason instanceof StaleProbeError
        ? 'Die Probe wurde in einem anderen Tab geändert oder gelöscht. Öffne „Meine Proben“ erneut, um den aktuellen Stand zu sehen.'
        : 'Zugriff auf den lokalen Speicher fehlgeschlagen. Prüfe den freien Speicher und die Browsereinstellungen.')
    } finally {
      setBusy(false)
    }
  }

  function showLibrary() {
    setLibrary(true)
    void accessStorage(async () => setRecords(await listProbes()))
  }

  function open(saved?: SavedProbe, asCopy = false) {
    if (dirty && !confirm('Ungespeicherte Änderungen am aktuellen Entwurf verwerfen?')) return
    const next = saved?.probe ?? newProbe()
    setProbe(asCopy ? { ...next, title: ('Kopie von ' + next.title).slice(0, 100) } : next)
    setRecord(asCopy ? undefined : saved)
    setDirty(asCopy)
    setLibrary(false)
    setError('')
  }

  function save() {
    void accessStorage(async () => {
      const saved = await saveProbe(withTitle(probe), record)
      setProbe(saved.probe)
      setRecord(saved)
      setDirty(false)
    })
  }

  function remove(saved: SavedProbe) {
    if (!confirm('„' + saved.probe.title + '“ dauerhaft aus diesem Browser löschen?')) return
    void accessStorage(async () => {
      await removeProbe(saved)
      setRecords(records.filter(s => s.id !== saved.id))
      if (record?.id === saved.id) {
        setRecord(undefined)
        if (!dirty) setProbe(newProbe())
      }
    })
  }

  function changeSubject(next: Subject) {
    if (probe.sections.length && !confirm('Fach wechseln und die ausgewählten Themen entfernen?')) return
    const autoTitle = probe.title === defaultTitle(subjectOf(probe))
    edit({ ...probe, subjectId: next.id, title: autoTitle ? defaultTitle(next) : probe.title, sections: [] })
  }

  return (
    <>
      <header className="top">
        <div className="wrap">
          <div className="brand"><img width="39" height="39" src="./logo.svg" alt="" />Probenmaker</div>
          <nav aria-label="Hauptmenü">
            <button aria-current={!library ? 'page' : undefined} disabled={busy}
              onClick={() => { setLibrary(false); setError('') }}><PencilLine />Editor</button>
            <button aria-current={library ? 'page' : undefined} disabled={busy}
              onClick={showLibrary}><FolderOpen />Meine Proben</button>
          </nav>
          <div className="school">
            <span className="bavaria" />Grundschule Bayern <span className="grade">1. Klasse</span>
          </div>
        </div>
      </header>
      <main className="wrap">
        {error && <p className="error" role="alert">{error}</p>}
        {library ? (
          <Library records={records} loading={busy} onOpen={open} onDelete={remove} />
        ) : <>
          <div className="title-row">
            <div className="flex flex-wrap gap-x-4 gap-y-1 items-center">
              <h1>{record ? 'Probe bearbeiten' : 'Neue Probe'}</h1>
              <span className="save-status" role="status">
                {dirty ? 'Nicht gespeichert' : record && <><Check size={16} />Gespeichert</>}
              </span>
            </div>
            <div className="toolbar">
              {record && <button className="btn plain" onClick={() => open()} disabled={busy}><Plus />Neue Probe</button>}
              <button className="btn primary" onClick={save} disabled={busy || (!!record && !dirty)}>
                <Save />{busy ? 'Speichert …' : 'Speichern'}
              </button>
            </div>
          </div>
          <div className="workspace" inert={busy}>
            <Curriculum key={probe.subjectId} probe={probe} onSubject={changeSubject}
              onTopic={(area, topic) => edit(toggleTopic(probe, area, topic))} />
            <Editor probe={probe} onChange={edit} />
          </div>
        </>}
      </main>
    </>
  )
}
