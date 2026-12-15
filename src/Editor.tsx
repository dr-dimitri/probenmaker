import { ArrowDown, ArrowUp, Eye, FilePenLine, X } from 'lucide-react'
import { defaultTitle, moveSection, subjectOf, type Probe } from './probe'
import notebook from './notebook.svg'

interface Props {
  probe: Probe
  onChange: (probe: Probe) => void
  onPreview: () => void
}

export function Editor({ probe, onChange, onPreview }: Props) {
  const subject = subjectOf(probe)
  return (
    <section id="entwurf" className="panel editor" aria-labelledby="editor-title">
      <div className="panel-head">
        <h2 id="editor-title"><FilePenLine />Probenentwurf</h2>
        <button className="link" onClick={onPreview}><Eye size={16} /> Vorschau</button>
      </div>
      <div className="fields">
        <label className="field">Titel der Probe
          <input value={probe.title} maxLength={100} placeholder={defaultTitle(subject)}
            onChange={e => onChange({ ...probe, title: e.target.value })} />
        </label>
        <label className="field">Datum <span className="optional">(optional)</span>
          <input type="date" min="1900-01-01" max="9999-12-31" value={probe.date}
            onChange={e => onChange({ ...probe, date: e.target.value })} />
        </label>
      </div>
      <h3 className="selected-title" aria-live="polite">Ausgewählte Themen <span>{probe.sections.length}</span></h3>
      {!probe.sections.length ? (
        <div className="empty">
          <img src={notebook} width="186" height="136" alt="" />
          <h4>Noch keine Themen ausgewählt</h4>
          <p>Füge mit dem Plus im Lehrplan die Themen für deine Probe hinzu.</p>
        </div>
      ) : (
        <ol className="grid gap-3">
          {probe.sections.map((s, i) => <li className="section-item" key={s.topicId}>
            <span className="number">{i + 1}</span>
            <div className="grow min-w-0">
              {s.title !== s.area && <p className="detail">{s.area}</p>}
              <strong>{s.title}</strong>
            </div>
            <div className="flex items-center actions">
              <button className="icon-btn" aria-label={s.title + ' nach oben'} disabled={!i}
                onClick={() => onChange(moveSection(probe, i, -1))}><ArrowUp /></button>
              <button className="icon-btn" aria-label={s.title + ' nach unten'} disabled={i === probe.sections.length - 1}
                onClick={() => onChange(moveSection(probe, i, 1))}><ArrowDown /></button>
              <button className="icon-btn" aria-label={s.title + ' entfernen'}
                onClick={() => onChange({ ...probe, sections: probe.sections.filter(item => item !== s) })}><X /></button>
            </div>
          </li>)}
        </ol>
      )}
    </section>
  )
}
