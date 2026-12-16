import { useState } from 'react'
import { ArrowUpRight, Check, ChevronDown, Plus, Search, X } from 'lucide-react'
import type { Probe } from '../probe'
import { drawTask } from '../print/blocks'
import { Marks } from '../print/Preview'
import { contentWidth } from '../print/duplex'
import { cards, lisum, topicIndex, type Task } from './schema'
import { searchTasks } from './catalog'

export const taskMime = 'application/x-probenmaker-task'
export const sectionMime = 'application/x-probenmaker-section'

export function TaskArt({ task }: { task: Task }) {
  const width = contentWidth(false)
  const { drawing, height } = drawTask(task, width, (text, size) => text.length * size * .58)
  return <svg className="task-art" viewBox={[-2, -2, width + 4, height + 4].join(' ')}
    role="img" aria-label={task.prompt}><Marks sheet={drawing} /></svg>
}

interface Props {
  tasks: Task[]
  probe: Probe
  onPick: (task: Task) => void
}

export function TaskList({ tasks, probe, onPick }: Props) {
  const [query, setQuery] = useState('')
  const [topic, setTopic] = useState('')
  const topics = [...new Set(searchTasks(tasks, probe.subjectId, '').map(task => task.topicId))]
  const matches = searchTasks(tasks, probe.subjectId, query, topic)
  return <>
    <div className="search relative">
      <Search size={18} />
      <input type="search" aria-label="Aufgaben durchsuchen" placeholder="Aufgaben durchsuchen …"
        value={query} onChange={event => setQuery(event.target.value)} />
      {query && <button className="icon-btn" aria-label="Suche löschen" onClick={() => setQuery('')}><X /></button>}
    </div>
    {!!topics.length && <span className="select-wrap task-filter">
      <select aria-label="Thema filtern" value={topic} onChange={e => setTopic(e.target.value)}>
        <option value="">Alle Themen</option>
        {topics.map(id => <option key={id} value={id}>{topicIndex.get(id)!.topic.title}</option>)}
      </select>
      <ChevronDown size={17} />
    </span>}
    <div className="area-heading flex items-center justify-between gap-2">
      <h3 aria-live="polite">{matches.length} {matches.length === 1 ? 'Aufgabe' : 'Aufgaben'}</h3>
      <span>Ziehen oder anklicken</span>
    </div>
    <div className="bank-items">
      {matches.map(task => {
        const active = probe.sections.some(s => s.task?.id === task.id)
        return <div key={task.id} className={'task-card' + (active ? ' picked' : '')}>
          <button className="task-row" draggable={!active}
            onDragStart={e => {
              e.dataTransfer.effectAllowed = 'copy'
              e.dataTransfer.setData(taskMime, task.id)
            }}
            aria-pressed={active} aria-label={task.title} onClick={() => onPick(task)}>
            <span className="grow">
              <strong>{task.title}</strong>
              <span className="detail">{topicIndex.get(task.topicId)!.topic.title}</span>
            </span>
            <span className="points-caption">{task.points} P.</span>
            <span className="toggle">{active ? <Check size={16} /> : <Plus size={16} />}</span>
          </button>
          <details>
            <summary>Aufgabe ansehen</summary>
            <TaskArt task={task} />
            {task.card && <div className="attribution">
              Bearbeitet nach <a href={lisum.url + '#page=' + cards[task.card]} target="_blank" rel="noreferrer">
                LISUM 2020, Karte {task.card} <ArrowUpRight size={12} />
              </a> · <a href={lisum.licenseUrl} target="_blank" rel="noreferrer">{lisum.license}</a>
            </div>}
          </details>
        </div>
      })}
      {!matches.length && <div className="no-results">
        {topics.length ? <>
          <p>Keine passenden Aufgaben gefunden.</p>
          <button className="link" onClick={() => { setTopic(''); setQuery('') }}>Alle Aufgaben zeigen</button>
        </> : <p>Für dieses Fach gibt es noch keine Aufgaben. Im Lehrplan kannst du Themen mit Schreibflächen einfügen.</p>}
      </div>}
    </div>
  </>
}
