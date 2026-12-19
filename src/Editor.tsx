import { useState, type DragEvent } from 'react'
import { ArrowDown, ArrowUp, ChevronDown, Eraser, Eye, FilePenLine, GripVertical, PencilLine, Plus, X } from 'lucide-react'
import { fitsBackup } from './files'
import { trackEdit } from './sync/drafts'
import {
  addSpace, addTask, commonArea, defaultTitle, examTitle, moveSection, sectionId, sectionSpace, subjectOf, totalPoints,
  type Probe, type Section,
} from './probe'
import { topicIndex, writingSpace, type Space, type Task } from './tasks/schema'
import { SpaceDialog, SpaceFields, SpacePreview, SpaceSelect } from './SpaceSelect'
import { rulings } from './rulings'
import { contentWidth } from './print/duplex'
import { PointsField } from './PointsField'
import { exampleSize, fillExample } from './tasks/catalog'
import { checkSize } from './tasks/transfer'
import { sectionMime, taskMime } from './tasks/TaskList'
import { TaskArt } from './tasks/TaskArt'
import { PromptDialog } from './tasks/PromptDialog'
import { DraftTaskDialog } from './tasks/DraftTaskDialog'

interface Props {
  illustration: string
  probe: Probe
  tasks: Task[]
  onChange: (probe: Probe) => void
  onClear: () => void
  onPreview: () => void
}

function SpaceTools({ space, onUpdate }: { space: Space; onUpdate: (space: Space) => void }) {
  const [warning, setWarning] = useState('')
  function change(next: Space) {
    try {
      onUpdate(next)
      setWarning('')
    } catch (reason) {
      if (!(reason instanceof RangeError)) throw reason
      setWarning('Dafür reicht der Platz auf A4 nicht. Wähle weniger Zeilen.')
    }
  }
  return <>
    <SpaceFields space={space} onChange={change} />
    {warning && <p className="error" role="alert">{warning}</p>}
  </>
}

