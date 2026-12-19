import { useState } from 'react'
import { Check, ChevronDown, Eye, PencilLine, Plus, Search, X } from 'lucide-react'
import { TaskSymbol } from '../design/TaskSymbol'
import type { Probe } from '../probe'
import { download } from '../fileAccess'
import { hash } from '../sync/contract'
import { savePoolTask } from '../storage'
import { pack } from './transfer'
import { topicIndex, type Task } from './schema'
import { searchTasks, taskMatches, type TaskPool } from './catalog'
import { ProposalDialog, type Selection } from './ProposalDialog'
import { PromptDialog } from './PromptDialog'
import { TaskArt } from './TaskArt'

export const taskMime = 'application/x-probenmaker-task'
export const sectionMime = 'application/x-probenmaker-section'

interface Props {
  catalog: TaskPool
  probe: Probe
  selected: string[]
  onFilter: (id: string) => void
  onPick: (task: Task) => void
  onDelete: (task: Task) => void
  onSaved: () => void
}

export function TaskList({ catalog, probe, selected, onFilter, onPick, onDelete, onSaved }: Props) {
  const { tasks } = catalog
  const [compareId, setCompareId] = useState<string>()
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<string[]>([])
  const [selection, setSelection] = useState<Selection>()
  const [editing, setEditing] = useState<Task>()
  const topics = [...new Set(searchTasks(tasks, probe.subjectId, '').map(task => task.topicId))]
  const matches = searchTasks(tasks, probe.subjectId, query, selected)
  return <>
    {selection && <ProposalDialog {...selection} onClose={() => setSelection(undefined)} />}
    {editing && <PromptDialog task={editing} scope="pool" onClose={() => setEditing(undefined)}
      onApply={async next => {
        await savePoolTask(next, editing)
        onSaved()
      }} />}
    <div className="task-search">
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
    </div>
    <div className="area-heading flex items-center justify-between gap-2">
      <h3 aria-live="polite">{matches.length} {matches.length === 1 ? 'Aufgabe' : 'Aufgaben'}</h3>
      <span>Ziehen oder anklicken</span>
    </div>
    <div className="bank-items">
      {matches.map(task => {
        const active = probe.sections.some(s => s.task?.id === task.id)
        const evidence = taskMatches(task, query)
        const local = catalog.local.get(task.id)
        const entry = catalog.state?.entries.get(task.id)
        const customized = local === 'customized'
        return <div key={task.id} className={'task-card' + (active ? ' picked' : '')}>
          <button className="task-row" draggable={!active}
            onDragStart={e => {
              e.dataTransfer.effectAllowed = 'copy'
              e.dataTransfer.setData(taskMime, task.id)
            }}
            aria-pressed={active} aria-label={task.title} onClick={() => onPick(task)}>
            <TaskSymbol block={task.blocks[0]} />
            <span className="grow">
              <strong>{task.title}</strong>
              <span className="detail">{topicIndex.get(task.topicId)!.topic.title}
                {local && <span className="task-origin">{customized ? 'Angepasst' : 'Eigene Aufgabe'}</span>}
                {entry?.deleted ? ' · Zentral entfernt' : entry?.retry ? ' · Erneute Prüfung' :
                  entry?.conflicts.length ? ' · Zwei Fassungen' : ''}
              </span>
              {!!evidence?.length && <span className="search-match">{evidence.join(' · ')}</span>}
            </span>
            <span className="points-caption">{task.points} P.</span>
            <span className="toggle">{active ? <Check size={16} /> : <Plus size={16} />}</span>
          </button>
          <button className="link edit-prompt" aria-haspopup="dialog" title="Auftrag ändern" onClick={() => setEditing(task)}>
            <PencilLine size={15} /><span>Auftrag ändern</span>
          </button>
          <details open={open.includes(task.id)} onToggle={event => {
            const expanded = event.currentTarget.open
            setOpen(list => expanded === list.includes(task.id) ? list :
              expanded ? [...list, task.id] : list.filter(id => id !== task.id))
          }}>
            <summary title="Aufgabe ansehen"><Eye size={16} /><span>Aufgabe ansehen</span></summary>
            {open.includes(task.id) && <TaskArt task={task} />}
            {local && <div className="flex flex-wrap gap-4 mt-3">
              {entry && !entry.deleted && <button className="link" aria-haspopup="dialog"
                onClick={() => setSelection({ entry, revision: catalog.state!.meta.revision })}>
                {entry.central ? 'Änderung vorschlagen' : 'Aufgabe vorschlagen'}
              </button>}
              <button className="link" onClick={() => download({ file: pack([task], customized), filename: task.id + '.aufgaben.json' })}>
                Aufgabe sichern
              </button>
              <button className="link" onClick={() => onDelete(task)}>
                {customized ? 'Original verwenden' : 'Aus Pool löschen'}
              </button>
            </div>}
            {open.includes(task.id) && entry && (entry.local || entry.variants.length > 0) &&
              <div className="grid gap-3 mt-3">
                {entry.local && entry.central && !entry.retry && !entry.conflicts.length &&
                  <button className="link" aria-expanded={compareId === task.id}
                    onClick={() => setCompareId(compareId === task.id ? undefined : task.id)}>
                    Zentrale Fassung {compareId === task.id ? 'ausblenden' : 'ansehen'}
                  </button>}
                {entry.local && entry.central && (entry.retry || !!entry.conflicts.length || compareId === task.id) && <div>
                  <h4>Zentrale Fassung · {entry.central.title} · {entry.central.points} P.</h4>
                  <TaskArt task={entry.central} />
                  <button className="link" onClick={() => download({ file: pack([entry.central!]),
                    filename: task.id + '.zentral.aufgaben.json' })}>Zentrale Fassung sichern</button>
                </div>}
                {entry.variants.map((variant, index) => variant && hash(variant) !== hash(entry.central) &&
                  hash(variant) !== hash(task) && <div key={index}>
                    <h4>Gesicherte Fassung · {variant.title} · {variant.points} P.</h4>
                    <TaskArt task={variant} />
                    <button className="link" onClick={() => download({ file: pack([variant], !!entry.central),
                      filename: task.id + '.variante.aufgaben.json' })}>Variante sichern</button>
                  </div>)}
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
