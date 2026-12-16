import { useState, type DragEvent } from 'react'
import { ArrowDown, ArrowUp, Eye, FilePenLine, GripVertical, Plus, X } from 'lucide-react'
import {
  addTask, defaultTitle, examTitle, moveSection, pointsFor, sectionId, subjectOf, toggleTopic, totalPoints,
  type Probe, type Section,
} from './probe'
import { topicIndex, type Space, type Task } from './tasks/schema'
import { fillExample } from './tasks/catalog'
import { checkSize } from './tasks/transfer'
import { sectionMime, taskMime, TaskArt } from './tasks/TaskList'
import notebook from './notebook.svg'

interface Props {
  probe: Probe
  tasks: Task[]
  onChange: (probe: Probe) => void
  onPreview: () => void
}

function SpaceTools({ space, onUpdate }: { space: Space; onUpdate: (space: Space) => void }) {
  const [warning, setWarning] = useState('')
  function change(patch: Partial<Space>) {
    try {
      onUpdate({ ...space, ...patch })
      setWarning('')
    } catch (reason) {
      if (!(reason instanceof RangeError)) throw reason
      setWarning('Dafür reicht der Platz auf A4 nicht. Wähle weniger Zeilen.')
    }
  }
  return <>
    <div className="space-tools">
      <label className="field">Schreibfläche
        <select value={space.style} onChange={e => change({ style: e.target.value as Space['style'] })}>
          <option value="grid">Kästchen</option>
          <option value="lines">Linien</option>
          <option value="primary">Schreiblinien · Klasse 1</option>
          <option value="blank">Zeichenfläche</option>
        </select>
      </label>
      <label className="field">Zeilen
        <select value={space.rows} onChange={e => change({ rows: Number(e.target.value) })}>
          {Array.from({ length: 10 }, (_, n) => <option key={n}>{n + 1}</option>)}
        </select>
      </label>
    </div>
    {warning && <p className="error" role="alert">{warning}</p>}
  </>
}

