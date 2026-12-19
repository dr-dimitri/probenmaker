import { useState } from 'react'
import { ArrowUpRight, BookOpen, Check, ChevronDown, ListFilter, Plus, Search, X } from 'lucide-react'
import { TaskList } from './tasks/TaskList'
import { PoolTools } from './tasks/PoolTools'
import { NewTask } from './tasks/NewTask'
import type { TaskPool } from './tasks/catalog'
import { topicIndex, type Task } from './tasks/schema'
import { deleteTask, StaleTaskError } from './storage'
import { searchAreas, subjects, type Subject, type Topic } from './curriculum/grade1'
import { subjectOf, type Probe } from './probe'
import { askUser } from './confirm'

interface Props {
  probe: Probe
  onSubject: (subject: Subject) => void
  catalog: TaskPool
  onPick: (task: Task) => void
}

export function Curriculum({ probe, onSubject, catalog, onPick }: Props) {
  const { tasks } = catalog
  const subject = subjectOf(probe)
  const [showPool, setShowPool] = useState(tasks.some(t => t.topicId.startsWith(subject.id + '/')))
  const [selected, setSelected] = useState<string[]>([])
  const counts = new Map<string, number>()
  for (const task of tasks) counts.set(task.topicId, (counts.get(task.topicId) ?? 0) + 1)
  const [query, setQuery] = useState('')
  const [expanded, setExpanded] = useState(['1'])
  const areas = searchAreas(subject, query)
  const filtering = query.trim() !== ''
  const [dialog, setDialog] = useState(false)
  const [message, setMessage] = useState('')
  const [revision, setRevision] = useState(0)

  function added(items: Task[]) {
    const names = new Set(items.map(item => topicIndex.get(item.topicId)!.subject.name))
    setMessage((items.length === 1 ? '1 Aufgabe' : items.length + ' Aufgaben') + ' gespeichert für ' + [...names].join(', ') + '.')
    setDialog(false)
    if (names.has(subject.name)) {
      if (!items.some(item => selected.includes(item.topicId))) setSelected([])
      setShowPool(true)
      setRevision(n => n + 1)
    }
  }

  async function remove(task: Task) {
    const reset = catalog.local.get(task.id) === 'customized'
    const question = reset
      ? 'Deine Anpassung von „' + task.title + '“ löschen und die aktuelle zentrale Fassung verwenden?'
      : '„' + task.title + '“ aus dem Pool löschen?'
    if (!await askUser(question + ' Deine Proben behalten die Aufgabe.')) return
    try {
      await deleteTask(task)
      setMessage(reset ? 'Original im Pool wiederhergestellt.' : 'Aufgabe aus dem Pool gelöscht.')
    } catch (reason) {
      setMessage(reason instanceof StaleTaskError
        ? 'Die Aufgabe wurde in einem anderen Tab geändert oder gelöscht.'
        : 'Die Aufgabe konnte nicht gelöscht werden.')
    }
  }

  function toggleFilter(id: string) {
    setSelected(current => current.includes(id) ? current.filter(t => t !== id) : [...current, id])
  }

  function topicButton(topic: Topic, standalone = false) {
    const active = selected.includes(topic.id)
    return (
      <button key={topic.id} className={'topic ' + (standalone ? 'standalone' : '')}
        aria-pressed={active} onClick={() => { toggleFilter(topic.id); setShowPool(true) }}>
        {standalone && <span className="number">{topic.id.split('/')[1]}</span>}
        <span className="grow">{topic.title}
          {!!topic.matches?.length && <span className="search-match">{topic.matches.join(' · ')}</span>}
        </span>
        <span className="detail">{counts.get(topic.id) ?? 0}</span>
        <span className="toggle">{active ? <Check size={16} /> : <ListFilter size={16} />}</span>
      </button>
    )
  }

  return (
    <section className="panel syllabus" aria-labelledby="curriculum-title">
      <div className="panel-head">
        <h2 id="curriculum-title"><BookOpen />Aufgabenpool</h2>
        <div className="flex items-center gap-2">
          <button className="link" onClick={() => setDialog(true)}><Plus size={16} />Eigene Aufgaben</button>
          {catalog.state && <PoolTools state={catalog.state} />}
        </div>
      </div>
      {dialog && <NewTask subject={subject} topicId={selected.at(-1)} catalog={catalog} onClose={() => setDialog(false)} onSaved={added} />}
      {message && <div className="task-notice">
        <span aria-live="polite">{message}</span>
        <button className="icon-btn" aria-label="Hinweis schließen" onClick={() => setMessage('')}><X /></button>
      </div>}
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
      {!!selected.length && <div className="filter-tags" aria-label="Aktive Themenfilter">
        {selected.map(id => {
          const title = topicIndex.get(id)!.topic.title
          return <button key={id} onClick={() => toggleFilter(id)} aria-label={'Filter entfernen: ' + title}>
            {title}<X size={14} />
          </button>
        })}
        {selected.length > 1 && <button className="link" onClick={() => setSelected([])}>Alle entfernen</button>}
      </div>}
      {showPool ? <TaskList key={revision} catalog={catalog} probe={probe} onPick={onPick} onDelete={remove}
        onSaved={() => setMessage('Auftrag im Aufgabenpool gespeichert.')}
        selected={selected} onFilter={id => id ? toggleFilter(id) : setSelected([])} /> : <>
      <p className="detail mt-3">Wähle ein Thema, um die Aufgaben zu filtern. Die Zahl zeigt, wie viele Aufgaben es dazu gibt.</p>
      <div className="search relative">
        <Search size={18} aria-hidden="true" />
        <input type="search" aria-label="Themen durchsuchen" placeholder="Themen durchsuchen …"
          value={query} onChange={event => setQuery(event.target.value)} />
        {query && <button className="icon-btn" aria-label="Suche löschen" onClick={() => setQuery('')}><X /></button>}
      </div>
      <div className="area-heading flex items-center justify-between gap-2">
        <h3 aria-live="polite">{filtering ? areas.reduce((n, area) => n + area.topics.length, 0) + ' Treffer' : 'Lernbereiche'}</h3>
        <a className="link" href={subject.source} target="_blank" rel="noreferrer">
          LehrplanPLUS {subject.grades} <ArrowUpRight size={15} />
        </a>
      </div>
      <div className="areas">
        {areas.map(area => {
          const open = filtering || expanded.includes(area.number)
          const isStandalone = area.topics[0].id === subject.id + '/' + area.number
          return (
            <div className="area" key={area.number}>
              {isStandalone ? topicButton(area.topics[0], true) : <>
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
                  {area.topics.map(topic => topicButton(topic))}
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
