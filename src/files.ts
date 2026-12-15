import { subjects } from './curriculum/grade1'
import type { Probe, Section } from './probe'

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
  const json = JSON.stringify({ format: 'probenmaker', version: 1, grade: 1, probe }, null, 2)
  return {
    file: new Blob([json], { type: 'application/json' }),
    filename: filename(probe.title, '.probenmaker.json'),
  }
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

// Only accept data fields. Storage keys and revision timestamps never travel with a file.
export async function readBackup(file: Blob): Promise<Probe> {
  const invalid = new Error('Ungültige Probendatei')
  if (file.size > 128 * 1024) throw invalid
  const data = JSON.parse(await file.text())
  if (data?.format !== 'probenmaker' || data.version !== 1 || data.grade !== 1) throw invalid
  const { subjectId, title, date, sections } = data.probe ?? {}
  const subject = subjects.find(s => s.id === subjectId)
  if (!subject || !isLabel(title) || !isDate(date) || !Array.isArray(sections)) throw invalid
  const available = new Set(subject.areas.flatMap(a => a.topics.map(t => t.id)))
  const checked = sections.map((entry): Section => {
    if (!available.delete(entry?.topicId) || !isLabel(entry.title) || !isLabel(entry.area)) throw invalid
    return { topicId: entry.topicId, title: entry.title, area: entry.area }
  })
  return { subjectId, title, date, sections: checked }
}
