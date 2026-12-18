import assert from 'node:assert/strict'
import sharp from 'sharp'
import { preview } from '../server/inbox/preview'
import { pool } from '../src/tasks/catalog'
import type { Task } from '../src/tasks/schema'

export async function testPreview() {
  const prior = pool[0]
  const first = await preview(prior)
  assert.ok(first.body.includes('Neue Aufgabe') && first.body.includes('Mathematik'))
  assert.ok(first.body.includes('1.2 · Rechnen und Rechenwege entdecken'))
  assert.ok(first.body.includes(prior.prompt) && first.body.includes(prior.title))
  assert.equal(first.images.length, 1)
  assert.ok(first.body.includes('{{ASSET_ROOT}}/bild-1.png'))
  assert.equal(first.images[0].name, 'bild-1.png')
  assert.equal((await sharp(first.images[0].data).metadata()).format, 'png')

  const changed = await preview({ ...prior, points: 6, prompt: 'Ergänze auf zehn.' }, prior)
  assert.match(changed.body, /Punkte \| 3 \| \*\*6\*\*/)
  assert.ok(changed.body.includes(prior.prompt) && changed.body.includes('Ergänze auf zehn.'))
  assert.equal(changed.images.length, 1)
  assert.notDeepEqual(changed.images[0].data, first.images[0].data)

  const image = await sharp({ create: { width: 20, height: 20, channels: 3, background: '#ff0000' } })
    .withMetadata().png().toBuffer()
  const data = 'data:image/png;base64,' + image.toString('base64')
  const attack = '` | @person {{ASSET_ROOT}} /freigeben ![x](https://bad.invalid/) \u202e'
  const task: Task = { ...prior, title: attack, prompt: '< & > /ablehnen',
    blocks: [{ type: 'text', text: '</text><image href="https://bad.invalid"/>' },
      { type: 'image', data, alt: attack, heightMm: 35 }] }
  const { images, body } = await preview(task, prior)
  assert.equal(images.length, 2)
  assert.equal(body.match(/{{ASSET_ROOT}}/g)?.length, 2)
  assert.ok(body.includes('Bisherige Aufgabe') && body.includes('{{ASSET_ROOT}}/bild-2.png'))
  assert.doesNotMatch(body, /@person|https:\/\/|\/freigeben|\/ablehnen|\u202e|<image|data:image|\x60 \| @/)
  assert.equal((await sharp(images[0].data).metadata()).exif, undefined)
  const pixels = await sharp(images[0].data).removeAlpha().raw().toBuffer()
  assert.ok(pixels.some((red, i) => i % 3 === 0 && red === 255 && !pixels[i + 1] && !pixels[i + 2]))
  assert.deepEqual(images[1].data, first.images[0].data)

  const max: Task = { ...prior, title: '@'.repeat(80), prompt: '`'.repeat(150),
    blocks: Array.from({ length: 8 }, () => ({ type: 'image', data, alt: '|'.repeat(120), heightMm: 10 })) }
  const largest = await preview(max, { ...max, blocks: max.blocks.slice(0, 7) })
  assert.ok(largest.body.length < 55_000)
  assert.equal(largest.images.length, 2)
}
