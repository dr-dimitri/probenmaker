import { BookOpen, BrickWall, Coins, Grid2X2, Image, ListChecks, Rows3, Shapes, Table2, WholeWord } from 'lucide-react'
import type { Block } from '../tasks/schema'

const icons = {
  choices: ListChecks, image: Image, match: Rows3, money: Coins, pattern: Shapes, prices: Coins,
  space: Grid2X2, table: Table2, text: BookOpen, walls: BrickWall, wordGrid: WholeWord,
}

function motif(block: Block) {
  switch (block.type) {
    case 'tens':
      return <>
        <path fill="var(--symbol-red)" d="M3 11h20v16H3z"/>
        <path d="M3 11h34v16H3zM3 19h34M10 11v16m7-16v16m6-16v16m7-16v16"/>
      </>
    case 'pictures':
    case 'counters':
      return <>
        <g fill="var(--symbol-red)">
          <circle cx="10" cy="14" r="4.3" /><circle cx="21" cy="14" r="4.3" /><circle cx="32" cy="14" r="4.3" />
        </g>
        <circle cx="10" cy="26" r="4.3" fill="var(--symbol-blue)" />
        <circle cx="21" cy="26" r="4.3" fill="var(--symbol-blue)" />
        <circle cx="32" cy="26" r="4.3" />
      </>
    case 'house':
      return <>
        <path fill="var(--symbol-yellow)" d="M3 16 20 4l17 12Z"/>
        <path d="M7 16v19h26V16m-13 0v19M7 25h26"/>
      </>
    case 'cells':
      return block.style === 'boxes' ? <>
        <path fill="var(--symbol-blue)" d="M14 14h12v12H14z"/>
        <path d="M3 14h34v12H3Z"/>
      </> : <path d="M4 13h12M10 7v12m12-6h13M5 25l9 9m-9 0 9-9m8 2h13m-13 5h13"/>
    default: {
      const Icon = icons[block.type]
      return <Icon x={7} y={7} width={26} height={26} />
    }
  }
}

export function TaskSymbol({ block }: { block: Block }) {
  return <svg aria-hidden="true" className="task-symbol" viewBox="0 0 40 40" fill="none"
    stroke="currentColor" strokeLinejoin="round" strokeLinecap="round">{motif(block)}</svg>
}
