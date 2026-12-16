import { expect, it } from 'vitest'
import { subjects } from './curriculum/grade1'
import { backup, fitsBackup, readBackup } from './files'
import { addSpace, addTask, commonArea, moveSection, newExam, newProbe, sectionId } from './probe'
import { draftForSubject, fillExample, pool, updatedCopy } from './tasks/catalog'

it('behält beim Fachwechsel eigene Angaben und aktualisiert automatisch vergebene Titel', () => {
  const german = subjects.find(s => s.id === 'deutsch')!
  const original = { ...newExam(), title: 'Probe 3', subtitle: 'Klasse 1b', date: '2026-12-17' }
  const changed = draftForSubject(original, german)
  expect(fillExample(changed)).toMatchObject({ title: original.title, subtitle: original.subtitle, date: original.date })
  expect(addTask(newProbe(german), pool.find(t => t.id === 'anlaute')!).title).toBe(newExam(german).title)
  expect(addTask({ ...newProbe(german), title: 'Test' }, pool.find(t => t.id === 'anlaute')!).title).toBe('Test')
})

it('liest bisherige Sicherungen und sichert auch mehrere Aufgaben desselben Themas', async () => {
  const old = newProbe()
  await expect(readBackup(new Blob([JSON.stringify({
    format: 'probenmaker', version: 1, grade: 1, probe: old,
  })]))).resolves.toEqual(old)
  const probe = fillExample(newExam())
  expect(fitsBackup(probe)).toBe(true)
  expect(fitsBackup({ ...probe, sections: Array(251).fill(probe.sections[0]) })).toBe(false)
  probe.sections[0].points = 10
  probe.sections[4].pageBreak = true
  await expect(readBackup(backup(probe).file)).resolves.toEqual(probe)
})

it('aktualisiert alte Poolaufgaben nur in einer Kopie und übernimmt die Bewertung', async () => {
  const example = fillExample(newExam())
  expect(updatedCopy(example)).toBeUndefined()
  const [first, second] = example.sections
  if (!first.task || !second.task) throw new Error('Fehlende Beispielaufgaben')
  const old = { ...first.task, card: '4e', prompt: 'Alte Aufgabenfassung' }
  example.sections[0] = { ...first, task: old, points: 0 }
  const renamed = {
    ...old, id: 'karten-minus', topicId: 'mathematik/1.3', points: 7, card: '3b',
    blocks: [{ type: 'space' as const, style: 'grid' as const, rows: 4 }],
  }
  example.sections[1] = { ...second, task: renamed, topicId: renamed.topicId, pageBreak: true }
  const restored = await readBackup(backup(example).file)
  const updated = updatedCopy(restored)!
  expect(updated.changed).toEqual([1, 2])
  expect(updated.probe.sections[0].points).toBe(0)
  expect(updated.probe.sections[0].task?.prompt).not.toBe(old.prompt)
  expect(updated.probe.sections[1]).toMatchObject({ task: { id: 'moehren-ernte' }, points: 7, pageBreak: true })
  expect(updated.probe.sections[1].task?.blocks[1]).toEqual(renamed.blocks[0])
  expect(restored).toEqual(example)
  expect(updatedCopy(updated.probe)).toBeUndefined()
  await expect(readBackup(backup(updated.probe).file)).resolves.toEqual(updated.probe)
})

it('liest bisherige Themenabschnitte aller Fächer und erhält ihre Überschriften', async () => {
  for (const subject of subjects) {
    const probe = newProbe(subject)
    probe.sections = subject.areas.flatMap(area => area.topics.map(topic => ({
      topicId: topic.id, title: topic.title, area: area.title,
    })))
    const restored = await readBackup(backup(probe).file)
    expect(restored).toEqual(probe)
  }
})

it('lehnt ungültige Daten und doppelte oder fremde Themen ab', async () => {
  const area = subjects[0].areas[0]
  const probe = newProbe()
  probe.sections.push({ topicId: area.topics[0].id, title: area.topics[0].title, area: area.title })
  for (const invalid of [
    { ...probe, date: '2026-02-31' },
    { ...probe, subjectId: 'hsu' },
    { ...probe, sections: [...probe.sections, ...probe.sections] },
  ]) {
    await expect(readBackup(backup(invalid).file)).rejects.toThrow()
  }
  await expect(readBackup(new Blob(['{}']))).rejects.toThrow()
})

it('sichert identische Schreibflächen unabhängig von Themen, Punkten und Reihenfolge', async () => {
  const probe = addSpace(addSpace(newExam(), 'gridR'), 'gridR')
  const [first, second] = probe.sections
  expect(sectionId(first)).not.toBe(sectionId(second))
  expect(first).not.toHaveProperty('topicId')
  expect(first).not.toHaveProperty('title')
  first.points = 3
  const moved = moveSection(probe, 0, 1)
  expect(moved.sections).toEqual([second, first])
  const saved = backup(moved).file
  expect(JSON.parse(await saved.text()).version).toBe(3)
  expect(await readBackup(saved)).toEqual(moved)
  const mixed = addSpace(fillExample(newExam()), 'blank')
  expect(commonArea(mixed.sections)).toBe('Zahlen und Operationen')
  expect(await readBackup(backup(mixed).file)).toEqual(mixed)
  for (const invalid of [[first, first], [{ ...first, topicId: 'mathematik/1.1' }], [{ ...first, space: undefined }]]) {
    const file = new Blob([JSON.stringify({ format: 'probenmaker', version: 3, grade: 1, probe: { ...probe, sections: invalid } })])
    await expect(readBackup(file)).rejects.toThrow()
  }
})
