import { subjects } from './curriculum/grade1'
import { sectionId, type Probe } from './probe'
import { z } from 'zod'
import { spaceSchema, taskSchema } from './tasks/schema'
import { checkTask } from './tasks/transfer'
import { sha, taskPath } from './sync/contract'

export const maxSections = 250
const maxBytes = 32 * 1024 * 1024

export function download({ file, filename }: { file: Blob; filename: string }) {
  const link = document.createElement('a')
  link.download = filename
  link.href = URL.createObjectURL(file)
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(link.href), 30_000)
}

export function filename(title: string, suffix: string) {
  return (title.replace(/[^\p{L}\p{N}._ -]+/gu, '-').replace(/^\.+/, '') || 'Probe') + suffix
}

export function backup(probe: Probe) {
  const version = probe.sections.some(s => s.task && s.draftBases) ? 4 : probe.sections.some(s => s.spaceId) ? 3 : 2
  const json = JSON.stringify({ format: 'probenmaker', version, grade: 1, probe }, null, 2)
  return {
    file: new Blob([json], { type: 'application/json' }),
    filename: filename(probe.title, '.probenmaker.json'),
  }
}

// Keep even a media-heavy draft portable. Leave room for later changes to the title and points.
export function fitsBackup(probe: Probe) {
  if (probe.sections.length > maxSections) return false
  let encodedSize = 0
  for (const section of probe.sections) {
    for (const block of section.task?.blocks ?? []) {
      if (block.type === 'image') encodedSize += block.data.length
    }
  }
  return encodedSize < maxBytes / 2 || backup(probe).file.size <= maxBytes - 65536
}

function isLabel(text: unknown): text is string {
  return typeof text === 'string' && text.trim() !== '' && text.length <= 100 && !/\p{Cc}/u.test(text)
}

function isDate(date: unknown): date is string {
  if (date === '') return true
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false
  const value = new Date(date)
  return Number.isFinite(value.getTime()) && value.toISOString().slice(0, 10) === date
}

const sectionOptions = {
  points: z.int().min(0).max(99).optional(),
  pageBreak: z.boolean().optional(),
}

const topicSection = z.strictObject({
  ...sectionOptions,
  topicId: z.string(),
  title: z.string().refine(isLabel),
  area: z.string().refine(isLabel),
  // Only legacy probe snapshots may contain an old card identifier.
  task: taskSchema.extend({ card: z.string().max(8).optional() }).optional(),
  draftBases: z.record(taskPath, sha).refine(bases => Object.keys(bases).length <= 80).optional(),
  space: spaceSchema.optional(),
})

const freeSpace = z.strictObject({ ...sectionOptions, spaceId: z.uuid(), space: spaceSchema })

const probeSchema = z.strictObject({
  subjectId: z.string(),
  title: z.string().refine(isLabel),
  date: z.string().refine(isDate),
  template: z.literal('duplex').optional(),
  subtitle: z.string().max(80).regex(/^[^\p{Cc}]*$/u).optional(),
  sections: z.array(z.union([topicSection, freeSpace])).max(maxSections),
})

// Only accept data fields. Storage keys and revision timestamps never travel with a file.
export async function readBackup(file: Blob): Promise<Probe> {
  const invalid = new Error('Ungültige Probendatei')
  if (file.size > maxBytes) throw invalid
  const data = JSON.parse(await file.text())
  if (data?.format !== 'probenmaker' || ![1, 2, 3, 4].includes(data.version) || data.grade !== 1) throw invalid
  const probe = probeSchema.parse(data.probe)
  const subject = subjects.find(s => s.id === probe.subjectId)
  if (!subject) throw invalid
  const available = new Set(subject.areas.flatMap(a => a.topics.map(t => t.id)))
  const seen = new Set<string>()
  for (const section of probe.sections) {
    if (seen.has(sectionId(section))) throw invalid
    if ('spaceId' in section) {
      if (data.version < 3) throw invalid
    } else {
      if (!available.has(section.topicId)) throw invalid
      if (section.draftBases && (!section.task || data.version < 4)) throw invalid
      if (section.task && (section.task.topicId !== section.topicId || section.space || !probe.template)) throw invalid
      if (section.task) await checkTask(section.task)
    }
    seen.add(sectionId(section))
  }
  return probe
}
