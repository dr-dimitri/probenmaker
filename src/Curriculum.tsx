import { useState } from 'react'
import { ArrowUpRight, BookOpen, Check, ChevronDown, Plus, Search, X } from 'lucide-react'
import { TaskList } from './tasks/TaskList'
import type { Task } from './tasks/schema'
import { searchAreas, subjects, type Area, type Subject, type Topic } from './curriculum/grade1'
import { subjectOf, type Probe } from './probe'

interface Props {
  probe: Probe
  onSubject: (subject: Subject) => void
  onTopic: (area: Area, topic: Topic) => void
  tasks: Task[]
  onPick: (task: Task) => void
}

export function Curriculum({ probe, onSubject, onTopic, tasks, onPick }: Props) {
  const subject = subjectOf(probe)
  const [showPool, setShowPool] = useState(!!probe.template && tasks.some(t => t.topicId.startsWith(subject.id + '/')))
  const [query, setQuery] = useState('')
  const [expanded, setExpanded] = useState(['1'])
  const areas = searchAreas(subject, query)
  const filtering = query.trim() !== ''

  function topicButton(area: Area, topic: Topic, standalone = false) {
    const active = probe.sections.some(s => !s.task && s.topicId === topic.id)
    return (
      <button key={topic.id} className={'topic ' + (standalone ? 'standalone' : '')}
        aria-pressed={active} onClick={() => onTopic(area, topic)}>
        {standalone && <span className="number">{area.number}</span>}
        <span className="grow">{topic.title}</span>
        <span className="toggle">{active ? <Check size={16} /> : <Plus size={16} />}</span>
      </button>
    )
  }

  return (
    <section className="panel syllabus" aria-labelledby="curriculum-title">
      <div className="panel-head">
        <h2 id="curriculum-title"><BookOpen />Aufgabenpool</h2>
        <a className="link" href={subject.source} target="_blank" rel="noreferrer">
          LehrplanPLUS <ArrowUpRight size={15} />
        </a>
      </div>
      <label className="field">
        Fach
        <span className="select-wrap">
          <select value={subject.id} onChange={event => {
            const next = subjects.find(s => s.id === event.target.value)!
            onSubject(next)
          }}>
            {subjects.map(s => <option value={s.id} key={s.id}>{s.name}</option>)}
          </select>
          <ChevronDown size={18} />
        </span>
      </label>
      <div className="bank-switch">
        <button aria-pressed={showPool} onClick={() => setShowPool(true)}>Aufgaben</button>
        <button aria-pressed={!showPool} onClick={() => setShowPool(false)}>Lehrplan</button>
      </div>
      {showPool ? <TaskList tasks={tasks} probe={probe} onPick={onPick} /> : <>
      <div className="search relative">
        <Search size={18} aria-hidden="true" />
        <input type="search" aria-label="Themen durchsuchen" placeholder="Themen durchsuchen …"
          value={query} onChange={event => setQuery(event.target.value)} />
        {query && <button className="icon-btn" aria-label="Suche löschen" onClick={() => setQuery('')}><X /></button>}
      </div>
      <div className="area-heading flex items-center justify-between gap-2">
        <h3 aria-live="polite">{filtering ? areas.reduce((n, area) => n + area.topics.length, 0) + ' Treffer' : 'Lernbereiche'}</h3>
        <span>Lehrplan Klasse {subject.grades}</span>
      </div>
      <div className="areas">
        {areas.map(area => {
          const open = filtering || expanded.includes(area.number)
          const isStandalone = area.topics[0].id === subject.id + '/' + area.number
          return (
            <div className="area" key={area.number}>
              {isStandalone ? topicButton(area, area.topics[0], true) : <>
                <button className="area-name" aria-expanded={open} aria-disabled={filtering}
                  onClick={() => {
                    if (filtering) return
                    setExpanded(open ? expanded.filter(n => n !== area.number) : [...expanded, area.number])
                  }}>
                  <span className="number">{area.number}</span>
                  <span className="grow">{area.title}</span>
                  {!filtering && <ChevronDown size={17} className={open ? 'rotate-180' : ''} />}
                </button>
                {open && <div className="topics">
                  {area.topics.map(topic => topicButton(area, topic))}
                </div>}
              </>}
            </div>
          )
        })}
        {!areas.length && <div className="no-results">
          <p>Kein passendes Thema in {subject.name}.</p>
          <button className="link" onClick={() => setQuery('')}>Alle Themen anzeigen</button>
        </div>}
      </div>
      </>}
    </section>
  )
}
