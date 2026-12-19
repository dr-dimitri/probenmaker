import { useEffect, useRef, useState } from 'react'
import { FileDown, X } from 'lucide-react'
import { download } from '../fileAccess'
import { writePool } from '../storage'
import { differences, propose, storeProposal } from '../sync/patch'
import { authorize, canSend, label, siteKey } from '../sync/delivery'
import { Challenge } from './Challenge'
import { TaskArt } from './TaskArt'
import { topicIndex } from './schema'
import type { Entry, Proposal } from '../sync/state'

export interface Selection { entry: Entry; revision: number }

const labels: Record<string, string> = { prompt: 'Auftrag', title: 'Titel', points: 'Punkte',
  topicId: 'Thema', half: 'Halbe Breite', order: 'Reihenfolge der Blöcke' }

export function ProposalDialog({ entry, revision, onClose }: Selection & { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [selected, setSelected] = useState<string[]>([])
  const [approved, setApproved] = useState<Proposal>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const changes = differences(entry)
  const task = !entry.central && entry.local
  const subjectTopic = task && topicIndex.get(task.topicId)
  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])

  async function save(send = false) {
    setBusy(true)
    try {
      const proposal = approved ?? propose(entry, revision, selected)
      if (send) {
        setApproved(await writePool(state => authorize(state, proposal)))
        setBusy(false)
        return
      }
      if (!approved) await writePool(state => storeProposal(state, proposal))
      download({ file: new Blob([JSON.stringify(proposal.patch)], { type: 'application/json' }),
        filename: entry.id + '.vorschlag.json' })
      onClose()
    } catch (reason) {
      setError(reason instanceof RangeError ? reason.message : 'Vorschlag konnte nicht gesichert werden.')
      setBusy(false)
    }
  }

  return <dialog ref={dialog} className="task-dialog panel" aria-labelledby="proposal-title"
    onCancel={event => busy ? event.preventDefault() : onClose()}>
    <div className="panel-head">
      <h2 id="proposal-title">{task ? 'Aufgabe vorschlagen' : 'Änderung vorschlagen'}</h2>
      <button className="icon-btn" aria-label="Schließen" onClick={onClose} disabled={busy}><X /></button>
    </div>
    <h3 className="mt-4 wrap-anywhere">{entry.local?.title}</h3>
    {task && subjectTopic && <>
      <p className="detail mt-1">{subjectTopic.subject.name} · {subjectTopic.topic.title} · {task.points}
        {task.points === 1 ? ' Punkt' : ' Punkte'}</p>
      <div className="my-4"><TaskArt task={task} /></div>
      {task.blocks.map(block => block.type === 'image' &&
        <p key={block.id} className="detail wrap-anywhere">Bildbeschreibung · {block.alt}</p>)}
    </>}
    <p className="detail mt-2">Bitte schicke keine personenbezogenen Daten in Texten oder Bildern.
      Der Vorschlag enthält deine Auswahl und technische Kennungen.</p>
    <fieldset disabled={busy || !!approved} className="mt-3">
      {task ? <label className="flex items-center gap-2 font-semibold">
        <input type="checkbox" checked={!!selected.length}
          onChange={event => setSelected(event.target.checked ? changes.map(item => item.path) : [])} />
        Ganze neue Aufgabe auswählen
      </label> : changes.map(change => <label key={change.path} className="proposal-field">
        <span className="flex items-center gap-2 font-semibold">
          <input type="checkbox" checked={selected.includes(change.path)}
            onChange={event => setSelected(event.target.checked ?
              [...selected, change.path] : selected.filter(path => path !== change.path))} />
          {labels[change.path] ?? change.path}
        </span>
        {change.op === 'remove' ? 'Entfernen' : change.path.endsWith('/data') ?
          <img className="max-h-36" src={String(change.value)} alt="Ausgewählter Bildausschnitt" /> :
          typeof change.value === 'string' ? change.value : JSON.stringify(change.value)}
      </label>)}
    </fieldset>
    {canSend ? <p className="detail mt-3">{siteKey ? 'Die Redaktion prüft deinen Vorschlag privat.' :
      'Die Redaktion prüft deinen Vorschlag privat in einem GitHub-Issue.'}
      {' '}Nach der Freigabe erscheint er automatisch im öffentlichen Aufgabenpool. Du brauchst kein GitHub-Konto.
      {' '}{siteKey ? 'Beim Senden prüft Cloudflare Turnstile die Anfrage.' :
        'Dein Browser löst beim Senden eine kurze Rechenaufgabe als Spamschutz.'}</p> :
      <p className="detail mt-3">Direkter Versand ist nicht eingerichtet. Du kannst die Auswahl als Datei weitergeben.</p>}
    {approved && (approved.delivery?.state === 'challenge' ? <Challenge id={approved.patch.proposalId} /> :
      <p className="detail mt-3">{label(approved)}. Den Status findest du unter „Poolstand und Sicherung“.</p>)}
    {error && <p className="error" role="alert">{error}</p>}
    <div className="toolbar justify-end mt-4">
      <button className="btn plain" onClick={onClose} disabled={busy}>{approved ? 'Fertig' : 'Abbrechen'}</button>
      <button className={canSend && !approved ? 'btn' : 'btn primary'} disabled={!selected.length || busy}
        onClick={() => save()}><FileDown />JSON exportieren</button>
      {canSend && !approved && <button className="btn primary" disabled={!selected.length || busy}
        onClick={() => save(true)}>Zur Prüfung senden</button>}
    </div>
  </dialog>
}
