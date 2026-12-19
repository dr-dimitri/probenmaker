import { ChevronDown, SwatchBook } from 'lucide-react'
import notebook from '../notebook.svg'
import schulheft from './schulheft.svg'
import werkbank from './werkbank.svg'
import farbkasten from './farbkasten.svg'
import './design.css'

export const designs = {
  original: { name: 'Original', illustration: notebook },
  schulheft: { name: 'Schulheft', illustration: schulheft },
  werkbank: { name: 'Werkbank', illustration: werkbank },
  farbkasten: { name: 'Farbkasten', illustration: farbkasten },
}

export type Design = keyof typeof designs

export function initialDesign(): Design {
  const value = new URLSearchParams(location.search).get('design')
  return value && Object.hasOwn(designs, value) ? value as Design : 'original'
}

export function DesignPicker({ design, onChange }: { design: Design; onChange: (design: Design) => void }) {
  // A shareable preview should not change the default in another tab or reload a draft.
  function choose(next: Design) {
    const url = new URL(location.href)
    if (next === 'original') url.searchParams.delete('design')
    else url.searchParams.set('design', next)
    history.replaceState(history.state, '', url)
    onChange(next)
  }

  return <label className="design-picker">
    <SwatchBook size={17} />
    <select aria-label="Design" title="Design wechseln" value={design} onChange={event => choose(event.target.value as Design)}>
      {Object.entries(designs).map(([id, { name }]) => <option value={id} key={id}>{name}</option>)}
    </select>
    <ChevronDown size={15} />
  </label>
}
