import { memo, useState } from 'react'
import { ArrowUpRight, Check, ChevronDown, Plus, Search, X } from 'lucide-react'
import type { Probe } from '../probe'
import { PointsField } from '../PointsField'
import { download } from '../files'
import { pack } from './transfer'
import { drawTask } from '../print/blocks'
import { Marks } from '../print/Preview'
import { contentWidth } from '../print/duplex'
import { cards, lisum, topicIndex, type Task } from './schema'
import { pool, searchTasks, taskMatches } from './catalog'

export const taskMime = 'application/x-probenmaker-task'
export const sectionMime = 'application/x-probenmaker-section'

export const TaskArt = memo(function TaskArt({ task }: { task: Task }) {
  const width = contentWidth(false)
  const { drawing, height } = drawTask(task, width, (text, size) => text.length * size * .58)
  return <svg className="task-art" viewBox={[-2, -2, width + 4, height + 4].join(' ')}
    role="img" aria-label={task.prompt}><Marks sheet={drawing} /></svg>
})

interface Props {
  tasks: Task[]
  probe: Probe
  overrides: ReadonlyMap<string, number>
  onPoints: (task: Task, points?: number) => void
  selected: string[]
  onFilter: (id: string) => void
  onPick: (task: Task) => void
  onDelete: (task: Task) => void
}

export function TaskList({ tasks, probe, selected, onFilter, onPick, onDelete, overrides, onPoints }: Props) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<string[]>([])
  const topics = [...new Set(searchTasks(tasks, probe.subjectId, '').map(task => task.topicId))]
  const matches = searchTasks(tasks, probe.subjectId, query, selected)
  return <>
    <div className="search relative">
      <Search size={18} />
      <input type="search" aria-label="Aufgaben durchsuchen" placeholder="Aufgaben durchsuchen …"
        value={query} onChange={event => setQuery(event.target.value)} />
      {query && <button className="icon-btn" aria-label="Suche löschen" onClick={() => setQuery('')}><X /></button>}
    </div>
    {!!topics.length && <span className="select-wrap task-filter">
      <select aria-label="Thema filtern" value={selected.length ? 'more' : ''} onChange={e => onFilter(e.target.value)}>
        {selected.length > 0 && <option value="more" disabled>Weiteres Thema auswählen</option>}
        <option value="">Alle Themen</option>
        {topics.filter(id => !selected.includes(id)).map(id => <option key={id} value={id}>{topicIndex.get(id)!.topic.title}</option>)}
      </select>
      <ChevronDown size={17} />
    </span>}
    <div className="area-heading flex items-center justify-between gap-2">
      <h3 aria-live="polite">{matches.length} {matches.length === 1 ? 'Aufgabe' : 'Aufgaben'}</h3>
      <span>Ziehen oder anklicken</span>
    </div>
    <div className="bank-items">
      {matches.map(task => {
        const section = probe.sections.find(s => s.task?.id === task.id)
        const active = !!section
        const evidence = taskMatches(task, query)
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
              {!!evidence?.length && <span className="search-match">{evidence.join(' · ')}</span>}
            </span>
            <span className="toggle">{active ? <Check size={16} /> : <Plus size={16} />}</span>
          </button>
          <PointsField label={'Punktevorgabe für ' + task.title} standard={section?.task?.points ?? task.points}
            points={section ? section.points : overrides.get(task.id)} onChange={points => onPoints(task, points)} />
          <details open={open.includes(task.id)} onToggle={event => {
            const expanded = event.currentTarget.open
            setOpen(list => expanded === list.includes(task.id) ? list :
              expanded ? [...list, task.id] : list.filter(id => id !== task.id))
          }}>
            <summary>Aufgabe ansehen{!pool.includes(task) && ' · Eigene Aufgabe'}</summary>
            {open.includes(task.id) && <TaskArt task={task} />}
            {task.card && <div className="attribution">
              Bearbeitet nach <a href={lisum.url + '#page=' + cards[task.card]} target="_blank" rel="noreferrer">
                LISUM 2020, Karte {task.card} <ArrowUpRight size={12} />
              </a> · <a href={lisum.licenseUrl} target="_blank" rel="noreferrer">{lisum.license}</a>
            </div>}
            {!pool.includes(task) && <div className="flex flex-wrap gap-4 mt-3">
              <button className="link" onClick={() => download({ file: pack([task]), filename: task.id + '.aufgaben.json' })}>
                Aufgabe sichern
              </button>
              <button className="link" onClick={() => onDelete(task)}>Aus Pool löschen</button>
            </div>}
          </details>
        </div>
      })}
      {!matches.length && <div className="no-results">
        {topics.length || selected.length ? <>
          <p>{!query.trim() && selected.length ? 'Zu dieser Auswahl gibt es noch keine Aufgaben.' : 'Keine passenden Aufgaben gefunden.'}</p>
          <button className="link" onClick={() => { onFilter(''); setQuery('') }}>Alle Aufgaben zeigen</button>
        </> : <p>Für dieses Fach gibt es noch keine Aufgaben. Unter „Eigene Aufgaben“ kannst du eine anlegen.</p>}
      </div>}
    </div>
  </>
}