export function Editor({ probe, tasks, onChange, onPreview }: Props) {
  const subject = subjectOf(probe)
  const { sections } = probe
  const duplex = !!probe.template
  const [target, setTarget] = useState<number>()
  const fallback = duplex ? examTitle(subject) : defaultTitle(subject)
  const area = new Set(sections.map(s => s.area)).size === 1 ? sections[0].area : ''
  const hasTasks = sections.some(s => s.task)

  function update(i: number, patch: Partial<Section>) {
    onChange({ ...probe, sections: sections.map((s, j) => i === j ? { ...s, ...patch } : s) })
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
        <button className="link" onClick={onPreview}><Eye size={16} /> Vorschau</button>
      </div>
      <div className="fields">
        <label className="field">Vorlage
          <select value={probe.template ?? 'plain'} onChange={e => changeTemplate(e.target.value)}>
            <option value="duplex">Leistungsnachweis · A4 beidseitig</option>
            <option value="plain" disabled={hasTasks}>Schreibblatt · nur Themen</option>
          </select>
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
          <input value={probe.subtitle ?? ''} maxLength={80} placeholder={area || 'z. B. Zahlen und Operationen'}
            onChange={e => onChange({ ...probe, subtitle: e.target.value })} />
        </label>}
      </div>
      <div className="selected-title">
        <h3 aria-live="polite">{duplex ? 'Aufgaben' : 'Ausgewählte Themen'} <span>{sections.length}</span></h3>
        <label className="link space-picker">
          <Plus size={15} />{duplex ? 'Schreibfläche' : 'Thema hinzufügen'}
          <select aria-label="Platzhalter hinzufügen" value="" onChange={event => {
            const entry = topicIndex.get(event.target.value)
            if (entry) onChange(toggleTopic(probe, entry.area, entry.topic))
          }}>
            <option value="" disabled>Thema für die Schreibfläche wählen</option>
            {subject.areas.map(area => <optgroup key={area.number} label={area.title}>
              {area.topics.map(topic => <option key={topic.id} value={topic.id}
                disabled={sections.some(s => s.topicId === topic.id && !s.task)}>{topic.title}</option>)}
            </optgroup>)}
          </select>
        </label>
        {duplex && <strong aria-live="polite">{totalPoints(probe)} {totalPoints(probe) === 1 ? 'Punkt' : 'Punkte'}</strong>}
      </div>
      {!sections.length ? (
        <div className="empty">
          <img src={notebook} width="186" height="136" alt="" />
          <h4>{duplex ? 'Deine Vorlage ist noch leer' : 'Noch keine Themen ausgewählt'}</h4>
          <p>{duplex ? 'Ziehe Aufgaben hierher oder wähle sie mit dem Plus aus.' : 'Wähle oben „Thema hinzufügen“ für eine Schreibfläche.'}</p>
          {duplex && subject.id === 'mathematik' &&
            <button className="btn" onClick={() => onChange(fillExample(probe))}>
              Beispiel mit 8 Aufgaben laden
            </button>}
        </div>
      ) : (
        <ol className="grid gap-3">
          {sections.map((s, i) => {
            const space: Space = s.space ?? { type: 'space', style: subject.id === 'mathematik' ? 'grid' : 'lines', rows: 4 }
            return <li className={'draft-card' + (target === i ? ' drag-in' : '')} key={sectionId(s)}
              onDragOver={event => dragOver(event, i)} onDrop={event => drop(event, i)}>
              <div className="section-item">
                <span className="handle" draggable title="Verschieben" onDragStart={event => {
                  event.dataTransfer.setData(sectionMime, sectionId(s))
                  event.dataTransfer.effectAllowed = 'move'
                }}><GripVertical size={17} /></span>
                <span className="number">{i + 1}</span>
                <div className="grow min-w-0">
                  {s.title !== s.area && <p className="detail">{s.area}</p>}
                  <strong>{s.title}</strong>
                </div>
                <div className="flex items-center actions">
                  {duplex && <label className="small-number">
                    <input type="number" aria-label={'Punkte für ' + s.title} min={0} max={99}
                      onFocus={e => e.target.select()}
                      value={s.points ?? (s.task ? pointsFor(s) : '')} placeholder="–"
                      onChange={e => update(i, { points: e.target.value === '' ? undefined :
                        Math.max(0, Math.min(99, Math.trunc(e.target.valueAsNumber))) })} /> P.
                  </label>}
                  <button className="icon-btn" aria-label={s.title + ' nach oben'} disabled={!i}
                    onClick={() => onChange(moveSection(probe, i, -1))}><ArrowUp /></button>
                  <button className="icon-btn" aria-label={s.title + ' nach unten'} disabled={i === sections.length - 1}
                    onClick={() => onChange(moveSection(probe, i, 1))}><ArrowDown /></button>
                  <button className="icon-btn" aria-label={s.title + ' entfernen'}
                    onClick={() => onChange({ ...probe, sections: sections.filter(item => item !== s) })}><X /></button>
                </div>
              </div>
              {duplex && <div className="draft-body">
                {s.task ? <>
                  <TaskArt task={s.task} />
                  {s.task.blocks.some(block => block.type === 'space') && <details className="space-editor">
                    <summary>Schreibflächen anpassen</summary>
                    {s.task.blocks.map((block, j) => block.type === 'space' &&
                      <SpaceTools key={j} space={block} onUpdate={next => {
                        const task = { ...s.task!, blocks: s.task!.blocks.map((b, k) => k === j ? next : b) }
                        checkSize(task)
                        update(i, { task })
                      }} />)}
                  </details>}
                </> : <SpaceTools space={space} onUpdate={next => update(i, { space: next })} />}
                {i > 0 && <label className="break-choice">
                  <input type="checkbox" checked={!!s.pageBreak} onChange={e => update(i, { pageBreak: e.target.checked })} />
                  Auf neuer Seite beginnen
                </label>}
              </div>}
            </li>
          })}
        </ol>
      )}
    </section>
  )
}
