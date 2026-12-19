import { useEffect, useRef, useState, type FormEvent } from 'react'
import { PencilLine, X } from 'lucide-react'
import { download } from '../fileAccess'
import { StaleTaskError } from '../storage'
import { maxPromptLength, taskSchema, type Task } from './schema'
import { TaskArt } from './TaskArt'
import { checkSize } from './transfer'

interface Props {
  task: Task
  scope: 'pool' | 'draft'
  onApply: (next: Task) => void | Promise<void>
  onClose: () => void
}

export function PromptDialog({ task, scope, onApply, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const key = 'pool-eingabe/' + task.id
  const [value, setValue] = useState(() => {
    try { return (scope === 'pool' && sessionStorage.getItem(key)) || task.prompt }
    catch { return task.prompt }
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const changed = value.trim() !== task.prompt
  const tooLong = value.length > maxPromptLength
  const inPool = scope === 'pool'

  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    element.querySelector('textarea')!.focus()
    return () => element.close()
  }, [])

  useEffect(() => {
    if (!changed) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [changed])

  useEffect(() => {
    if (!inPool) return
    const preserve = () => {
      try { sessionStorage.setItem(key, value) } catch { /* The dialog stays open for export. */ }
      setError('Der Speicher wurde aktualisiert. Sichere deinen Text vor dem Neuladen.')
    }
    window.addEventListener('pool-upgrade', preserve)
    return () => window.removeEventListener('pool-upgrade', preserve)
  }, [inPool, key, value])

  function close() {
    try { if (inPool) sessionStorage.removeItem(key) } catch { /* Storage unavailable. */ }
    onClose()
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!changed || busy || tooLong) return
    const prompt = taskSchema.shape.prompt.safeParse(value)
    if (!prompt.success) {
      setError(value.trim() ? 'Entferne Tabulatoren und andere Steuerzeichen.' : 'Gib einen Auftrag ein.')
      return
    }
    setBusy(true)
    try {
      const next = { ...task, prompt: prompt.data }
      checkSize(next)
      await onApply(next)
      close()
    } catch (reason) {
      setError(reason instanceof RangeError ? reason.message :
        reason instanceof StaleTaskError
          ? 'Die Aufgabe wurde in einem anderen Tab geändert oder gelöscht. Kopiere deinen Text und öffne die Aufgabe erneut.'
          : 'Der Auftrag konnte nicht gespeichert werden. Prüfe den freien Speicher und die Browsereinstellungen.')
      setBusy(false)
    }
  }

  return <dialog ref={dialog} className="task-dialog prompt-dialog panel" aria-labelledby="prompt-heading"
    onCancel={event => busy ? event.preventDefault() : close()}>
    <div className="panel-head">
      <h2 id="prompt-heading"><PencilLine />Auftrag ändern</h2>
      <button className="icon-btn" aria-label="Schließen" onClick={close} disabled={busy}><X /></button>
    </div>
    <form onSubmit={submit}>
      <h3>{task.title}</h3>
      <p className="detail mt-1" id="prompt-scope">{inPool
        ? 'Wenn du diese Aufgabe künftig einfügst, gilt der neue Auftrag. Bestehende Entwürfe und Proben bleiben unverändert.'
        : 'Nur für diese Probe. Klicke nach dem Übernehmen im Editor auf „Speichern“. Der Aufgabenpool bleibt unverändert.'}</p>
      <div className="flex items-center justify-between mt-4">
        <label className="field" htmlFor="prompt">Auftrag auf der Probe</label>
        <span className="detail">{value.length} / {maxPromptLength}</span>
      </div>
      <textarea id="prompt" rows={3} aria-describedby="prompt-scope" aria-invalid={tooLong || undefined}
        value={value} disabled={busy} onChange={event => {
          setValue(event.target.value.replace(/\n/g, ' '))
          setError('')
        }} />
      {error && <p className="error" role="alert">{error}</p>}
      {error && <button type="button" className="link" onClick={() =>
        download({ file: new Blob([value], { type: 'text/plain' }), filename: task.id + '.txt' })}>
        Eingabe als Text sichern
      </button>}
      {tooLong ? <p className="error" role="alert">Kürze den Auftrag auf höchstens {maxPromptLength} Zeichen.</p>
        : <TaskArt task={{ ...task, prompt: value.trim() }} />}
      <div className="toolbar justify-end mt-5">
        <button type="button" className="btn plain" onClick={close} disabled={busy}>Abbrechen</button>
        <button type="submit" className="btn primary" disabled={!changed || busy || tooLong}>
          {busy ? 'Speichert …' : inPool ? 'Im Pool speichern' : 'In den Entwurf übernehmen'}
        </button>
      </div>
    </form>
  </dialog>
}
