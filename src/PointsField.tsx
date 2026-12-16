import { useState } from 'react'
import { RotateCcw } from 'lucide-react'

interface Props {
  label: string
  standard?: number
  points?: number
  onChange: (value?: number) => void
}

export function PointsField({ label, standard, points, onChange }: Props) {
  // A cleared field must stay empty while the teacher types the replacement.
  const [empty, setEmpty] = useState(false)
  const changed = points !== undefined && points !== standard
  const hint = standard === undefined ? 'Punkte löschen' : 'Standardwert wiederherstellen (' + standard + ')'
  return <div className="small-number">
    <label>
      <input type="number" aria-label={label} min={0} max={99} step={1} inputMode="numeric"
        value={empty ? '' : points ?? standard ?? ''} placeholder={String(standard ?? '–')}
        onFocus={event => event.currentTarget.select()}
        onBlur={() => setEmpty(false)}
        onKeyDown={event => {
          if (event.key === 'Enter') event.currentTarget.blur()
        }}
        onChange={event => {
          const field = event.currentTarget
          setEmpty(!field.value)
          const value = field.value ? Math.min(99, Math.max(0, Math.trunc(field.valueAsNumber))) : undefined
          onChange(value === standard ? undefined : value)
        }} />
      Punkte
    </label>
    {changed && <button className="icon-btn" title={hint} aria-label={label + ' – ' + hint}
      onClick={() => onChange(undefined)}><RotateCcw /></button>}
  </div>
}
