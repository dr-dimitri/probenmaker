import { z } from 'zod'

// The six bricks run from left to right, starting at the bottom of the wall.
const brick = z.int().min(0).max(20).nullable()
const sums = [[0, 1, 3], [1, 2, 4], [3, 4, 5]]

function solvableWall(given: (number | null)[]) {
  if (given.length !== 6 || !given.includes(null)) return false
  const values = [...given]
  // Use only sums or differences with two known neighbours, never guess a number.
  let changed = true
  while (changed) {
    changed = false
    for (const [left, right, above] of sums) {
      const a = values[left], b = values[right], c = values[above]
      if (a !== null && b !== null && c !== null) {
        if (a + b !== c) return false
        continue
      } else if (a !== null && b !== null) values[above] = a + b
      else if (a !== null && c !== null) values[right] = c - a
      else if (b !== null && c !== null) values[left] = c - b
      else continue
      changed = true
    }
  }
  return values.every(value => value !== null && value >= 0 && value <= 20)
}

export const wallsSchema = z.strictObject({
  type: z.literal('walls'),
  items: z.array(z.array(brick).length(6).refine(solvableWall)).min(1).max(3),
})

const amount = z.int().min(1).max(20)
const moneyRow = z.strictObject({
  pieces: z.array(z.literal([1, 2, 5, 10, 20])).min(1).max(5),
  target: amount.optional(),
})

export const moneySchema = z.strictObject({
  type: z.literal('money'),
  unit: z.enum(['euro', 'cent']),
  mode: z.enum(['count', 'remove', 'complete', 'change']),
  rows: z.array(moneyRow).min(1).max(4),
}).refine(({ rows, mode }) => rows.every(({ pieces, target }) => {
  const total = pieces.reduce<number>((sum, value) => sum + value, 0)
  if (total > 20) return false
  if (mode === 'count') return target === undefined
  if (target === undefined) return false
  if (mode === 'remove') return pieces.some(value => total - value === target)
  return mode === 'complete' ? target > total : target <= total
}))

// A receipt lists the two quantities and the total in euros.
const quantity = z.int().min(0).max(3)
const receipt = z.tuple([quantity, quantity, amount]).refine(([a, b]) => a + b >= 1 && a + b <= 3)
export const receiptsSchema = z.tuple([receipt, receipt]).refine(([[a, b, first], [c, d, second]]) => {
  const determinant = a * d - b * c
  if (!determinant) return false
  const prices = [(first * d - second * b) / determinant, (second * a - first * c) / determinant]
  return prices.every(value => Number.isInteger(value) && value > 0)
})
