import raw from './pool.json' with { type: 'json' }
import type { Subject } from '../curriculum/grade1'
import { addTask, defaultTitle, examTitle, subjectOf, type Probe } from '../probe'
import { bankSchema, topicIndex, writingSpace, type Task, type Tile } from './schema'
import { rulingLabel, rulings } from '../rulings'
import { matchDetails } from '../search'

export const { tasks: pool, grade: poolGrade } = bankSchema.parse(raw)

export interface TaskPool {
  state?: import('../sync/state').PoolState
  tasks: Task[]
  local: Map<string, 'customized' | 'personal'>
}

// Keep the full saved task with its prompt, even if a later release changes
// the illustration or drops the ID. Reading the catalog never writes to storage.
export function mergePool(saved: Task[], bundled = pool): TaskPool {
  const byId = new Map(bundled.map(task => [task.id, task]))
  const extra: Task[] = []
  const local: TaskPool['local'] = new Map()
  for (const task of saved) {
    if (byId.has(task.id)) {
      local.set(task.id, 'customized')
      byId.set(task.id, task)
    } else {
      local.set(task.id, 'personal')
      extra.push(task)
    }
  }
  return { tasks: [...extra, ...byId.values()], local }
}

const renamed = new Map([
  ['karten-plus', 'enten-am-see'], ['karten-minus', 'moehren-ernte'],
  ['karten-gleich', 'laternen'], ['geschichte', 'ballons'],
])

// Original records stay untouched. Only offer a new version of old bundled tasks.
export function updatedCopy(probe: Probe, tasks = pool) {
  const changed: number[] = []
  const sections = probe.sections.map((section, index) => {
    const old = section.task
    if (!old || !('card' in old)) return section
    const id = renamed.get(old.id) ?? old.id
    const replacement = tasks.find(task => task.id === id && task.topicId === old.topicId)
    if (!replacement) return section
    changed.push(index + 1)
    const task = structuredClone(replacement)
    const spaces = old.blocks.filter(block => block.type === 'space')
    task.blocks = task.blocks.map(block => block.type === 'space' ? spaces.shift() ?? block : block)
    return { ...section, task, title: task.title, points: section.points ?? old.points }
  })
  return changed.length ? { changed, probe: { ...probe, sections } } : undefined
}

const examples = new Map<string, { ids: string[]; subtitle?: string }>([
  ['mathematik', {
    ids: ['zehn-fuellen', 'acht-legen', 'haus-sieben', 'nachbarn', 'zahlenreihe', 'punkte-farbe', 'zehn-zerlegen', 'fischteiche'],
  }],
  ['deutsch', {
    ids: ['de-paare', 'de-silben-lesen', 'de-selbstlaute', 'de-zettel', 'de-artikel-wetter', 'de-satzbau'],
    subtitle: 'Buchstaben, Wörter und Sätze',
  }],
  ['hsu', {
    ids: ['hsu-nachbartage', 'hsu-jahr', 'hsu-jahreszeiten', 'hsu-monatssuche', 'hsu-wetterwoche', 'hsu-wind'],
    subtitle: 'Woche, Jahr und Wetter',
  }],
])

export function exampleSize(subjectId: string, tasks = pool) {
  const ids = examples.get(subjectId)?.ids ?? []
  return ids.filter(id => tasks.some(task => task.id === id && topicIndex.get(task.topicId)?.subject.id === subjectId)).length
}

function exampleTitle(subject: Subject) {
  return (subject.id === 'mathematik' ? '2. ' : '') + examTitle(subject)
}

export function draftForSubject(probe: Probe, next: Subject): Probe {
  const previous = subjectOf(probe)
  const defaults = [defaultTitle(previous), examTitle(previous), exampleTitle(previous)]
  const automatic = defaults.includes(probe.title.trim().replace(/^(Kopie von )+/, ''))
  const title = probe.template ? examTitle(next) : defaultTitle(next)
  return {
    ...probe, subjectId: next.id, sections: [],
    title: automatic ? title : probe.title,
    subtitle: probe.subtitle?.trim() === examples.get(previous.id)?.subtitle ? undefined : probe.subtitle,
  }
}

export function fillExample(probe: Probe, tasks = pool) {
  const example = examples.get(probe.subjectId)
  if (!example || probe.sections.length) return probe
  const draft = { ...probe }
  const subject = subjectOf(probe)
  if (probe.title === examTitle(subject)) draft.title = exampleTitle(subject)
  if (example.subtitle && !probe.subtitle?.trim()) draft.subtitle = example.subtitle
  const filled = example.ids.reduce((p, id) => {
    const task = tasks.find(candidate => candidate.id === id)
    return task ? addTask(p, task) : p
  }, draft)
  return filled.sections.length ? filled : probe
}

const tileText = (item: Tile | null) => item === null ? '□' : typeof item === 'string' ? item : 'Bild'

export function taskMatches(task: Task, query: string) {
  if (!query.trim()) return []
  const { topic } = topicIndex.get(task.topicId)!
  const details = task.blocks.flatMap(block => {
    if (block.type === 'match') return ['Verbinden', ...block.left.map(tileText), ...block.right.map(tileText)]
    if (block.type === 'choices') return ['Ankreuzen', ...block.rows.map(row =>
      [tileText(row.cue), ...row.options].join(' · '))]
    if (block.type === 'wordGrid') return ['Suchgitter', ...block.words]
    const space = writingSpace(block)
    const table = block.type === 'table' ? ['Tabelle', ...(block.headers ?? []),
      ...block.rows.map(row => row.map(tileText).join(' · '))] : []
    if (space) {
      const { style } = space
      const label = style === 'blank' ? 'Zeichenfläche' :
        (rulings[style].guides ? 'Schreiblinien' : 'Kästchen') + ' · ' + rulingLabel(style)
      return block.type === 'pictures' ? ['Bild', label] : [...table, label]
    }
    switch (block.type) {
      case 'table': return table
      case 'text': return [block.text]
      case 'image': return ['Bild', block.alt]
      case 'cells': return [block.style === 'boxes' ? 'Kästchen' : 'Rechnung',
        ...block.rows.map(row => row.map(cell => cell ?? '□').join(' '))]
      case 'walls': return ['Bild', 'Zahlenmauern',
        ...block.items.map(wall => wall.map(brick => brick ?? '□').join(' '))]
      case 'money': {
        const euro = block.unit === 'euro'
        const unit = euro ? 'Euro' : 'Cent'
        const pieces = block.rows.flatMap(row => row.pieces)
        const kinds = ['Geld', unit]
        if (!euro || pieces.some(value => value <= 2)) kinds.push('Münzen')
        if (euro && pieces.some(value => value >= 5)) kinds.push('Geldscheine')
        return ['Bild', kinds.join(' · '), ...block.rows.map(row =>
          row.pieces.join(' + ') + ' ' + unit + (row.target === undefined ? '' : ' · ' + row.target + ' ' + unit))]
      }
      case 'prices': return ['Bild', 'Geld · Preisrätsel', ...block.receipts.map(row => row[2] + ' Euro')]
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
