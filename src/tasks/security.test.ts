import { expect, it } from 'vitest'
import { pool } from './catalog'
import { readPack } from './transfer'
import { readBackup } from '../files'
import { readPoolFile } from '../sync/backup'
import { releaseSchema } from '../sync/contract'

it('weist fremde Bildquellen, aktive Formate und unbekannte Felder vor der Anzeige ab', async () => {
  const image = { type: 'image', id: 'bild', alt: 'Bild', heightMm: 25 }
  const file = (value: unknown) => new Blob([JSON.stringify(value)])
  for (const change of [
    { html: '<b>Text</b>' },
    { blocks: [{ type: 'html', id: 'text', text: 'Beispiel' }] },
    ...['https://example.invalid/bild.png', 'data:image/svg+xml;base64,PHN2Zy8+',
      'data:text/html;base64,QQ==', 'data:image/png;base64,Zm9v'].map(data => ({ blocks: [{ ...image, data }] })),
  ]) {
    const task = { ...pool[0], ...change }
    await expect(readPack(file({ format: 'probenmaker-aufgaben', grade: 1, version: 1, tasks: [task] }))).rejects.toThrow()
    await expect(readBackup(file({ format: 'probenmaker', grade: 1, version: 2,
      probe: { title: 'Probe', subjectId: 'mathematik', date: '', template: 'duplex',
        sections: [{ topicId: task.topicId, title: 'Titel', area: 'Bereich', task }] } }))).rejects.toThrow()
    await expect(readPoolFile(file({ format: 'probenmaker-poolsicherung', version: 1, revision: 1,
      entries: [{ id: task.id, local: task, bases: {}, edits: {}, variants: [], conflicts: [] }],
      proposals: [] }))).rejects.toThrow()
    expect(releaseSchema.safeParse({ version: 1, revision: 1, previous: null, tasks: [task],
      deleted: [], receipts: [] }).success).toBe(false)
  }
})
