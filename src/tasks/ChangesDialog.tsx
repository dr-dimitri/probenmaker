import { useCallback, useEffect, useRef, useState } from 'react'
import { FileDown, FolderPlus, ListChecks, Send, X } from 'lucide-react'
import { download } from '../fileAccess'
import type { Probe } from '../probe'
import { listProbes, writePool } from '../storage'
import { changedTasks, includeSaved, type TaskChoice } from '../sync/changes'
import { authorize, authorizedProposal, canSend, label, siteKey } from '../sync/delivery'
import { storeProposal } from '../sync/patch'
import type { PoolState, Proposal } from '../sync/state'
import { blockNames } from './BlockFields'
import { Challenge } from './Challenge'
import { topicIndex, type Task } from './schema'
import { TaskArt } from './TaskArt'

const names: Record<string, string> = { prompt: 'Auftrag', title: 'Titel', points: 'Punkte',
  topicId: 'Thema', half: 'Breite', order: 'Aufbau' }

function description({ task, original, proposal }: TaskChoice) {
  if (!proposal) return
  if (proposal.patch.create) return 'Neue Aufgabe · wird vollständig gesendet'
  const changed = proposal.patch.changes.map(({ path }) => {
    if (path === 'points') return 'Punkte von ' + original!.points + ' auf ' + task.points
    if (names[path]) return names[path]
    const id = path.split('/')[1]
    const block = task.blocks.find(b => b.id === id) ?? original?.blocks.find(b => b.id === id)
    return block ? blockNames[block.type] : 'Baustein'
  })
  return [...new Set(changed)].join(' · ')
}

function Version({ caption, task }: { caption: string; task: Task }) {
  const { topic } = topicIndex.get(task.topicId)!
  return <section className="change-version">
    <h3>{caption} · {task.title}</h3>
    <p className="detail">{topic.title} · {task.points} {task.points === 1 ? 'Punkt' : 'Punkte'}
      {task.half && ' · Halbe Breite'}</p>
    <TaskArt task={task} />
    {task.blocks.map(block => block.type === 'image' &&
      <p className="detail" key={block.id}>Bildbeschreibung · {block.alt}</p>)}
  </section>
}

function Comparison({ choice }: { choice: TaskChoice }) {
  const [open, setOpen] = useState(false)
  return <details onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>{choice.original ? 'Änderungen ansehen' : 'Aufgabe ansehen'}</summary>
    {open && <div className="change-preview">
      {choice.original && <Version caption="Zentraler Pool" task={choice.original} />}
      <Version caption="Vorschlag" task={choice.task} />
    </div>}
  </details>
}

interface Props { probe: Probe; state: PoolState; onClose: () => void }

