import { useEffect, useState } from 'react'
import { ArrowDown, ArrowUp, Check, Download, FolderOpen, PencilLine, Plus, Save } from 'lucide-react'
import { Curriculum } from './Curriculum'
import { Editor } from './Editor'
import { Library } from './Library'
import { download, fitsBackup } from './files'
import { Preview } from './print/Preview'
import type { Printable } from './print/pdf'
import { addTask, defaultTitle, examTitle, newExam, subjectOf, withTitle, type Probe } from './probe'
import { pool, updatedCopy } from './tasks/catalog'
import type { Task } from './tasks/schema'
import { listProbes, personalTasks, removeProbe, saveProbe, StaleProbeError, type SavedProbe } from './storage'
import type { Subject } from './curriculum/grade1'

export function App() {
  const [probe, setProbe] = useState(() => newExam())
  const [record, setRecord] = useState<SavedProbe>()
  const [library, setLibrary] = useState(false)
  const [records, setRecords] = useState<SavedProbe[]>([])
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [preview, setPreview] = useState<Printable>()
  const [printing, setPrinting] = useState(false)
  const [custom, setCustom] = useState<Task[]>([])
  const [overrides, setOverrides] = useState(new Map<string, number>())
  const tasks = [...custom, ...pool]

  useEffect(() => {
    const subscription = personalTasks.subscribe({
      next: setCustom,
      error: () => setError('Eigene Aufgaben konnten in diesem Browser nicht geladen werden.'),
    })
    return () => subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  function edit(next: Probe) {
    if (next.sections.length > probe.sections.length && !fitsBackup(next)) {
      setError('Die Probe ist zu groß für eine Sicherung. Verteile die Aufgaben auf mehrere Proben.')
      return
    }
    if (overrides.size && next.sections.length > probe.sections.length) {
      const pending = new Map(overrides)
      for (const section of next.sections) if (section.task) pending.delete(section.task.id)
      setOverrides(pending)
    }
    setError('')
    setDirty(true)
    setProbe(next)
  }

  function setTaskPoints(task: Task, points?: number) {
    const section = probe.sections.find(s => s.task?.id === task.id)
    if (section) {
      edit({ ...probe, sections: probe.sections.map(s => s === section ? { ...s, points } : s) })
    } else {
      const next = new Map(overrides)
      if (points === undefined) next.delete(task.id)
      else next.set(task.id, points)
      setOverrides(next)
    }
  }

  async function print(showPreview: boolean) {
    setPrinting(true)
    setError('')
    try {
      const { makePdf } = await import('./print/pdf')
      const print = await makePdf(probe)
      if (showPreview) setPreview(print)
      else download(print)
    } catch (reason) {
      const message = reason instanceof RangeError || (reason instanceof Error && reason.message.startsWith('Das Zeichen'))
        ? reason.message : 'PDF konnte nicht erstellt werden. Bitte lade die Seite neu und versuche es erneut.'
      setError(message)
    } finally {
      setPrinting(false)
    }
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
    const next = saved?.probe ?? newExam()
    if (asCopy) startDraft({ ...next, title: ('Kopie von ' + next.title).slice(0, 100) })
    else startDraft(next, saved, false)
  }

  function startDraft(next: Probe, original?: SavedProbe, modified = true) {
    const updated = updatedCopy(next)
    if (updated) {
      const positions = updated.changed.join(', ')
      if (!confirm('Für die Positionen ' + positions + ' gibt es neue Aufgaben. Eine Kopie mit diesen Aufgaben öffnen? Das Original bleibt erhalten.')) return
      next = updated.probe
      if (original) next = { ...next, title: ('Kopie von ' + next.title).slice(0, 100) }
      original = undefined
      modified = true
    }
    if (dirty && !confirm('Ungespeicherte Änderungen am aktuellen Entwurf verwerfen?')) return
    setProbe(next)
    setOverrides(new Map())
    setRecord(original)
    setDirty(modified)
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
        if (!dirty) setProbe(newExam())
      }
    })
  }

  function changeSubject(next: Subject) {
    if (next.id === probe.subjectId) return
    if (probe.sections.length && !confirm('Fach wechseln und die ausgewählten Aufgaben und Themen entfernen?')) return
    const title = probe.template ? examTitle : defaultTitle
    const autoTitle = probe.title === title(subjectOf(probe))
    setOverrides(new Map())
    edit({ ...probe, subjectId: next.id, title: autoTitle ? title(next) : probe.title, sections: [] })
  }

  return (
    <>
      <header className="top" id="start">
        <div className="wrap">
          <div className="brand"><img width="39" height="39" src="./logo.svg" alt="" />Probenmaker</div>
          <nav aria-label="Hauptmenü" inert={printing}>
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
          <Library records={records} loading={busy} onOpen={open} onDelete={remove} onImport={startDraft} />
        ) : <>
          <div className="title-row">
            <div className="flex flex-wrap gap-x-4 gap-y-1 items-center">
              <h1>{record ? 'Probe bearbeiten' : 'Neue Probe'}</h1>
              <span className="save-status" role="status">
                {dirty ? 'Nicht gespeichert' : record && <><Check size={16} />Gespeichert</>}
              </span>
            </div>
            <div className="toolbar" inert={printing}>
              {record && <button className="btn plain" onClick={() => open()} disabled={busy}><Plus />Neue Probe</button>}
              <button className="btn" onClick={save} disabled={busy || (!!record && !dirty)}>
                <Save />{busy ? 'Speichert …' : 'Speichern'}
              </button>
              <button className="btn primary" onClick={() => print(false)} disabled={busy}>
                <Download />{printing ? 'PDF wird erstellt …' : 'PDF exportieren'}
              </button>
            </div>
          </div>
          <div className="workspace" inert={busy || printing}>
            <div className="mobile-shortcuts">
              <a href="#start"><ArrowUp size={16} />Zum Anfang</a>
              <a href="#entwurf">Zum Entwurf ({probe.sections.length})<ArrowDown size={16} /></a>
            </div>
            <Curriculum key={probe.subjectId} probe={probe} onSubject={changeSubject} tasks={tasks}
              overrides={overrides} onPoints={setTaskPoints}
              onPick={task => {
                const left = probe.sections.filter(s => s.task?.id !== task.id)
                edit(left.length === probe.sections.length ? addTask(probe, task, undefined, overrides.get(task.id)) : { ...probe, sections: left })
              }} />
            <Editor probe={probe} tasks={tasks} overrides={overrides} onChange={edit} onPreview={() => print(true)} />
          </div>
          {preview && <Preview print={preview} onClose={() => setPreview(undefined)} />}
        </>}
      </main>
    </>
  )
}
