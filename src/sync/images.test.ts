import { expect, it } from 'vitest'
import sharp from 'sharp'
import { advance, baseline } from '../../server/publication'
import { pool } from '../tasks/catalog'
import { fields, hash, patchSchema } from './contract'

for (const format of ['jpeg', 'png'] as const) {
  it('bereinigt ' + format + ' vor der Freigabe und erhält Ursprungs- und Ergebnis-Hash', async () => {
    const photo = await sharp({ create: { width: 18, height: 12, channels: 3, background: 'blue' } })
      .withMetadata({ orientation: 6 }).toFormat(format).toBuffer()
    const original = 'data:image/' + format + ';base64,' +
      Buffer.concat([photo, Buffer.from('privater Anhang')]).toString('base64')
    const task = { ...pool[0], id: 'neues-bild', blocks: [
      { type: 'image' as const, id: 'foto', data: original, heightMm: 20, alt: 'Blau' }] }
    const patch = patchSchema.parse({ version: 1, format: 'probenmaker-vorschlag', proposalId: crypto.randomUUID(),
      create: true, baseRevision: 0, taskId: task.id, changes: Object.entries(fields(task)).map(([path, value]) =>
        ({ path, op: 'set', baseHash: hash(undefined), value })) })
    const entry = { version: 1, kind: 'approval', patch, paths: patch.changes.map(c => c.path) }
    const { delta, state } = await advance(baseline(), entry)
    const path = 'blocks/foto/data'
    const data = fields(delta.tasks[0])[path] as string
    const cleaned = Buffer.from(data.split(',')[1], 'base64')
    expect(cleaned.includes('privater Anhang')).toBe(false)
    const meta = await sharp(cleaned).metadata()
    expect(meta).toMatchObject({ format, width: 12, height: 18 })
    expect(meta.exif).toBeUndefined()
    expect(meta.icc).toBeUndefined()
    expect(delta.receipts.find(r => r.path === path)).toMatchObject({
      submittedHash: hash(original), resultHash: hash(data),
    })
    expect((await advance(baseline(), entry)).delta).toEqual(delta)
    const update = (value: unknown) => ({ version: 1, kind: 'update', tasks: [value], deleted: [] })
    expect((await advance(baseline(), update(task))).delta.tasks).toEqual(delta.tasks)
    const next = await advance(state, update({ ...delta.tasks[0], prompt: 'Neuer Text' }))
    expect(next.delta.tasks[0].blocks).toEqual(delta.tasks[0].blocks)
  })
}
