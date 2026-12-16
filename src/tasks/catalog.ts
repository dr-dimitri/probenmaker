import raw from './pool.json'
import { addTask, examTitle, subjectOf, type Probe } from '../probe'
import { bankSchema, topicIndex, writingSpace, type Task } from './schema'
import { rulingLabel, rulings } from '../rulings'
import { matchDetails } from '../search'

export const pool = bankSchema.parse(raw).tasks
const renamed = new Map([
  ['karten-plus', 'enten-am-see'], ['karten-minus', 'moehren-ernte'],
  ['karten-gleich', 'laternen'], ['geschichte', 'ballons'],
])

// Original records stay untouched. Only offer a new version of old bundled tasks.
export function updatedCopy(probe: Probe) {
  const changed: number[] = []
  const sections = probe.sections.map((section, index) => {
    const old = section.task
    if (!old || !('card' in old)) return section
    const id = renamed.get(old.id) ?? old.id
    const replacement = pool.find(task => task.id === id && task.topicId === old.topicId)
    if (!replacement) return section
    changed.push(index + 1)
    const task = structuredClone(replacement)
    const spaces = old.blocks.filter(block => block.type === 'space')
    task.blocks = task.blocks.map(block => block.type === 'space' ? spaces.shift() ?? block : block)
    return { ...section, task, title: task.title, points: section.points ?? old.points }
  })
  return changed.length ? { changed, probe: { ...probe, sections } } : undefined
}

const exampleTasks = [
  'zehn-fuellen', 'acht-legen', 'haus-sieben', 'nachbarn', 'zahlenreihe', 'punkte-farbe', 'zehn-zerlegen', 'fischteiche',
].map(id => pool.find(task => task.id === id)!)

export function fillExample(probe: Probe) {
  const title = probe.title === examTitle(subjectOf(probe)) ? '2. ' + probe.title : probe.title
  return exampleTasks.reduce((p, task) => addTask(p, task), { ...probe, title })
}

export function taskMatches(task: Task, query: string) {
  if (!query.trim()) return []
  const { topic } = topicIndex.get(task.topicId)!
  const details = task.blocks.flatMap(block => {
    const space = writingSpace(block)
    if (space) {
      const { style } = space
      const label = style === 'blank' ? 'Zeichenfläche' :
        (rulings[style].guides ? 'Schreiblinien' : 'Kästchen') + ' · ' + rulingLabel(style)
      return block.type === 'pictures' ? ['Bild', label] : [label]
    }
    switch (block.type) {
      case 'text': return [block.text]
      case 'image': return ['Bild', block.alt]
      case 'cells': return [block.style === 'boxes' ? 'Kästchen' : 'Rechnung',
        ...block.rows.map(row => row.map(cell => cell ?? '□').join(' '))]
      default: return ['Bild']
    }
  })
  return matchDetails(query, [task.title, topic.title], [task.prompt, ...details])
}

export function searchTasks(tasks: Task[], subjectId: string, query: string, topicIds: string[] = []) {
  return tasks.filter(task => {
    const entry = topicIndex.get(task.topicId)
    if (entry?.subject.id !== subjectId || (topicIds.length && !topicIds.includes(task.topicId))) return false
    return taskMatches(task, query) !== null
  })
}
