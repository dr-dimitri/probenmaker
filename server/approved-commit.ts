import { text } from 'node:stream/consumers'
import { approvedCommit } from './approval'

const commit = approvedCommit(JSON.parse(await text(process.stdin)))
if (commit) console.log('commit=' + commit)
