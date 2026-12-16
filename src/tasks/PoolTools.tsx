import { useRef, useState } from 'react'
import { Archive, FileDown, FileUp, X } from 'lucide-react'
import { download } from '../files'
import { writePool } from '../storage'
import { poolFile, readPoolFile, restore } from '../sync/backup'
import type { PoolState } from '../sync/state'

export function PoolTools({ state }: { state: PoolState }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const checked = state.meta.checked
  async function importFile(file?: File) {
    if (!file) return
    setBusy(true)
    try {
      const data = await readPoolFile(file)
      await writePool(current => restore(current, data))
      setNotice('Poolsicherung eingelesen. Bestehende Anpassungen bleiben erhalten.')
    } catch { setNotice('Die Sicherung konnte nicht eingelesen werden. Der Pool bleibt unverändert.') }
    finally { setBusy(false) }
  }
  return <>
    <button className="icon-btn" aria-label="Poolstand und Sicherung" title="Poolstand und Sicherung"
      onClick={() => { setNotice(''); dialog.current?.showModal() }}><Archive /></button>
    <dialog ref={dialog} className="task-dialog panel" aria-labelledby="sync-title">
      <div className="panel-head"><h2 id="sync-title">Poolstand und Sicherung</h2>
        <button className="icon-btn" aria-label="Schließen" onClick={() => dialog.current?.close()}><X /></button>
      </div>
      <p>Stand {state.meta.revision} · {checked ? 'Zuletzt abgeglichen am ' + new Date(checked).toLocaleString('de-DE') :
        'Lokal verfügbar'}</p>
      <p className="detail mt-3">Die Sicherung enthält eigene Aufgaben, lokale Änderungen, Varianten und Vorschläge.
        Proben sicherst du separat unter „Meine Proben“. Beim Einlesen wird nichts versendet.</p>
      <div className="toolbar mt-4">
        <button className="btn" disabled={busy} onClick={() => {
          try { download(poolFile(state)) } catch { setNotice('Die Poolsicherung ist zu groß.') }
        }}><FileDown />Pool sichern</button>
        <input ref={input} hidden type="file" accept=".json,application/json" onChange={event => {
          void importFile(event.target.files?.[0])
          event.target.value = ''
        }} />
        <button className="btn" disabled={busy} onClick={() => input.current?.click()}><FileUp />Sicherung einlesen</button>
      </div>
      {notice && <p className="detail mt-3" aria-live="polite">{notice}</p>}
    </dialog>
  </>
}
