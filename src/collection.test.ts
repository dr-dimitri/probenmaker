import { expect, it } from 'vitest'
import { collection, readCollection } from './collection'
import { backup } from './files'
import { addSpace, newExam } from './probe'
import { fillExample } from './tasks/catalog'

it('überträgt auch gleichnamige Proben vollständig und ohne lokale Speicherinformationen', async () => {
  const first = fillExample(newExam())
  first.sections[0].points = 0
  first.sections[1].pageBreak = true
  const second = addSpace(newExam(), 'gridR')
  const { file } = collection([
    { id: '/privat/eins.probenmaker', updatedAt: 123, revision: 'nur lokal', probe: first },
    { id: 2, updatedAt: 456, probe: second },
  ])
  expect(JSON.parse(await file.text())).toEqual({
    format: 'probenmaker-sammlung', version: 1,
    probes: [JSON.parse(await backup(first).file.text()), JSON.parse(await backup(second).file.text())],
  })
  const expected = [{ name: first.title, probe: first }, { name: second.title, probe: second }]
  await expect(readCollection(file)).resolves.toEqual(expected)
  await expect(readCollection(file)).resolves.toEqual(expected)
})

it('verwendet die bestehende Formatprüfung für einzelne und gemischte Sicherungen', async () => {
  const probe = newExam()
  const legacy = { format: 'probenmaker', version: 1, grade: 1, probe }
  const valid = { name: probe.title, probe }
  await expect(readCollection(new Blob([JSON.stringify(legacy)]))).resolves.toEqual([valid])
  const invalid = { ...legacy, probe: { ...probe, title: 'Fehlerhaft', date: '2026-02-31' } }
  const probes = [invalid, legacy, null, { ...legacy, version: 5 }, legacy]
  const input = new Blob([JSON.stringify({ format: 'probenmaker-sammlung', version: 1, probes })])
  await expect(readCollection(input)).resolves.toEqual([
    { name: 'Fehlerhaft' }, valid, { name: 'Eintrag 3' }, { name: probe.title }, valid,
  ])
})

it('weist fremde Formate und zu große Einzeldateien oder Sammlungen ab', async () => {
  for (const format of ['probenmaker-poolsicherung', 'probenmaker-sammlung']) {
    const file = new Blob([JSON.stringify({ format, version: 2, probes: [] })])
    await expect(readCollection(file)).rejects.toThrow()
  }
  const single = backup(newExam()).file
  Object.defineProperty(single, 'size', { value: 32 * 1024 * 1024 + 1 })
  await expect(readCollection(single)).rejects.toThrow()
  const large = collection([]).file
  Object.defineProperty(large, 'size', { value: 128 * 1024 * 1024 + 1 })
  await expect(readCollection(large)).rejects.toThrow(RangeError)
})
