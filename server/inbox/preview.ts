import sharp from 'sharp'
import { drawTask } from '../../src/print/blocks'
import { contentWidth } from '../../src/print/duplex'
import { hash } from '../../src/sync/contract'
import { topicIndex, type Task } from '../../src/tasks/schema'
import { checkSize } from '../../src/tasks/transfer'
import { cleanImages } from '../validation'

const invisible = /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\uFFFE\uFFFF]/gu

// Keep submissions inside one literal span. Escape even inside the span so
// mentions, commands, table separators and our URL placeholder cannot be forged.
function literal(text: string) {
  const escape = (char: string) => '\\u{' + char.codePointAt(0)!.toString(16) + '}'
  return '`' + text.replace(/[\\`@|{}<>/]/g, escape).replace(invisible, escape) + '`'
}

function details(task: Task) {
  const { topic, subject } = topicIndex.get(task.topicId)!
  return {
    Titel: literal(task.title),
    Fach: subject.name,
    Lehrplanthema: task.topicId.split('/')[1] + ' · ' + topic.title,
    Auftrag: literal(task.prompt),
    Punkte: String(task.points),
    Breite: task.half ? 'Halbe Breite möglich' : 'Ganze Breite',
  }
}

// Reuse the app's drawing for every block type. Only generated shapes, freshly
// re-encoded raster images and escaped text go into the transient SVG.
async function raster(task: Task) {
  checkSize(task)
  const width = contentWidth(false)
  const { drawing, height } = drawTask(await cleanImages(task), width, (text, size) => text.length * size * .58)
  const w = Math.ceil(width + 24), h = Math.ceil(height + 24)
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w * 2}" height="${h * 2}" viewBox="-12 -12 ${w} ${h}">`,
    '<rect x="-12" y="-12" width="100%" height="100%" fill="white"/>',
    ...drawing.art.map(a => a.kind === 'image'
      ? `<image x="${a.x}" y="${a.y}" width="${a.w}" height="${a.h}" xlink:href="${a.data}"/>`
      : `<path transform="translate(${a.x},${a.y}) scale(${a.scale})" d="${a.d}" fill="${a.fill ?? 'none'}" stroke="${a.stroke ?? 'none'}" stroke-width="${a.weight / a.scale}"/>`),
    ...drawing.lines.map(l => `<line x1="${l.x1}" y1="${l.y1}" x2="${l.x2}" y2="${l.y2}" stroke="${l.color}" stroke-width="${l.thickness}"/>`),
    ...drawing.labels.map(label => {
      const value = label.text.replace(invisible, '�').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
      return `<text x="${label.x}" y="${label.y}" font-family="sans-serif" font-size="${label.size}" font-weight="${label.bold ? 700 : 400}" fill="${label.color}" xml:space="preserve">${value}</text>`
    }),
    '</svg>',
  ].join('')
  const image = sharp(Buffer.from(svg))
  const png = await image.png().toBuffer()
  if (png.length <= 1_000_000) return png
  return image.resize({ width: 760 }).png({ palette: true }).toBuffer()
}

export async function preview(task: Task, previous?: Task) {
  const current = details(task)
  const prior = previous && details(previous)
  const rows = [
    prior ? '## Änderung einer Aufgabe' : '## Neue Aufgabe',
    '',
    '**Aufgabenkennung** ' + literal(task.id),
    '',
    prior ? '| Merkmal | Bisher | Vorschlag |' : '| Merkmal | Vorschlag |',
    prior ? '| --- | --- | --- |' : '| --- | --- |',
  ]
  for (const key of Object.keys(current) as (keyof typeof current)[]) {
    const value = current[key]
    rows.push(prior ? `| ${key} | ${prior[key]} | ${prior[key] === value ? value : '**' + value + '**'} |` : `| ${key} | ${value} |`)
  }
  const images: { name: string, data: Uint8Array }[] = []
  async function addImage(source: Task, label: string) {
    const name = `bild-${images.length + 1}.png`
    images.push({ name, data: await raster(source) })
    rows.push('', '### ' + label, '', `![${label}]({{ASSET_ROOT}}/${name})`)
    for (const block of source.blocks) {
      if (block.type === 'image') rows.push('', '**Bildbeschreibung** ' + literal(block.alt))
    }
  }
  await addImage(task, 'Vorschau')
  if (previous && hash(previous.blocks) !== hash(task.blocks)) await addImage(previous, 'Bisherige Aufgabe')
  const body = rows.join('\n')
  // Keep complete Markdown rows and reserve room for instructions and links.
  if (body.length > 55_000) return {
    body: body.slice(0, body.lastIndexOf('\n', 54_900)) + '\n\n**Vorschau gekürzt. Bitte die Originaldatei prüfen.**',
    images,
  }
  return { body, images }
}
