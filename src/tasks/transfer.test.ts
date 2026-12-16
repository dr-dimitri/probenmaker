import { expect, it } from 'vitest'
import { backup, readBackup } from '../files'
import { addTask, newExam } from '../probe'
import { pool } from './catalog'
import { pack, readPack } from './transfer'
import type { Task } from './schema'

it('liest den gesamten Aufgabenpool als eigenständige Aufgabendatei', async () => {
  await expect(readPack(pack(pool))).resolves.toEqual(pool)
})

it('weist zu breite oder hohe Aufgaben schon vor der Anzeige ab', async () => {
  const high: Task = { ...pool[0], blocks: Array(4).fill({ type: 'space', rows: 10, style: 'primary' }) }
  const wide: Task = { ...pool[0], half: true,
    blocks: [{ type: 'cells', rows: [Array(12).fill(null)], style: 'boxes' }] }
  for (const task of [high, wide]) {
    await expect(readPack(pack([task]))).rejects.toThrow(RangeError)
    await expect(readBackup(backup(addTask(newExam(), task)).file)).rejects.toThrow(RangeError)
  }
})
