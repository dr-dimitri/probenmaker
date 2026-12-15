import { subjects, type Area, type Subject, type Topic } from './curriculum/grade1'

export interface Section {
  topicId: string
  title: string
  area: string
}

export interface Probe {
  subjectId: string
  title: string
  date: string
  sections: Section[]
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
  return { ...probe, title: probe.title.trim() || defaultTitle(subjectOf(probe)) }
}

// Keep the chosen text with the probe, even if a future curriculum update renames it.
export function toggleTopic(probe: Probe, area: Area, topic: Topic): Probe {
  const remaining = probe.sections.filter(section => section.topicId !== topic.id)
  if (remaining.length === probe.sections.length) {
    remaining.push({ topicId: topic.id, title: topic.title, area: area.title })
  }
  return { ...probe, sections: remaining }
}

export function moveSection(probe: Probe, index: number, offset: 1 | -1): Probe {
  const target = index + offset
  if (target < 0 || target >= probe.sections.length) return probe
  const sections = [...probe.sections]
  const [moved] = sections.splice(index, 1)
  sections.splice(target, 0, moved)
  return { ...probe, sections }
}
