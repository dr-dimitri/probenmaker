import { subjects, type Subject } from './curriculum/grade1'
import { localId } from './localId'
import { topicIndex, type Space, type Task } from './tasks/schema'

// Older writing areas have a topic and a printed title. New ones stand on their own.
interface TopicSection {
  topicId: string
  title: string
  area: string
  task?: Task
  // Only fields actually edited in this copy, with their original value hashes.
  draftBases?: Record<string, string>
  space?: Space
  spaceId?: never
}

interface FreeSpace {
  spaceId: string
  space: Space
  topicId?: never
  title?: never
  area?: never
  task?: never
}

export type Section = (TopicSection | FreeSpace) & {
  points?: number
  pageBreak?: boolean
}

export interface Probe {
  subjectId: string
  title: string
  date: string
  sections: Section[]
  template?: 'duplex'
  subtitle?: string
}

export function newExam(subject = subjects.find(s => s.id === 'mathematik')!): Probe {
  return { ...newProbe(subject), template: 'duplex', title: examTitle(subject) }
}

export function examTitle(subject: Subject) {
  return 'Schriftlicher Leistungsnachweis im Fach ' + subject.name
}

export function sectionId(section: Section) {
  if (section.spaceId !== undefined) return 'space:' + section.spaceId
  return section.task?.id ?? section.topicId
}

export function commonArea(sections: Section[]) {
  const areas = new Set(sections.map(s => s.area).filter(Boolean))
  return areas.size === 1 ? [...areas][0] : ''
}

// Older probes without an explicit style used squares for maths and single lines elsewhere.
export function sectionSpace(section: Section, subjectId: string): Space {
  return section.space ?? { type: 'space', style: subjectId === 'mathematik' ? 'grid' : 'lines', rows: 4 }
}

export function pointsFor(section: Section) {
  return section.points ?? section.task?.points ?? 0
}

export function totalPoints(probe: Probe) {
  return probe.sections.reduce((sum, section) => sum + pointsFor(section), 0)
}

export function addTask(probe: Probe, task: Task, index = probe.sections.length): Probe {
  const entry = topicIndex.get(task.topicId)
  if (entry?.subject.id !== probe.subjectId || probe.sections.some(s => s.task?.id === task.id)) return probe
  const sections = [...probe.sections]
  sections.splice(index, 0, {
    topicId: task.topicId, area: entry.area.title, title: task.title, task: structuredClone(task), draftBases: {},
  })
  const subject = entry.subject
  const title = !probe.template && probe.title === defaultTitle(subject) ? examTitle(subject) : probe.title
  return { ...probe, title, template: 'duplex', sections }
}

export function defaultTitle(subject: Subject) {
  return 'Probe in ' + subject.name
}

export function newProbe(subject = subjects[0]): Probe {
  return { subjectId: subject.id, title: defaultTitle(subject), date: '', sections: [] }
}

export function subjectOf(probe: Probe) {
  const subject = subjects.find(s => s.id === probe.subjectId)
  if (!subject) throw new Error('Unbekanntes Fach')
  return subject
}

export function withTitle(probe: Probe): Probe {
  const fallback = probe.template ? examTitle : defaultTitle
  return { ...probe, title: probe.title.trim() || fallback(subjectOf(probe)) }
}

export function addSpace(probe: Probe, style: Space['style']): Probe {
  const space: Space = { type: 'space', style, rows: 4 }
  return { ...probe, sections: [...probe.sections, { spaceId: localId(), space }] }
}

export function moveSection(probe: Probe, index: number, offset: 1 | -1): Probe {
  const target = index + offset
  if (target < 0 || target >= probe.sections.length) return probe
  const sections = [...probe.sections]
  const [moved] = sections.splice(index, 1)
  sections.splice(target, 0, moved)
  return { ...probe, sections }
}
