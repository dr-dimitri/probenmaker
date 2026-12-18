import { z } from 'zod'
import { hash, patchSchema, sha } from '../../src/sync/contract'
import { checkRepo, mailbox, type Api, type Package } from './collector'

const bot = 'github-actions[bot]'
const commit = z.string().regex(/^[0-9a-f]{40}$/)
const positive = z.int().positive()
const record = z.strictObject({ before: sha, body: z.string().max(55000), digest: sha })
const bundle = z.strictObject({ patch: patchSchema, before: sha, body: record.shape.body,
  images: z.array(z.base64().max(2400000)).min(1).max(2) })
function title(patch: Package['patch']) {
  const change = patch.changes.find(row => row.path === 'title')
  const name = change?.op === 'set' && typeof change.value === 'string' ? change.value : patch.taskId
  const label = name.replace(/[^\p{L}\p{N} -]/gu, ' ').replace(/ +/g, ' ').trim().slice(0, 60)
  return (patch.create ? 'Neue Aufgabe' : 'Änderung') + (label ? ' · ' + label : '') + ' · ' + patch.proposalId
}
const ref = (id: string) => 'heads/vorschlag/' + z.uuidv4().parse(id)
const normalize = (text: string) => text.replaceAll('\r\n', '\n').trim()

function issueBody(sha: string, text: string) {
  const root = 'https://github.com/' + mailbox + '/blob/' + commit.parse(sha)
  return [text.replace(/\{\{ASSET_ROOT\}\}\/(bild-[12]\.png)/g, root + '/$1?raw=true'),
    '[Originaldatei ansehen](' + root + '/vorschlag.json)',
    '### Entscheidung',
    'Bitte prüfe auch die Bilder auf persönliche Daten. Schreibe einen neuen Kommentar mit genau einem Befehl.',
    '- `/freigeben` übernimmt den gesamten Vorschlag in die nächste Veröffentlichung.\n- `/ablehnen` verwirft den Vorschlag.',
    'Das Schließen des Issues allein trifft keine Entscheidung.'].join('\n\n')
}

// A single orphan commit binds the rendered issue, original JSON and PNGs.
// The writer creates only new proposal refs, never updates main or existing refs.
async function snapshot(item: Package, github: Api['github']) {
  const { patch, before, images, body } = bundle.parse(item)
  const branch = ref(patch.proposalId)
  const current = await github('/git/ref/' + branch, 'GET', undefined, true)
  if (current) {
    const saved = await loadSnapshot(patch.proposalId, github)
    if (hash(saved.patch) !== hash(patch)) throw new Error('Belegte ID')
    return saved
  }
  const metadata = { before, body, digest: hash(patch) }
  const files = [Buffer.from(JSON.stringify(patch)), Buffer.from(JSON.stringify(metadata)),
    ...images.map(value => Buffer.from(value, 'base64'))]
  const tree = []
  for (const [i, file] of files.entries()) {
    const blob = await github('/git/blobs', 'POST', { encoding: 'base64', content: file.toString('base64') })
    tree.push({ path: ['vorschlag.json', 'vorschau.json', 'bild-1.png', 'bild-2.png'][i],
      type: 'blob', mode: '100644', sha: commit.parse(blob.sha) })
  }
  const root = await github('/git/trees', 'POST', { tree })
  const created = await github('/git/commits', 'POST', {
    message: 'Privater Aufgabenvorschlag', tree: commit.parse(root.sha), parents: [],
  })
  const sha = commit.parse(created.sha)
  await github('/git/refs', 'POST', { ref: 'refs/' + branch, sha })
  return { sha, patch, before, body: issueBody(sha, body) }
}

async function loadSnapshot(id: string, github: Api['github']) {
  const sha = commit.parse((await github('/git/ref/' + ref(id))).object.sha)
  const info = await github('/git/commits/' + sha)
  const tree = await github('/git/trees/' + commit.parse(info.tree.sha))
  const read = async (path: string) => {
    const entry = tree.tree.find((row: {path:string}) => row.path === path)
    if (entry?.mode !== '100644' || entry.size > 4194304) throw new Error('Ungültige Datei')
    const blob = await github('/git/blobs/' + commit.parse(entry.sha))
    return JSON.parse(Buffer.from(blob.content, 'base64').toString('utf8'))
  }
  const patch = patchSchema.parse(await read('vorschlag.json'))
  const metadata = record.parse(await read('vorschau.json'))
  if (patch.proposalId !== id || hash(patch) !== metadata.digest) throw new Error('Falscher Vorschlag')
  return { sha, patch, before: metadata.before, body: issueBody(sha, metadata.body) }
}

function matches(issue: any, patch: Package['patch'], body: string) {
  return issue.user?.login === bot && !issue.pull_request && issue.title === title(patch) &&
    typeof issue.body === 'string' && normalize(issue.body) === normalize(body)
}

export async function deliver(items: Package[], { github, service }: Api) {
  await checkRepo(github)
  for (const item of items) {
    const { patch, body } = await snapshot(item, github)
    const id = patch.proposalId
    let issue
    for (let page = 1; ; page++) {
      const rows = await github('/issues?state=all&per_page=100&page=' + page)
      issue = rows.find((row: any) => row.title === title(patch) && row.user?.login === bot && !row.pull_request)
      if (issue || rows.length < 100) break
    }
    if (!issue) {
      await service('reserve/' + id)
      issue = await github('/issues', 'POST', { title: title(patch), body })
    }
    if (!matches(issue, patch, body) || issue.state !== 'open') throw new Error('Fremdes Issue')
    await service('result', 'POST', JSON.stringify({ id, pr: positive.parse(issue.number), state: 'review' }))
  }
}

const owner = z.object({ id: z.literal(87113560), login: z.literal('dr-dimitri') })
const eventSchema = z.object({
  action: z.literal('created'), sender: owner,
  repository: z.object({ private: z.literal(true), full_name: z.literal(mailbox) }),
  issue: z.object({ number: positive, title: z.string(), body: z.string(), user: z.object({ login: z.literal(bot) }),
    pull_request: z.undefined().optional(), state: z.literal('open') }),
  comment: z.object({ id: positive, user: owner, body: z.string().trim().pipe(z.enum(['/freigeben', '/ablehnen'])) }),
})

export async function authorize(event: unknown, github: Api['github']) {
  const { issue, comment } = eventSchema.parse(event)
  await checkRepo(github)
  const id = z.uuidv4().parse(issue.title.slice(-36))
  const saved = await loadSnapshot(id, github)
  const current = await github('/issues/' + issue.number)
  const live = await github('/issues/comments/' + comment.id)
  if (!matches(issue, saved.patch, saved.body) || !matches(current, saved.patch, saved.body) ||
      current.state !== 'open' || current.number !== issue.number ||
      live.issue_url !== 'https://api.github.com/repos/' + mailbox + '/issues/' + issue.number ||
      live.id !== comment.id || !owner.safeParse(live.user).success || live.body.trim() !== comment.body ||
      live.created_at !== live.updated_at) throw new Error('Entscheidung nicht mehr gültig')
  return { ...saved, issue: issue.number, comment: comment.id, action: comment.body === '/freigeben' ?
    'approve' as const : 'reject' as const }
}
