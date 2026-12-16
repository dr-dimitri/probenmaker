import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, Search, Shuffle, WandSparkles, X } from 'lucide-react'
import { searchAreas, subjects, type Subject } from './curriculum/grade1'
import { deviations, drawTasks, type Deviation } from './drawTasks'
import { fitsBackup, maxSections } from './files'
import { addTask, newExam, totalPoints, type Probe } from './probe'
import { poolGrade, searchTasks } from './tasks/catalog'
import { topicIndex, type Task } from './tasks/schema'

interface Props {
  initialSubject: Subject
  tasks: Task[]
  onClose: () => void
  onApply: (probe: Probe) => void
}

function taskCount(count: number) {
  return count + (count === 1 ? ' Aufgabe' : ' Aufgaben')
}

function pointCount(points: number) {
  return points + (points === 1 ? ' Punkt' : ' Punkte')
}

function TopicPicker({ subject, tasks, selected, onChange }: {
  subject: Subject
  tasks: Task[]
  selected: string[]
  onChange: (selection: string[]) => void
}) {
  const [query, setQuery] = useState('')
  const areas = searchAreas(subject, query)
  const counts = new Map<string, number>()
  for (const task of tasks) counts.set(task.topicId, (counts.get(task.topicId) ?? 0) + 1)
  const available = areas.flatMap(a => a.topics.map(t => t.id)).filter(id => counts.has(id))
  const allSelected = available.every(id => selected.includes(id))

  if (!tasks.length) return <p className="no-results">
    Für dieses Fach gibt es noch keine Aufgaben. Wähle ein anderes Fach oder lege im Aufgabenpool eigene Aufgaben an.
  </p>

  return <>
    <div className="flex items-center justify-between gap-2 mt-5">
      <h3>Lehrplanthemen</h3>
      {!!available.length && <button className="link" onClick={() => onChange(allSelected
        ? selected.filter(id => !available.includes(id)) : [...new Set([...selected, ...available])])}>
        {query.trim() ? (allSelected ? 'Treffer abwählen' : 'Alle Treffer auswählen')
          : (allSelected ? 'Alle abwählen' : 'Alle auswählen')}
      </button>}
    </div>
    <div className="search relative">
      <Search size={18} />
      <input type="search" aria-label="Lehrplanthemen durchsuchen" placeholder="Thema, Nummer oder Stichwort suchen …"
        value={query} onChange={event => setQuery(event.target.value)} />
      {query && <button className="icon-btn" aria-label="Suche löschen" onClick={() => setQuery('')}><X /></button>}
    </div>
    <div className="generator-topics" key={query}>
      {areas.map(area => <fieldset key={area.number}>
        <legend>{area.number} · {area.title}</legend>
        {area.topics.map(topic => {
          const checked = selected.includes(topic.id)
          const count = counts.get(topic.id) ?? 0
          return <label key={topic.id}>
            <input type="checkbox" checked={checked} disabled={!count && !checked} aria-label={topic.title}
              onChange={() => onChange(checked ? selected.filter(id => id !== topic.id) : [...selected, topic.id])} />
            <span className="grow">{topic.title}
              {!!topic.matches?.length && <span className="search-match">{topic.matches.join(' · ')}</span>}
            </span>
            <span className="detail">{taskCount(count)}</span>
          </label>
        })}
      </fieldset>)}
      {!areas.length && <div className="no-results">
        Kein passendes Thema in {subject.name}.
        <button className="link" onClick={() => setQuery('')}>Alle Themen anzeigen</button>
      </div>}
    </div>
  </>
}

const steps = ['Fach & Themen', 'Umfang', 'Vorschlag']