export function Editor({ probe, tasks, onChange, onClear, onPreview, illustration }: Props) {
  const subject = subjectOf(probe)
  const { sections } = probe
  const duplex = !!probe.template
  const [target, setTarget] = useState<number>()
  const [addingSpace, setAddingSpace] = useState(false)
  const [editing, setEditing] = useState<{ index: number; quick: boolean }>()
  const fallback = duplex ? examTitle(subject) : defaultTitle(subject)
  const area = commonArea(sections)
  const sampleSize = exampleSize(subject.id, tasks)
  const hasTasks = sections.some(s => s.task)

  function update(i: number, section: Section) {
    if (section.task && section.task !== sections[i].task) {
      section = trackEdit(sections[i], section, tasks.find(task => task.id === section.task?.id))
    }
    const next = { ...probe, sections: sections.map((s, j) => i === j ? section : s) }
    if (section.task !== sections[i].task && !fitsBackup(next)) {
      throw new RangeError('Die Probe ist zu groß für eine Sicherung. Verkleinere das Bild oder kürze die Aufgabe.')
    }
    onChange(next)
  }

  function changeTemplate(value: string) {
    const next = value === 'duplex' ? 'duplex' : undefined
    const autoTitle = next ? examTitle(subject) : defaultTitle(subject)
    onChange({ ...probe, template: next, title: probe.title === fallback ? autoTitle : probe.title })
  }

  function dragOver(event: DragEvent, index: number) {
    const types = event.dataTransfer.types
    if (!types.includes(taskMime) && !types.includes(sectionMime)) return
    event.preventDefault()
    event.stopPropagation()
    event.dataTransfer.dropEffect = types.includes(taskMime) ? 'copy' : 'move'
    setTarget(index)
  }

  function drop(event: DragEvent, index: number) {
    event.preventDefault()
    event.stopPropagation()
    setTarget(undefined)
    const task = tasks.find(t => t.id === event.dataTransfer.getData(taskMime))
    if (task) {
      onChange(addTask(probe, task, index))
      return
    }
    const from = sections.findIndex(s => sectionId(s) === event.dataTransfer.getData(sectionMime))
    if (from < 0 || from === index) return
    const next = [...sections]
    const [item] = next.splice(from, 1)
    next.splice(index, 0, item)
    onChange({ ...probe, sections: next })
  }

  return (
    <section id="entwurf" className={'panel editor' + (target === sections.length ? ' drag-in' : '')}
      aria-labelledby="editor-title" onDragOver={event => dragOver(event, sections.length)}
      onDragLeave={event => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setTarget(undefined)
      }}
      onDrop={event => drop(event, sections.length)} onDragEnd={() => setTarget(undefined)}>
      <div className="panel-head">
        <h2 id="editor-title"><FilePenLine />Probenentwurf</h2>
        <div className="flex items-center gap-5">
          <button className="link clear-draft" onClick={onClear} disabled={!sections.length}>
            <Eraser size={16} />Probe leeren
          </button>
          <button className="link" onClick={onPreview}><Eye size={16} /> Vorschau</button>
        </div>
      </div>
      <div className="fields">
        <label className="field">Vorlage
          <span className="select-wrap">
            <select value={probe.template ?? 'plain'} onChange={e => changeTemplate(e.target.value)}>
              <option value="duplex">Leistungsnachweis · A4</option>
              <option value="plain" disabled={hasTasks}>Schreibblatt · A4</option>
            </select>
            <ChevronDown size={18} />
          </span>
        </label>
        <label className="field">Datum <span className="optional">(optional)</span>
          <input type="date" min="1900-01-01" max="9999-12-31" value={probe.date}
            onChange={e => onChange({ ...probe, date: e.target.value })} />
        </label>
        <label className="field col-span-full">Titel der Probe
          <input value={probe.title} maxLength={100} placeholder={fallback}
            onChange={e => onChange({ ...probe, title: e.target.value })} />
        </label>
        {duplex && <label className="field col-span-full">Untertitel <span className="optional">(optional)</span>
          <input value={probe.subtitle ?? ''} maxLength={80} placeholder={area || 'z. B. ' + subject.areas[0].title}
            onChange={e => onChange({ ...probe, subtitle: e.target.value })} />
        </label>}
      </div>
      <div className="selected-title">
        <h3 aria-live="polite">{duplex ? 'Aufgaben' : 'Schreibflächen'} <span>{sections.length}</span></h3>
        <button className="link space-picker" onClick={() => setAddingSpace(true)} aria-haspopup="dialog">
          <Plus size={15} />Schreibfläche
        </button>
        {duplex && <strong aria-live="polite">{totalPoints(probe)} {totalPoints(probe) === 1 ? 'Punkt' : 'Punkte'}</strong>}
      </div>
      {addingSpace && <SpaceDialog onSelect={style => {
        onChange(addSpace(probe, style))
        setAddingSpace(false)
      }} onClose={() => setAddingSpace(false)} />}
      {!sections.length ? (
        <div className="empty">
          <img src={illustration} width="186" height="136" alt="" />
          <h4>Deine Vorlage ist noch leer</h4>
          <p>{duplex ? 'Ziehe Aufgaben hierher oder wähle sie mit dem Plus aus.' : 'Wähle über „+ Schreibfläche“ ein Muster aus.'}</p>
          {duplex && sampleSize < exampleSize(subject.id) && <p>Das Beispiel ist nur noch teilweise oder nicht mehr verfügbar.</p>}
          {duplex && sampleSize > 0 &&
            <button className="btn" onClick={() => onChange(fillExample(probe, tasks))}>
              Beispiel mit {sampleSize} Aufgaben laden
            </button>}
        </div>
      ) : (
        <ol className="grid gap-3">
          {sections.map((s, i) => {
            const space = sectionSpace(s, subject.id)
            const title = s.title ?? (space.style === 'blank' ? 'Zeichenfläche' :
              rulings[space.style].guides ? 'Linien' : 'Kästchen')
            const label = s.title ?? 'Schreibfläche ' + (i + 1)
            return <li className={'draft-card' + (target === i ? ' drag-in' : '')} key={sectionId(s)}
              onDragOver={event => dragOver(event, i)} onDrop={event => drop(event, i)}>
              <div className="section-item">
                <span className="handle" draggable title="Verschieben" onDragStart={event => {
                  event.dataTransfer.setData(sectionMime, sectionId(s))
                  event.dataTransfer.effectAllowed = 'move'
                }}><GripVertical size={17} /></span>
                <span className="number">{i + 1}</span>
                <div className="grow min-w-0">
                  {s.area && s.title !== s.area && <p className="detail">{s.area}</p>}
                  <strong>{title}</strong>
                </div>
                <div className="flex items-center actions">
                  {duplex && <PointsField label={'Punkte für ' + label} standard={s.task?.points}
                    points={s.points} onChange={points => update(i, { ...s, points })} />}
                  <button className="icon-btn" aria-label={label + ' nach oben'} disabled={!i}
                    onClick={() => onChange(moveSection(probe, i, -1))}><ArrowUp /></button>
                  <button className="icon-btn" aria-label={label + ' nach unten'} disabled={i === sections.length - 1}
                    onClick={() => onChange(moveSection(probe, i, 1))}><ArrowDown /></button>
                  <button className="icon-btn" aria-label={label + ' entfernen'}
                    onClick={() => onChange({ ...probe, sections: sections.filter(item => item !== s) })}><X /></button>
                </div>
              </div>
              <div className="draft-body">
                {!duplex ? <>
                  <SpaceSelect value={space.style} onChange={style => update(i, { ...s, space: { ...space, style } })} />
                  <p className="detail mt-2">Die Zeilenzahl passt sich dem freien Platz auf dem Schreibblatt an.</p>
                </> : s.task ? <>
                  <TaskArt task={s.task} />
                  <div className="flex items-center flex-wrap gap-4 mt-3">
                    <button className="link" aria-haspopup="dialog" onClick={() => setEditing({ index: i, quick: false })}>
                      <PencilLine size={15} />Aufgabe bearbeiten
                    </button>
                    <button className="link" aria-haspopup="dialog" onClick={() => setEditing({ index: i, quick: true })}>
                      Auftrag ändern
                    </button>
                  </div>
                  {editing?.index === i && (editing.quick ?
                    <PromptDialog task={s.task} scope="draft" onClose={() => setEditing(undefined)}
                      onApply={task => update(i, { ...s, task })} /> :
                    <DraftTaskDialog task={s.task} onClose={() => setEditing(undefined)}
                      onApply={task => update(i, { ...s, task, title: task.title, topicId: task.topicId,
                        area: topicIndex.get(task.topicId)!.area.title })} />)}
                  {s.task.blocks.some(writingSpace) && <details className="space-editor">
                    <summary>Schreibflächen anpassen</summary>
                    {s.task.blocks.map((block, j) => {
                      const current = writingSpace(block)
                      return current && <SpaceTools key={j} space={current} onUpdate={next => {
                        if (!s.task) return
                        const replacement = block.type === 'pictures' || block.type === 'table'
                          ? { ...block, writing: next } : next
                        const task = { ...s.task, blocks: s.task.blocks.map((b, k) => k === j ? replacement : b) }
                        checkSize(task)
                        update(i, { ...s, task })
                      }} />
                    })}
                  </details>}
                </> : <>
                  <SpaceTools space={space} onUpdate={next => {
                    checkSize({ title, prompt: s.title ?? '', blocks: [next] })
                    update(i, { ...s, space: next })
                  }} />
                  <SpacePreview space={space} width={contentWidth(false)} />
                </>}
                {duplex && i > 0 && <label className="break-choice">
                  <input type="checkbox" checked={!!s.pageBreak} onChange={e => update(i, { ...s, pageBreak: e.target.checked })} />
                  Auf neuer Seite beginnen
                </label>}
              </div>
            </li>
          })}
        </ol>
      )}
    </section>
  )
}
