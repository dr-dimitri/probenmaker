import { useEffect, useRef, type FormEvent } from 'react'
import { ChevronDown, X } from 'lucide-react'
import { subjectOf, toggleTopic, type Probe } from './probe'
import { Drawing, mm } from './print/drawing'
import { Marks } from './print/Preview'
import { drawSpace } from './print/space'
import { defaultStyle, rulingIds, rulingLabel, rulings, rulingSize } from './rulings'
import { topicIndex, type Space } from './tasks/schema'

type Style = Space['style']
type Props =
  | { value: Style; onChange: (style: Style) => void; imageOnly?: false }
  | { value: Style | ''; onChange: (style: Style | '') => void; imageOnly: true }

const groups = [
  { label: 'Linien', ids: rulingIds.filter(id => rulings[id].guides > 0) },
  { label: 'Kästchen', ids: rulingIds.filter(id => !rulings[id].guides) },
]

export function SpacePreview({ space, width, miniature = false }: { space: Space; width: number; miniature?: boolean }) {
  const drawing = new Drawing(() => 0)
  const h = drawSpace(drawing, 0, 0, width, space)
  // Keep the scale fixed across samples so the different spacings stay visible.
  const height = miniature ? 22 * mm : h
  return <svg className={miniature ? 'ruling-sample' : 'space-preview'} aria-hidden="true"
    viewBox={[-1, (h - height) / 2 - 1, width + 2, height + 2].join(' ')}>
    <Marks sheet={drawing} />
  </svg>
}

function Sample({ style }: { style: Style }) {
  const ruling = style !== 'blank' ? rulings[style] : undefined
  const rows = ruling?.guides === 4 ? 1 : ruling?.guides === 0 ? Math.round(20 / ruling.mm) : 2
  return <SpacePreview miniature space={{ type: 'space', style, rows }} width={40 * mm} />
}

export function SpaceSelect(props: Props) {
  const style = props.value
  return <label className="field">Schreibfläche
    <span className="ruling-select">
      <select name="style" value={style} onChange={event => {
        const value = event.target.value as Style | ''
        if (value) props.onChange(value)
        else if (props.imageOnly) props.onChange('')
      }}>
        {groups.map(group => <optgroup key={group.label} label={group.label}>
          {group.ids.map(id => <option key={id} value={id}>{rulingLabel(id)}</option>)}
        </optgroup>)}
        <option value="blank">Zeichenfläche</option>
        {props.imageOnly && <option value="">Nur Bild</option>}
      </select>
      {style && <Sample style={style} />}
      <ChevronDown size={17} aria-hidden="true" />
    </span>
  </label>
}

interface DialogProps {
  probe: Probe
  onChange: (probe: Probe) => void
  onClose: () => void
}

export function SpaceDialog({ probe, onChange, onClose }: DialogProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const subject = subjectOf(probe)
  const preset = defaultStyle(subject.id)
  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const entry = topicIndex.get(String(form.get('topic')))
    if (!entry) return
    onChange(toggleTopic(probe, entry.area, entry.topic, form.get('style') as Style))
    onClose()
  }

  function choice(style: Style) {
    return <label className="ruling-choice" key={style}>
      <input type="radio" name="style" value={style} defaultChecked={style === preset} />
      <Sample style={style} />
      {style === 'blank' ? <span>Zeichenfläche</span> :
        <span>Lineatur {rulings[style].code} <small>{rulingSize(style)}</small></span>}
    </label>
  }

  return <dialog ref={dialog} className="task-dialog space-dialog panel" aria-labelledby="space-heading" onCancel={onClose}>
    <div className="panel-head">
      <h2 id="space-heading">Schreibfläche hinzufügen</h2>
      <button className="icon-btn" aria-label="Schließen" onClick={onClose}><X /></button>
    </div>
    <form onSubmit={submit}>
      <label className="field">{subject.name} · Thema
        <select name="topic" required defaultValue="">
          <option value="" disabled>Thema wählen</option>
          {subject.areas.map(area => <optgroup key={area.number} label={area.title}>
            {area.topics.map(topic => <option key={topic.id} value={topic.id}
              disabled={probe.sections.some(s => s.topicId === topic.id && !s.task)}>{topic.title}</option>)}
          </optgroup>)}
        </select>
      </label>
      <div className="ruling-groups">
        {groups.map(group => <fieldset key={group.label}>
          <legend>{group.label}</legend>
          {group.ids.map(choice)}
        </fieldset>)}
        <fieldset><legend>Ohne Lineatur</legend>{choice('blank')}</fieldset>
      </div>
      <div className="toolbar justify-end mt-5">
        <button type="button" className="btn plain" onClick={onClose}>Abbrechen</button>
        <button type="submit" className="btn primary">Einfügen</button>
      </div>
    </form>
  </dialog>
}
