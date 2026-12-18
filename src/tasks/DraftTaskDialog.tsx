import { useEffect, useRef, useState } from 'react'
import { PencilLine, X } from 'lucide-react'
import { BlockFields, blockNames } from './BlockFields'
import { maxPromptLength, taskSchema, topicIndex, type Block, type Task } from './schema'
import { TaskArt } from './TaskArt'
import { checkSize, embedImage } from './transfer'

const hints: Partial<Record<Block['type'], string>> = {
  house: 'Die Zahlen links dürfen höchstens so groß wie die Dachzahl sein.',
  walls: 'Jede Mauer muss mit Zahlen von 0 bis 20 eindeutig lösbar sein.',
  counters: 'Beide Gruppen zusammen dürfen höchstens 10 Plättchen enthalten.',
  prices: 'Wähle zwei verschiedene Produkte und zwei Rechnungen mit eindeutigen, ganzen Preisen.',
  money: 'Prüfe die Beträge und die Lösung. Die Summe darf höchstens 20 sein.',
  match: 'Fülle beide Spalten ohne doppelte Einträge aus.',
  choices: 'Jede Zeile braucht unterschiedliche, ausgefüllte Antworten.',
  wordGrid: 'Alle Zeilen müssen gleich lang sein. Jedes Suchwort muss genau einmal waagrecht oder senkrecht vorkommen.',
  image: 'Gib eine Beschreibung und eine Höhe von 10 bis 125 mm ein.',
}

function validate(task: Task) {
  const result = taskSchema.safeParse(task)
  if (!result.success) {
    const [field, index] = result.error.issues[0].path
    if (field === 'title') return { error: 'Gib einen Titel mit bis zu 80 Zeichen ein.' }
    if (field === 'prompt') return { error: 'Gib einen Auftrag mit bis zu 150 Zeichen ein.' }
    const block = task.blocks[Number(index)]
    if (!block) return { error: 'Prüfe Thema und Aufgabeninhalt.' }
    return { error: blockNames[block.type] + ' · ' + (hints[block.type] ?? 'Prüfe die Eingaben in diesem Abschnitt.') }
  }
  try {
    checkSize(result.data)
    return { task: result.data }
  } catch (reason) {
    return { error: reason instanceof RangeError ? reason.message : 'Prüfe die Größe der Aufgabe.' }
  }
}

interface Props {
  task: Task
  onApply: (task: Task) => void
  onClose: () => void
}

export function DraftTaskDialog({ task, onApply, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const subject = topicIndex.get(task.topicId)!.subject
  const [original] = useState(() => taskSchema.strip().parse(task))
  const [draft, setDraft] = useState(original)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const valid = validate(draft)
  const changed = !valid.task || JSON.stringify(valid.task) !== JSON.stringify(original)

  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    element.querySelector('input')!.focus()
    return () => element.close()
  }, [])

  useEffect(() => {
    if (!changed) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [changed])

  function update(patch: Partial<Task>) {
    setError('')
    setDraft({ ...draft, ...patch })
  }

  function replaceBlock(index: number, block: Block) {
    update({ blocks: draft.blocks.map((previous, i) => i === index ? block : previous) })
  }

  async function replaceImage(index: number, file: File) {
    const block = draft.blocks[index]
    if (block.type !== 'image') return
    setBusy(true)
    try {
      replaceBlock(index, { ...block, data: await embedImage(file) })
    } catch (reason) {
      setError(reason instanceof RangeError ? reason.message : 'Das Bild konnte nicht geladen werden.')
    } finally { setBusy(false) }
  }

  return <dialog ref={dialog} className="task-dialog task-editor panel" aria-labelledby="edit-task-heading"
    onCancel={event => busy ? event.preventDefault() : onClose()}>
    <div className="panel-head">
      <h2 id="edit-task-heading"><PencilLine />Aufgabe bearbeiten</h2>
      <button className="icon-btn" aria-label="Schließen" onClick={onClose} disabled={busy}><X /></button>
    </div>
    <div className="task-editor-grid">
      <fieldset disabled={busy} className="task-inputs">
        <label className="field">Titel der Aufgabe
          <input value={draft.title} maxLength={80} onChange={event => update({ title: event.target.value })} />
        </label>
        <label className="field">Lehrplanthema
          <select value={draft.topicId} onChange={event => update({ topicId: event.target.value })}>
            {subject.areas.map(area => <optgroup key={area.number} label={area.title}>
              {area.topics.map(topic => <option key={topic.id} value={topic.id}>{topic.title}</option>)}
            </optgroup>)}
          </select>
        </label>
        <div>
          <div className="flex items-center justify-between">
            <label className="field" htmlFor="draft-prompt">Auftrag auf der Probe</label>
            <span className="detail">{draft.prompt.length} / {maxPromptLength}</span>
          </div>
          <textarea id="draft-prompt" value={draft.prompt} rows={2}
            onChange={event => update({ prompt: event.target.value.replace(/\n/g, ' ') })} />
        </div>
        {draft.blocks.map((block, i) => <fieldset className="block-fields" key={block.id ?? i}>
          <legend className={block.type === 'space' ? 'sr-only' : undefined}>{blockNames[block.type]}</legend>
          <BlockFields block={block} onChange={next => replaceBlock(i, next)}
            onImage={file => replaceImage(i, file)} />
        </fieldset>)}
      </fieldset>
      <div className="edit-preview">
        <h3>Vorschau</h3>
        {valid.task && <TaskArt task={valid.task} />}
        {(error || valid.error) && <p className="error" role="alert">{error || valid.error}</p>}
      </div>
    </div>
    <div className="toolbar dialog-actions">
      <p className="detail mr-auto">Nur für diese Probe. Der Aufgabenpool bleibt unverändert.</p>
      <button className="btn plain" onClick={onClose} disabled={busy}>Abbrechen</button>
      <button className="btn primary" disabled={!changed || !valid.task || busy} onClick={() => {
        if (!valid.task) return
        try {
          onApply(valid.task)
          onClose()
        } catch (reason) {
          setError(reason instanceof RangeError ? reason.message : 'Die Aufgabe konnte nicht übernommen werden.')
        }
      }}>{busy ? 'Bild wird geladen …' : 'In den Entwurf übernehmen'}</button>
    </div>
  </dialog>
}