export function ChangesDialog({ probe, state, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [snapshot] = useState(state)
  const [groups, setGroups] = useState(() => changedTasks(probe, snapshot))
  const [withSaved, setWithSaved] = useState(false)
  const [choices, setChoices] = useState(() => groups.map(group => group[0]))
  const [selected, setSelected] = useState<TaskChoice[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [queue, setQueue] = useState<string[]>([])
  const [failed, setFailed] = useState<string[]>([])
  const [total, setTotal] = useState(0)
  const running = busy || !!queue.length
  const current = queue[0]
  const rows = choices.map(choice => {
    const sent = choice.proposal && authorizedProposal(state, choice.proposal)
    const available = !!choice.proposal && (!sent || (sent.delivery?.state === 'challenge' && !sent.accepted.length))
    return { choice, sent, available }
  })
  const selectable = rows.filter(row => row.available && row.choice.original).map(row => row.choice)
  const all = selectable.length > 0 && selectable.every(choice => selected.includes(choice))
  const selection = rows.filter(row => row.available && selected.includes(row.choice))

  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])

  const finish = useCallback((id: string, failure: boolean) => {
    if (failure) setFailed(list => [...list, id])
    setQueue(list => list.filter(item => item !== id))
  }, [])

  async function loadSaved() {
    setBusy(true)
    setError('')
    try {
      const combined = includeSaved(groups, await listProbes(), snapshot)
      setGroups(combined)
      setChoices(combined.map((group, i) => choices[i] ?? group[0]))
      setWithSaved(true)
    } catch { setError('Gespeicherte Proben konnten nicht geladen werden.') }
    finally { setBusy(false) }
  }

  async function send() {
    if (!canSend || running || !selection.length) return
    setBusy(true)
    setError('')
    try {
      const items = await writePool(snapshot => selection.map(({ choice }) => authorize(snapshot, choice.proposal!)))
      const ids = items.filter(item => item.delivery?.state === 'challenge' && !item.accepted.length)
        .map(item => item.patch.proposalId)
      setSelected([])
      setFailed([])
      setTotal(ids.length)
      setQueue(ids)
    } catch { setError('Die Auswahl konnte nicht gespeichert werden. Es wurde nichts versendet.') }
    finally { setBusy(false) }
  }

  async function exportFile(item: Proposal) {
    setBusy(true)
    setError('')
    try {
      await writePool(snapshot => storeProposal(snapshot, item))
      download({ file: new Blob([JSON.stringify(item.patch)], { type: 'application/json' }),
        filename: item.patch.taskId + '.vorschlag.json' })
    } catch { setError('Der Vorschlag konnte nicht gesichert werden.') }
    finally { setBusy(false) }
  }

  return <dialog ref={dialog} className="task-dialog changes-dialog panel" aria-labelledby="changes-title"
    onCancel={event => running ? event.preventDefault() : onClose()}>
    <div className="panel-head">
      <h2 id="changes-title"><ListChecks />Geänderte Aufgaben</h2>
      <button className="icon-btn" aria-label="Schließen" onClick={onClose} disabled={running}><X /></button>
    </div>
    <div className="change-count">
      <span className="detail">Offener Entwurf · Alle Fächer im Pool{withSaved && ' · Gespeicherte Proben'}</span>
      {!withSaved && <button className="link" disabled={running} onClick={loadSaved}>
        <FolderPlus size={16} />Gespeicherte Proben einbeziehen
      </button>}
    </div>
    {!groups.length ? <p>Es gibt keine geänderten Aufgaben.</p> : <>
      <p className="detail">{canSend ? 'Die Redaktion erhält nur ausgewählte Änderungen und technische Kennungen. Nach der Freigabe erscheinen sie im öffentlichen Pool.' :
          'Direkter Versand ist nicht eingerichtet. Du kannst jeden Vorschlag als JSON exportieren.'}
        {' '}Bitte prüfe Texte und Bilder auf personenbezogene Daten.</p>
      {choices.some(choice => choice.proposal?.patch.create) && <p className="detail mt-1">
        Neue Aufgaben wählst du einzeln aus. Sie werden vollständig übertragen.
      </p>}
      <div className="change-count">
        <h3>{groups.length} {groups.length === 1 ? 'Aufgabe' : 'Aufgaben'}</h3>
        {canSend && selectable.length > 0 && <button className="link" disabled={running} onClick={() => {
          const own = selected.filter(choice => !choice.original)
          setSelected(all ? own : [...own, ...selectable])
        }}>{all ? 'Auswahl der Änderungen aufheben' : 'Alle Änderungen auswählen'}</button>}
      </div>
      <ul className="change-list">
        {rows.map(({ choice, sent, available }, i) => {
          const { task, source, proposal } = choice
          const group = groups[i]
          const id = sent?.patch.proposalId
          const checked = selected.includes(choice)
          return <li key={task.id}>
            <div className="change-heading">
              <label>
                {canSend && <input type="checkbox" checked={checked || (!!id && queue.includes(id))}
                  disabled={running || !available} aria-label={task.title} onChange={() =>
                    setSelected(checked ? selected.filter(item => item !== choice) : [...selected, choice])} />}
                <strong>{task.title}</strong>
              </label>
              <span className="detail">{topicIndex.get(task.topicId)!.subject.name}</span>
              {group.length === 1 ? <span className="change-source">{source}</span> :
                <select aria-label={'Fassung für ' + task.title} title={source} disabled={running} value={group.indexOf(choice)}
                  onChange={event => {
                    const next = group[Number(event.target.value)]
                    setChoices(list => list.map(item => item === choice ? next : item))
                    setSelected(list => list.filter(item => item !== choice))
                  }}>
                  {group.map((variant, index) => <option value={index} key={variant.source}>{variant.source}</option>)}
                </select>}
            </div>
            {choice.problem ? <p className="detail">{choice.problem}</p> : <>
              <p className="changed-fields">{description(choice)}</p>
              <p>{task.prompt}</p>
              <div className="change-tools">
                <Comparison choice={choice} />
                <button className="link" disabled={running} onClick={() => exportFile(sent ?? proposal!)}>
                  <FileDown size={14} />JSON exportieren
                </button>
              </div>
              {sent && <p className="delivery-status" aria-live="polite">
                {id === current ? 'Versand läuft …' : queue.includes(id!) ? 'Wartet auf Versand' :
                  failed.includes(id!) && available ? 'Prüfung fehlgeschlagen. Wähle die Aufgabe für einen neuen Versuch aus.' : label(sent)}
              </p>}
            </>}
          </li>
        })}
      </ul>
      {canSend && !total && <p className="detail mt-3">{siteKey ?
        'Cloudflare Turnstile prüft jede Einreichung.' : 'Der Browser prüft jeden Vorschlag einzeln zum Schutz vor Spam.'}</p>}
      {current ? <div className="batch-progress">
        <strong>Versand · {total - queue.length + 1} von {total}</strong>
        <Challenge key={current} id={current} onFinish={finish} />
      </div> : total > 0 && <p className="detail mt-3" aria-live="polite">
        {failed.length ? 'Prüfung bei ' + failed.length + ' von ' + total + ' fehlgeschlagen. ' : ''}
        Den Versandstatus jeder Aufgabe findest du auch unter „Poolstand und Sicherung“.
      </p>}
    </>}
    {error && <p className="error" role="alert">{error}</p>}
    <div className="toolbar dialog-actions">
      {canSend && !!groups.length && !running && <p className="detail mr-auto">{selection.length} ausgewählt</p>}
      {current ? <button className="btn" onClick={() => {
        setQueue([])
        setError('Versand gestoppt. Bereits gestartete Übertragungen können noch ankommen.')
      }}>Versand stoppen</button> : <>
        <button className="btn plain" onClick={onClose} disabled={busy}>{total || !groups.length ? 'Fertig' : 'Abbrechen'}</button>
        {canSend && !!groups.length && <button className="btn primary" onClick={send} disabled={!selection.length || busy}>
          <Send />Zur Prüfung senden
        </button>}
      </>}
    </div>
  </dialog>
}
