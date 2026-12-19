import { useEffect, useState } from 'react'
import { Check, Download, FolderOpen, ListChecks, PencilLine, Plus, Save, Shuffle, WandSparkles } from 'lucide-react'
import { Curriculum } from './Curriculum'
import { Editor } from './Editor'
import { Generator } from './Generator'
import { ChangesDialog } from './tasks/ChangesDialog'
import { DesktopSession } from './DesktopSession'
import { autosave, moveHistory, remember } from './storage/recovery'
import { DesktopLibrary } from './DesktopLibrary'
import { openDocument, selectDocuments } from './storage/documents'
import { Library } from './Library'
import { watchDelivery } from './sync/delivery'
import { watchUpdates } from './sync/update'
import { ThemeSwitch } from './ThemeSwitch'
import { DesignPicker, designs, initialDesign } from './design/DesignPicker'
import { Brand } from './design/Brand'
import { AppUpdate } from './AppUpdate'
import { askUser } from './confirm'
import { download } from './fileAccess'
import { fitsBackup } from './files'
import { Preview } from './print/Preview'
import type { Printable } from './print/pdf'
import { addTask, newExam, subjectOf, withTitle, type Probe } from './probe'
import { draftForSubject, mergePool, updatedCopy, type TaskPool } from './tasks/catalog'
import { listProbes, removeProbe, saveProbe, StaleProbeError, StorageCancelled, watchTasks, type SavedProbe } from './storage'
import type { Subject } from './curriculum/grade1'

const desktop = import.meta.env.MODE === 'desktop'

