import raw from './pool.json'
import { addTask, examTitle, subjectOf, type Probe } from '../probe'
import { bankSchema, topicIndex, type Task } from './schema'

export const pool = bankSchema.parse(raw).tasks
const exampleTasks = [
  'zehn-fuellen', 'acht-legen', 'haus-sieben', 'nachbarn', 'zahlenreihe', 'punkte-farbe', 'zehn-zerlegen', 'fischteiche',
].map(id => pool.find(task => task.id === id)!)

export function fillExample(probe: Probe) {
  const title = probe.title === examTitle(subjectOf(probe)) ? '2. ' + probe.title : probe.title
  return exampleTasks.reduce((p, task) => addTask(p, task), { ...probe, title })
}

function normalize(value: string) {
  return value.toLowerCase().replaceAll('ß', 'ss').replaceAll('ä', 'ae')
    .replaceAll('ö', 'oe').replaceAll('ü', 'ue')
}

export function searchTasks(tasks: Task[], subjectId: string, query: string, topicId = '') {
  const words = normalize(query.trim()).split(/\s+/)
  return tasks.filter(task => {
    const { subject, topic, area } = topicIndex.get(task.topicId)!
    if (subject.id !== subjectId || (topicId && topic.id !== topicId)) return false
    const text = task.blocks.map(block => {
      if (block.type === 'text') return block.text
      if (block.type === 'image') return block.alt
      if (block.type === 'space') return { primary: 'Schreiblinien', grid: 'Kästchen', lines: 'Linien', blank: 'Freifläche' }[block.style]
      if (block.type === 'cells') return block.style === 'boxes' ? 'Kästchen' : 'Rechnung'
      return 'Bild'
    })
    const key = normalize([task.title, task.prompt, topic.title, topic.keywords, area.title, ...text].join(' '))
    return words.every(word => key.includes(word))
  })
}