export function Generator({ initialSubject, tasks, onClose, onApply }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [step, setStep] = useState(0)
  const [subject, setSubject] = useState(initialSubject)
  const [selected, setSelected] = useState<string[]>([])
  const [countInput, setCountInput] = useState<string>()
  const [targetInput, setTargetInput] = useState<string>()
  const [deviation, setDeviation] = useState<Deviation>(2)
  const [proposal, setProposal] = useState<Probe>()
  const [notice, setNotice] = useState<{ nearest: number } | 'tooLarge'>()

  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])
  useEffect(() => {
    dialog.current?.querySelector<HTMLElement>('[data-step-start]')?.focus()
  }, [step])

  const pool = searchTasks(tasks, subject.id, '')
  const candidates = pool.filter(task => selected.includes(task.topicId))
  const limit = Math.min(maxSections, candidates.length)
  const count = Number(countInput ?? Math.min(5, limit))
  const validCount = Number.isInteger(count) && count > 0 && count <= limit
  // Suggest an attainable total until the teacher enters a specific target.
  const suggested = validCount ? candidates.slice(0, count).reduce((sum, t) => sum + t.points, 0) : ''
  const target = Number(targetInput ?? suggested)
  const validTarget = targetInput !== '' && Number.isSafeInteger(target) && target >= 0 && target <= maxSections * 99
  const range = target + ' bis ' + (target + deviation) + ' Punkte'
  const course = subject.name + ' · ' + poolGrade + '. Klasse'
  const selection = selected.length + (selected.length === 1 ? ' Thema' : ' Themen') + ' · ' + taskCount(candidates.length)
  const choices = step === 2 && count === 1
    ? candidates.filter(t => t.id !== proposal?.sections[0].task?.id && t.points >= target && t.points <= target + deviation)
    : candidates

  function generate() {
    const result = drawTasks(choices, count, target, deviation)
    if (!result?.tasks) {
      setNotice(result)
      setStep(1)
      return
    }
    // When all tasks are required, a reshuffle can still vary their order.
    if (step === 2 && result.tasks.every((task, i) => task.id === proposal?.sections[i].task?.id)) {
      result.tasks.reverse()
    }
    const next = result.tasks.reduce((probe, task) => addTask(probe, task), newExam(subject))
    if (!fitsBackup(next)) {
      setNotice('tooLarge')
      setStep(1)
      return
    }
    setNotice(undefined)
    setProposal(next)
    setStep(2)
  }

  return <dialog ref={dialog} className="task-dialog panel generator" aria-labelledby="generator-title" onCancel={onClose}>
    <div className="panel-head">
      <h2 id="generator-title"><WandSparkles />Probengenerator</h2>
      <button className="icon-btn" aria-label="Schließen" onClick={onClose}><X /></button>
    </div>
    <ol className="generator-steps" aria-label="Schritte">
      {steps.map((label, index) => <li key={label} aria-current={index === step ? 'step' : undefined}>
        <span className="number">{step > index ? <Check size={16} /> : index + 1}</span>{label}
      </li>)}
    </ol>
    {step === 0 && <>
      <div className="fields">
        <label className="field">Fach
          <select data-step-start value={subject.id} onChange={event => {
            setSubject(subjects.find(s => s.id === event.target.value)!)
            setSelected([])
            setCountInput(undefined)
            setTargetInput(undefined)
          }}>
            {subjects.map(s => <option value={s.id} key={s.id}>{s.name}</option>)}
          </select>
        </label>
        <label className="field">Klasse
          <select><option value={poolGrade}>{poolGrade}. Klasse</option></select>
        </label>
      </div>
      <TopicPicker key={subject.id} subject={subject} tasks={pool} selected={selected} onChange={setSelected} />
      <div className="generator-actions">
        <span className="detail mr-auto" role="status">{selected.length ? selection : !!pool.length && 'Wähle mindestens ein Thema.'}</span>
        <button className="btn plain" onClick={onClose}>Abbrechen</button>
        <button className="btn primary" disabled={!limit} onClick={() => setStep(1)}>Weiter <ArrowRight /></button>
      </div>
    </>}
    {step === 1 && <form onSubmit={event => { event.preventDefault(); generate() }} onChange={() => setNotice(undefined)}>
      <details className="generator-selection">
        <summary>{course} · {selection}</summary>
        {selected.map(id => <p key={id} className="detail">{topicIndex.get(id)!.topic.title}</p>)}
      </details>
      <div className="grid grid-cols-2 gap-4">
        <label className="field">Anzahl der Aufgaben
          <input type="number" data-step-start value={countInput ?? count} required min={1} max={limit}
            onChange={event => setCountInput(event.target.value)} />
        </label>
        <label className="field">Gewünschte Punkte
          <input type="number" value={targetInput ?? suggested} required min={0} max={maxSections * 99}
            onChange={event => setTargetInput(event.target.value)} />
        </label>
      </div>
      <fieldset className="generator-deviation">
        <legend className="field">Erlaubte Abweichung</legend>
        <div className="grid grid-cols-4 gap-2">
          {deviations.map(value => <label key={value}>
            <input type="radio" name="deviation" value={value} checked={value === deviation}
              onChange={() => setDeviation(value)} />+{value}
          </label>)}
        </div>
      </fieldset>
      <div aria-live="polite">
        {!limit ? <p className="error">Es sind keine Aufgaben mehr verfügbar. Wähle andere Themen.</p>
          : !validCount ? <p className="error">Gib eine ganze Zahl ab 1 ein. Du kannst höchstens {taskCount(limit)} auswählen.</p>
          : !validTarget ? <p className="error">Gib eine ganze Punktzahl von 0 bis {maxSections * 99} ein.</p>
          : notice === 'tooLarge' ? <p className="error" role="alert">Diese Auswahl ist zu groß für eine Sicherung. Versuche es erneut oder wähle weniger Aufgaben.</p>
          : notice ? <div className="error" role="alert">
            Mit {taskCount(count)} sind {range} nicht erreichbar.
            <button type="button" className="link mt-2" onClick={() => { setTargetInput(String(notice.nearest)); setNotice(undefined) }}>
              {pointCount(notice.nearest)} als Ziel übernehmen
            </button>
          </div>
          : <p className="generator-range">{taskCount(count)} · {range}</p>}
      </div>
      <p className="detail mt-3">Jede Aufgabe kommt höchstens einmal vor. Der Generator berücksichtigt möglichst viele deiner Themen.</p>
      <div className="generator-actions">
        <button type="button" className="btn plain mr-auto" onClick={() => { setNotice(undefined); setStep(0) }}><ArrowLeft />Zurück</button>
        <button type="submit" className="btn primary" disabled={!validCount || !validTarget}><Shuffle />Probe generieren</button>
      </div>
    </form>}
    {step === 2 && proposal && <>
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h3 tabIndex={-1} data-step-start>{course}</h3>
        <strong className="grade" aria-live="polite">{taskCount(proposal.sections.length)} · {pointCount(totalPoints(proposal))}</strong>
      </div>
      <ol className="generator-proposal">
        {proposal.sections.map(({ task }, index) => task && <li key={task.id}>
          <span className="number">{index + 1}</span>
          <span className="grow">{task.title}
            <span className="detail block">{topicIndex.get(task.topicId)!.topic.title}</span>
          </span>
          <span className="points-caption">{task.points} P.</span>
        </li>)}
      </ol>
      <p className="detail">Im neuen Entwurf kannst du Aufgaben, Reihenfolge und Punkte ändern.</p>
      <div className="generator-actions">
        <button className="btn plain mr-auto" onClick={() => setStep(1)}><ArrowLeft />Zurück</button>
        <button className="btn" onClick={generate} disabled={choices.length < count}><Shuffle />Neu mischen</button>
        <button className="btn primary" onClick={() => onApply(proposal)}><Check />In den Entwurf übernehmen</button>
      </div>
    </>}
  </dialog>
}