export function App() {
  const [design, setDesign] = useState(initialDesign)
  const [probe, setProbe] = useState(() => newExam())
  const [record, setRecord] = useState<SavedProbe>()
  const [history, setHistory] = useState<string>()
  const [recent, setRecent] = useState(false)
  const [directPrint, setDirectPrint] = useState(false)
  const [library, setLibrary] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [changes, setChanges] = useState(false)
  const [records, setRecords] = useState<SavedProbe[]>([])
  const [dirty, setDirty] = useState(false)
  const [accessing, setAccessing] = useState(false)
  const [asking, setAsking] = useState(false)
  const busy = accessing || asking
  const [error, setError] = useState('')
  const [preview, setPreview] = useState<Printable>()
  const [printing, setPrinting] = useState(false)
  const [catalog, setCatalog] = useState<TaskPool>()
  const [poolError, setPoolError] = useState(false)

  const ready = !!catalog?.state
  useEffect(() => { if (ready) return watchDelivery() }, [ready])
  useEffect(() => { if (ready) return watchUpdates() }, [ready])

  useEffect(() => watchTasks(current => {
    setCatalog(current)
    setPoolError(false)
  }, () => {
    setPoolError(true)
    setCatalog(current => current ?? mergePool([]))
  }), [])

  useEffect(() => {
    if (!dirty || desktop) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  function edit(next: Probe) {
    if (next.sections.length > probe.sections.length && !fitsBackup(next)) {
      setError('Die Probe ist zu groß für eine Sicherung. Verteile die Aufgaben auf mehrere Proben.')
      return
    }
    setError('')
    setDirty(true)
    setProbe(next)
  }

  async function print(showPreview: boolean, direct = false) {
    setDirectPrint(direct)
    setPrinting(true)
    setError('')
    try {
      const { makePdf } = await import('./print/pdf')
      const print = await makePdf(probe)
      if (showPreview) setPreview(print)
      else await download(print)
    } catch (reason) {
      const message = reason instanceof RangeError
        ? reason.message : 'PDF konnte nicht erstellt werden. Bitte lade die Seite neu und versuche es erneut.'
      setError(message)
    } finally {
      setPrinting(false)
    }
  }

  async function confirmAction(message: string) {
    if (!desktop) return askUser(message)
    setAsking(true)
    try { return await askUser(message) }
    finally { setAsking(false) }
  }

  async function accessStorage(action: 'save' | 'list' | 'delete', operation: () => Promise<void | boolean>) {
    setAccessing(true)
    setError('')
    try {
      return await operation() !== false
    } catch (reason) {
      if (reason instanceof StorageCancelled) return false
      if (desktop && reason === 'exists') {
        setError('Diese Datei ist schon vorhanden. Wähle zum Speichern der Kopie einen neuen Namen.')
      } else if (reason instanceof StaleProbeError) {
        const conflict = desktop ? 'Die Datei wurde außerhalb der App geändert oder entfernt. ' : 'Die Probe wurde in einem anderen Tab geändert oder gelöscht. '
        if (action === 'save') {
          setRecord(undefined)
          setDirty(true)
          setError(conflict + 'Klicke erneut auf „Speichern“, um deinen Entwurf als eigene Probe zu sichern.')
        } else {
          setError(conflict + 'Öffne „Meine Proben“ erneut, um den aktuellen Stand zu sehen.')
        }
      } else {
        setError(desktop
          ? 'Dateizugriff fehlgeschlagen. Prüfe Dateiformat, Speicherort und Zugriffsrechte.'
          : 'Zugriff auf den lokalen Speicher fehlgeschlagen. Prüfe den freien Speicher und die Browsereinstellungen.')
      }
      return false
    } finally {
      setAccessing(false)
    }
  }

  function showLibrary() {
    setLibrary(true)
    void accessStorage('list', async () => setRecords(await listProbes()))
  }

  function open(saved?: SavedProbe, asCopy = false) {
    const next = saved?.probe ?? newExam()
    if (asCopy) return startDraft({ ...next, title: ('Kopie von ' + next.title).slice(0, 100) })
    return startDraft(next, saved, false)
  }

  async function startDraft(next: Probe, original?: SavedProbe, modified = true) {
    const updated = updatedCopy(next, catalog?.tasks)
    if (updated) {
      const positions = updated.changed.join(', ')
      if (!await confirmAction('Für die Positionen ' + positions + ' gibt es neue Aufgaben. Eine Kopie mit diesen Aufgaben öffnen? Das Original bleibt erhalten.')) return false
      next = updated.probe
      if (original) next = { ...next, title: ('Kopie von ' + next.title).slice(0, 100) }
      original = undefined
      modified = true
    }
    if (dirty && !await confirmAction('Ungespeicherte Änderungen am aktuellen Entwurf verwerfen?')) return false
    if (desktop) {
      if (dirty) void autosave().catch(() => setError('Der letzte Entwurf konnte nicht entfernt werden.'))
      if (original) void remember(String(original.id)).catch(() => setError('Die zuletzt geöffneten Proben konnten nicht aktualisiert werden.'))
    }
    setProbe(next)
    setRecord(original)
    setDirty(modified)
    setLibrary(false)
    setGenerating(false)
    setError('')
    return true
  }

  function openFile(path?: string, copy = false) {
    return accessStorage('list', async () => {
      const file = path ?? (await selectDocuments(false))[0]
      if (!file) return false
      const next = await openDocument(file)
      return file.toLowerCase().endsWith('.json') ? startDraft(next.probe) : open(next, copy)
    })
  }

  function save(asCopy = false) {
    return accessStorage('save', async () => {
      const saved = await saveProbe(withTitle(probe), asCopy ? undefined : record)
      if (desktop) {
        try {
          await autosave()
          await remember(String(saved.id), record)
        } catch { setError('Die Datei ist gespeichert. Die lokale Sicherung konnte nicht aktualisiert werden.') }
      }
      setProbe(saved.probe)
      setRecord(saved)
      setDirty(false)
    })
  }

  function desktopAction(action: string) {
    switch (action) {
      case 'new': open(); break
      case 'open': void openFile(); break
      case 'recent': setRecent(true); showLibrary(); break
      case 'save': if (!record || dirty) void save(); break
      case 'save-as': void save(true); break
      case 'export': void print(false); break
      case 'print':
        if (preview) document.querySelector<HTMLButtonElement>('.preview .desktop-print')?.click()
        else { setLibrary(false); void print(true, true) }
        break
    }
  }

  async function remove(saved: SavedProbe) {
    if (!await confirmAction(desktop ? 'Datei „' + saved.id + '“ dauerhaft löschen?' : '„' + saved.probe.title + '“ dauerhaft aus diesem Browser löschen?')) return
    void accessStorage('delete', async () => {
      await removeProbe(saved)
      if (desktop) void moveHistory(String(saved.id)).catch(() => setError('Der Verlauf konnte nicht entfernt werden.'))
      setRecords(records.filter(s => s.id !== saved.id))
      if (record?.id === saved.id) {
        setRecord(undefined)
        if (!dirty) setProbe(newExam())
      }
    })
  }

  async function changeSubject(next: Subject) {
    if (next.id === probe.subjectId) return
    if (probe.sections.length) {
      const notice = record ? ' Die gespeicherte Probe bleibt erhalten.' : ''
      if (!await confirmAction('Fach wechseln und die bisherigen Aufgaben und Schreibflächen aus dem Entwurf entfernen?' + notice)) return
    }
    setRecord(undefined)
    edit(draftForSubject(probe, next))
  }

  async function clearDraft() {
    const notice = record ? ' Die gespeicherte Probe bleibt erhalten.' : ''
    if (!await confirmAction('Alle Aufgaben und Schreibflächen aus dem Entwurf entfernen? Die Kopfangaben bleiben erhalten.' + notice)) return
    setRecord(undefined)
    edit({ ...probe, sections: [] })
  }

  // Never offer an unedited task while its local copy is still loading.
  if (!catalog) return <main className="wrap"><p role="status">Aufgaben werden geladen …</p></main>

  const pool = <Curriculum key={probe.subjectId} probe={probe} onSubject={changeSubject} catalog={catalog}
    onPick={task => {
      const left = probe.sections.filter(s => s.task?.id !== task.id)
      edit(left.length === probe.sections.length ? addTask(probe, task) : { ...probe, sections: left })
    }} />
  const editor = <Editor key="editor" probe={probe} tasks={catalog.tasks} onChange={edit} onClear={clearDraft}
    onPreview={() => print(true)} illustration={designs[design].illustration} />

  return (
    <>
      <header className="top">
        <div className="wrap">
          <div className="brand"><Brand design={design} /><span>Probenmaker</span></div>
          <nav aria-label="Hauptmenü" inert={printing}>
            <button aria-current={!library ? 'page' : undefined} disabled={busy}
              onClick={() => { setLibrary(false); setError('') }}><PencilLine />Editor</button>
            <button aria-current={library ? 'page' : undefined} disabled={busy}
              onClick={() => { setRecent(false); showLibrary() }}><FolderOpen />Meine Proben</button>
          </nav>
          <div className="school">
            <div className="school-name"><span className="bavaria" />Grundschule Bayern <span className="grade">1. Klasse</span></div>
            <DesignPicker design={design} onChange={setDesign} />
            <ThemeSwitch design={design} />
          </div>
        </div>
      </header>
      <main className="wrap">
        {desktop && <DesktopSession probe={probe} dirty={dirty} busy={busy || printing} record={record}
          history={history} onAction={desktopAction} onOpenFile={openFile} onDismiss={() => setHistory(undefined)} onSave={() => save()} onError={setError}
          onRestore={async (next, original) => {
            if (dirty && !await confirmAction('Ungespeicherte Änderungen am aktuellen Entwurf verwerfen?')) return false
            setProbe(next)
            setRecord(original)
            setDirty(true)
            setLibrary(false)
            return true
          }} />}
        {!desktop && <AppUpdate dirty={dirty} busy={busy || printing} />}
        {poolError && <p className="error" role="alert">
          Der lokale Aufgabenpool ist nicht erreichbar. Eigene Aufgaben und geänderte Aufträge können fehlen.
          Prüfe die Browsereinstellungen und lade die Seite neu.
        </p>}
        {error && <p className="error" role="alert">{error}</p>}
        {library ? (
          desktop ? <DesktopLibrary key={String(recent)} initialRecent={recent} records={records} loading={busy} onDelete={remove} onRefresh={showLibrary}
            onHistory={setHistory} onRename={(before, after) => {
              if (record && record.id === before.id) setRecord({ ...record, id: after.id })
              void moveHistory(String(before.id), String(after.id)).catch(() => setError('Der Verlauf konnte nicht verschoben werden.'))
            }} onNew={() => open()} onOpenFile={openFile} /> :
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
              <button className="btn tool" onClick={() => setChanges(true)} disabled={busy || !catalog.state} aria-haspopup="dialog">
                <ListChecks />Geänderte Aufgaben
              </button>
              <button className="btn tool" onClick={() => setGenerating(true)} disabled={busy} aria-haspopup="dialog">
                {design === 'original' ? <WandSparkles /> : <Shuffle />}Probengenerator
              </button>
              {desktop && record && <button className="btn" disabled={busy} onClick={() => save(true)}>Speichern unter …</button>}
              <button className="btn" onClick={() => save()} disabled={busy || (!!record && !dirty)}>
                <Save />{accessing ? 'Speichert …' : 'Speichern'}
              </button>
              <button className="btn primary" onClick={() => print(false)} disabled={busy}>
                <Download />{printing ? 'PDF wird erstellt …' : 'PDF exportieren'}
              </button>
            </div>
          </div>
          <div className="workspace" inert={busy || printing}>
            {design === 'farbkasten' ? [editor, pool] : [pool, editor]}
          </div>
          {generating && <Generator initialSubject={subjectOf(probe)} tasks={catalog.tasks}
            onClose={() => setGenerating(false)} onApply={startDraft} />}
          {changes && catalog.state && <ChangesDialog probe={probe} state={catalog.state} onClose={() => setChanges(false)} />}
          {preview && <Preview print={preview} autoPrint={directPrint} onClose={() => setPreview(undefined)} />}
        </>}
      </main>
    </>
  )
}
