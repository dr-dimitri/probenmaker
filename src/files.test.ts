import { expect, it } from 'vitest'
import { subjects } from './curriculum/grade1'
import { backup, fitsBackup, readBackup } from './files'
import { newExam, newProbe, toggleTopic } from './probe'
import { fillExample } from './tasks/catalog'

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

it('überträgt die Abschnitte aller Fächer ohne lokale Speicherkennung', async () => {
  for (const subject of subjects) {
    let probe = newProbe(subject)
    for (const area of subject.areas) {
      for (const topic of area.topics) probe = toggleTopic(probe, area, topic)
    }
    const restored = await readBackup(backup(probe).file)
    expect(restored).toEqual(probe)
  }
})

it('lehnt ungültige Daten und doppelte oder fremde Themen ab', async () => {
  const area = subjects[0].areas[0]
  const probe = toggleTopic(newProbe(), area, area.topics[0])
  for (const invalid of [
    { ...probe, date: '2026-02-31' },
    { ...probe, subjectId: 'hsu' },
    { ...probe, sections: [...probe.sections, ...probe.sections] },
  ]) {
    await expect(readBackup(backup(invalid).file)).rejects.toThrow()
  }
  await expect(readBackup(new Blob(['{}']))).rejects.toThrow()
})
