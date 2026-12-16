import { sha256 } from '@noble/hashes/sha2.js'

// The inbox signs the challenge and binds it to the request. The client only
// needs a SHA-256 preimage with sixteen leading zero bits.
export const challengePattern = /^[0-9]{13}\.[0-9a-f-]{36}\.[0-9a-f]{64}$/
export const maxCounter = 2 ** 21

function prefix(challenge: string) {
  return sha256.create().update(new TextEncoder().encode(challenge + '.'))
}

function matches(base: ReturnType<typeof prefix>, counter: number) {
  const digest = base.clone().update(new Uint8Array([
    counter >>> 16, counter >>> 8 & 255, counter & 255,
  ])).digest()
  return digest[0] === 0 && digest[1] === 0
}

export function validWork(challenge: string, counter: number) {
  return challengePattern.test(challenge) && Number.isInteger(counter) && counter >= 0 &&
    counter < maxCounter && matches(prefix(challenge), counter)
}

export async function solve(challenge: string, signal: AbortSignal) {
  if (!challengePattern.test(challenge)) throw new Error('Unbekannte Aufgabe')
  const base = prefix(challenge)
  for (let i = 0; i < maxCounter; i++) {
    if (i % 4096 === 0) {
      signal.throwIfAborted()
      await new Promise(resolve => setTimeout(resolve, 0))
    }
    if (matches(base, i)) return challenge + '.' + i
  }
  throw new Error('Bitte die Prüfung wiederholen.')
}
