import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { autosave, checked, historyFor, recover, type Snapshot } from './storage/recovery'
import { basename } from './storage/documents'
import type { SavedProbe } from './storage'
import type { Probe } from './probe'

interface Props {
  probe: Probe
  record?: SavedProbe
  dirty: boolean
  busy: boolean
  history?: string
  onAction: (action: string) => void
  onOpenFile: (path: string) => Promise<boolean>
  onDismiss: () => void
  onRestore: (probe: Probe, original?: SavedProbe) => Promise<boolean>
  onSave: () => Promise<boolean>
  onError: (reason: string) => void
}

const date = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeStyle: 'short' })
const failure = 'Die lokale Sicherung konnte nicht aktualisiert werden. Speichere die Probe als Datei.'

export function DesktopSession(props: Props) {
  const { dirty, busy, record, probe, history, onDismiss, onRestore, onError } = props
  const [loaded, setLoaded] = useState(false)
  const [draft, setDraft] = useState<Awaited<ReturnType<typeof recover>>>()
  const [versions, setVersions] = useState<Snapshot[]>([])
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const [closing, setClosing] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const latest = useRef(props)
  latest.current = props

  useEffect(() => {
    let stopped = false
    recover().then(value => {
      if (!stopped) setDraft(value)
    }).catch(() => {
      if (!stopped) onError('Die Entwurfssicherung konnte nicht gelesen werden.')
    }).finally(() => { if (!stopped) setLoaded(true) })
    return () => { stopped = true }
  }, [onError])

  useEffect(() => {
    if (!loaded || draft || busy || !dirty) return
    timer.current = setTimeout(() => {
      void autosave(probe, record).catch(() => onError(failure))
    }, 400)
    return () => clearTimeout(timer.current)
  }, [loaded, draft, busy, dirty, probe, record, onError])

  useEffect(() => {
    let stopped = false
    if (history) historyFor(history).then(items => {
      if (!stopped) setVersions(items)
    }).catch(() => onError('Frühere Fassungen konnten nicht geladen werden.'))
    else setVersions([])
    return () => { stopped = true }
  }, [history, onError])

  // Subscribe before draining so a second OS open during startup is not lost.
  useEffect(() => {
    if (!loaded || draft) return
    let stopped = false
    let waiting = true
    let draining = false
    async function drain() {
      if (!waiting || draining || stopped || latest.current.busy || document.querySelector('dialog[open]')) return
      draining = true
      waiting = false
      try {
        const paths = await invoke<string[]>('take_documents')
        for (const path of paths) {
          if (stopped || !await latest.current.onOpenFile(path)) break
        }
      } catch { latest.current.onError('Die übergebene Datei konnte nicht geöffnet werden.') }
      finally { draining = false }
    }
    const unlisten = listen<string>('desktop-action', ({ payload }) => {
      if (stopped) return
      if (payload === 'files') { waiting = true; void drain(); return }
      if (latest.current.busy) return
      if (document.querySelector('dialog[open]') &&
        !(payload === 'print' && document.querySelector('dialog.preview[open]'))) return
      if (payload !== 'close') latest.current.onAction(payload)
      else if (latest.current.dirty) setClosing(true)
      else void invoke('close_window')
    })
    void unlisten.then(drain)
    const timer = setInterval(drain, 500)
    return () => {
      stopped = true
      clearInterval(timer)
      void unlisten.then(stop => stop())
    }
  }, [loaded, draft])

  // Keep the editor inert from the first paint until recovery is resolved.
  const visible = !loaded || Boolean(draft || closing || history)
  useLayoutEffect(() => {
    if (visible) dialog.current?.showModal()
    else dialog.current?.close()
  }, [visible])

  async function finish(save: boolean) {
    setClosing(false)
    if (save && !await props.onSave()) return
    clearTimeout(timer.current)
    try {
      await autosave()
      await invoke('close_window')
    } catch { onError(failure) }
  }

  return <dialog ref={dialog} className="task-dialog panel" aria-labelledby={loaded ? 'desktop-title' : 'desktop-loading'}
    onCancel={event => {
      event.preventDefault()
      if (loaded && !draft) { setClosing(false); onDismiss() }
    }}>
    {!loaded ? <p id="desktop-loading" role="status">Entwurfssicherung wird geprüft …</p> : draft ? <>
      <h2 id="desktop-title">Entwurf wiederherstellen?</h2>
      <p className="mt-4">{draft.snapshot.probe.title || 'Unbenannte Probe'} · {date.format(draft.snapshot.at)}</p>
      {draft.snapshot.path && <p className="detail break-all">{draft.snapshot.path}</p>}
      {draft.snapshot.path && !draft.original && <p>Die Originaldatei ist nicht erreichbar oder wurde geändert. Der Entwurf wird als Kopie geöffnet.</p>}
      <div className="toolbar dialog-actions">
        <button className="btn" onClick={async () => {
          try { await autosave(); setDraft(undefined) } catch { onError(failure) }
        }}>Verwerfen</button>
        <button className="btn primary" disabled={busy} onClick={async () => {
          if (await onRestore(draft.snapshot.probe, draft.original)) setDraft(undefined)
        }}>Wiederherstellen</button>
      </div>
    </> : closing ? <>
      <h2 id="desktop-title">Änderungen vor dem Beenden speichern?</h2>
      <p className="mt-4">{probe.title || 'Unbenannte Probe'}</p>
      <div className="toolbar dialog-actions">
        <button className="btn" onClick={() => setClosing(false)}>Abbrechen</button>
        <button className="btn" onClick={() => finish(false)}>Verwerfen</button>
        <button className="btn primary" disabled={busy} onClick={() => finish(true)}>Speichern</button>
      </div>
    </> : history ? <>
      <h2 id="desktop-title">Frühere Fassungen</h2>
      <p className="detail mt-3">{basename(history)}</p>
      {!versions.length && <p className="mt-4">Für diese Datei ist keine frühere Fassung verfügbar.</p>}
      {versions.map((item, i) => <div key={i} className="toolbar mt-3">
        <span>{date.format(item.at)}</span>
        <button className="btn" onClick={async () => {
          try {
            const previous = await checked(item.probe)
            if (await onRestore({ ...previous, title: ('Kopie von ' + previous.title).slice(0, 100) })) onDismiss()
          } catch { onError('Diese Fassung lässt sich nicht öffnen.') }
        }}>Als Kopie öffnen</button>
      </div>)}
      <div className="toolbar dialog-actions"><button className="btn" onClick={onDismiss}>Schließen</button></div>
    </> : null}
  </dialog>
}
