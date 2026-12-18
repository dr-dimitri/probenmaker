import { SpaceFields } from '../SpaceSelect'
import { writingSpace, type Block, type SymbolName, type Tile } from './schema'

export const blockNames: Record<Block['type'], string> = {
  text: 'Aufgabentext', space: 'Schreibfläche', image: 'Bild', wordGrid: 'Suchgitter',
  match: 'Zuordnung', choices: 'Antworten zum Ankreuzen', table: 'Tabelle', walls: 'Zahlenmauern',
  money: 'Geldbeträge', prices: 'Preisrätsel', cells: 'Zahlen und Zeichen', house: 'Zahlenhaus',
  tens: 'Zehnerstreifen', counters: 'Plättchen', pictures: 'Bilder', pattern: 'Musterreihe',
}

const symbols: Record<SymbolName, string> = {
  apple: 'Apfel', fish: 'Fisch', sun: 'Sonne', flower: 'Blume', star: 'Stern', circle: 'Kreis',
  square: 'Quadrat', triangle: 'Dreieck', ball: 'Ball', kite: 'Drachen', ice: 'Eis', moon: 'Mond',
  mouse: 'Maus', tree: 'Baum', house: 'Haus', cloud: 'Wolke', rain: 'Regen', snow: 'Schnee',
  bee: 'Biene', leaf: 'Blatt', bird: 'Vogel', eye: 'Auge', nose: 'Nase', ear: 'Ohr', book: 'Buch',
  springTree: 'Frühlingsbaum', summerTree: 'Sommerbaum', autumnTree: 'Herbstbaum', winterTree: 'Winterbaum',
}

function replace<T extends unknown[]>(items: T, index: number, value: T[number]) {
  const next = items.slice() as T
  next[index] = value
  return next
}

function numberField(label: string, value: number, max: number, change: (n: number) => void, min = 0) {
  return <input key={label} aria-label={label} type="number" min={min} max={max}
    value={Number.isNaN(value) ? '' : value} onChange={event => change(event.target.valueAsNumber)} />
}

function symbolField(label: string, value: SymbolName | null, change: (name: SymbolName) => void, clear?: () => void) {
  return <select key={label} aria-label={label} value={value ?? ''} onChange={event =>
    event.target.value ? change(event.target.value as SymbolName) : clear?.()}>
    {clear && <option value="">Lücke</option>}
    {Object.entries(symbols).map(([id, name]) => <option value={id} key={id}>{name}</option>)}
  </select>
}

function tileField(label: string, value: Tile | null, change: (tile: Tile) => void) {
  if (value && typeof value === 'object') return symbolField(label, value.symbol, symbol => change({ symbol }))
  return <input key={label} aria-label={label} value={value ?? ''} placeholder="Lücke" maxLength={48}
    onChange={event => change(event.target.value)} />
}

interface Props {
  block: Block
  onChange: (block: Block) => void
  onImage: (file: File) => void
}

export function BlockFields({ block, onChange, onImage }: Props) {
  const space = writingSpace(block)
  const writing = space && <SpaceFields space={space} onChange={next => {
    if (block.type === 'pictures' || block.type === 'table') onChange({ ...block, writing: next })
    else onChange(next)
  }} />
  switch (block.type) {
    case 'space': return writing
    case 'text': return <textarea aria-label="Aufgabentext" rows={3} maxLength={240} value={block.text}
      onChange={event => onChange({ ...block, text: event.target.value.replace(/\n/g, ' ') })} />
    case 'image': return <>
      <label className="field">Bild ersetzen
        <input type="file" accept="image/png,image/jpeg" onChange={event => {
          const file = event.target.files?.[0]
          if (file) onImage(file)
          event.target.value = ''
        }} />
      </label>
      <div className="task-pair">
        <label className="field">Bildbeschreibung
          <input value={block.alt} maxLength={120} onChange={event => onChange({ ...block, alt: event.target.value })} />
        </label>
        <label className="field">Höhe (mm)
          {numberField('Höhe (mm)', block.heightMm, 125, heightMm => onChange({ ...block, heightMm }), 10)}
        </label>
      </div>
    </>
    case 'tens': return <>
      <p className="detail">Gefüllte Felder pro Streifen · 0 bis 10</p>
      <div className="block-row">{block.filled.map((n, i) => numberField('Streifen ' + (i + 1), n, 10,
        value => onChange({ ...block, filled: replace(block.filled, i, value) })))}</div>
    </>
    case 'house': return <>
      <div className="block-row">Dachzahl {numberField('Dachzahl', block.roof, 20, roof => onChange({ ...block, roof }))}</div>
      <p className="detail">Linke Spalte von oben nach unten</p>
      <div className="block-row">{block.left.map((n, i) => numberField('Stockwerk ' + (i + 1), n, 20,
        value => onChange({ ...block, left: replace(block.left, i, value) })))}</div>
    </>
    case 'cells': return <>
      <p className="detail">Lass die Antwortfelder leer.</p>
      {block.rows.map((row, i) => <div key={i} className="block-row cells">
        {row.map((cell, j) => <input key={j} aria-label={cellLabel(i, j)} value={cell ?? ''} maxLength={3}
          placeholder="□" onChange={event => {
            const text = event.target.value
            const value = !text ? null : /^(0|[1-9]\d?|100)$/.test(text) ? Number(text) : text
            onChange({ ...block, rows: replace(block.rows, i, replace(row, j, value)) })
          }} />)}
      </div>)}
    </>
    case 'walls': return <>
      <p className="detail">Lass mindestens einen Stein pro Mauer frei.</p>
      <div className="flex flex-wrap gap-3">{block.items.map((wall, i) =>
        <div className="wall-fields" key={i}>{[[5], [3, 4], [0, 1, 2]].map(indices =>
          <div className="block-row" key={indices[0]}>{indices.map(j =>
            numberField('Mauer ' + (i + 1) + ', Stein ' + (j + 1), wall[j] ?? NaN, 20, n => onChange({
              ...block, items: replace(block.items, i, replace(wall, j, Number.isNaN(n) ? null : n)),
            })))}</div>)}</div>)}</div>
    </>
    case 'counters': return <>
      <p className="detail">Je zwei Gruppen mit zusammen höchstens 10 Plättchen</p>
      {block.pairs.map((pair, i) => <div key={i} className="block-row">
        {pair.map((n, j) => numberField(cellLabel(i, j), n, 10, value =>
          onChange({ ...block, pairs: replace(block.pairs, i, replace(pair, j, value)) })))}
      </div>)}
    </>
    case 'pictures': return <>
      <p className="detail">Motiv und Anzahl{block.answer === 'sum' ? ' je Gruppe' :
        block.answer === 'difference' ? ' · zuletzt die Anzahl der durchgestrichenen Bilder' : ''}</p>
      {block.items.map((item, i) => <div key={i} className="block-row">
        {symbolField('Motiv ' + (i + 1), item.symbol, symbol =>
          onChange({ ...block, items: replace(block.items, i, { ...item, symbol }) }))}
        {numberField('Anzahl ' + (i + 1), item.count, block.answer === 'none' ? 8 : 10, count =>
          onChange({ ...block, items: replace(block.items, i, { ...item, count }) }), 1)}
        {item.second !== undefined && numberField('Zweite Anzahl ' + (i + 1), item.second, 10, second =>
          onChange({ ...block, items: replace(block.items, i, { ...item, second }) }))}
      </div>)}
      {writing}
    </>
    case 'pattern': return <div className="block-row motifs">
      {block.items.map((item, i) => {
        const change = (name: SymbolName | null) => onChange({ ...block, items: replace(block.items, i, name) })
        return symbolField('Muster ' + (i + 1), item, change, () => change(null))
      })}
    </div>
    case 'money': return <>
      <p className="detail">Geldstücke in {block.unit === 'euro' ? 'Euro' : 'Cent'}{block.mode !== 'count' && ' · rechts der Zielbetrag'}</p>
      {block.rows.map((row, i) => <div className="block-row" key={i}>
        {row.pieces.map((n, j) => <select key={j} aria-label={cellLabel(i, j)} value={n} onChange={event => {
          const pieces = replace(row.pieces, j, Number(event.target.value) as typeof n)
          onChange({ ...block, rows: replace(block.rows, i, { ...row, pieces }) })
        }}>{[1, 2, 5, 10, 20].map(value => <option key={value}>{value}</option>)}</select>)}
        {row.target !== undefined && numberField('Zielbetrag ' + (i + 1), row.target, 20, target =>
          onChange({ ...block, rows: replace(block.rows, i, { ...row, target }) }), 1)}
      </div>)}
    </>
    case 'prices': return <>
      <div className="block-row">{block.symbols.map((item, i) => symbolField('Produkt ' + (i + 1), item,
        name => onChange({ ...block, symbols: replace(block.symbols, i, name) })))}</div>
      <p className="detail">Anzahl je Produkt und Gesamtpreis in Euro</p>
      {block.receipts.map((receipt, i) => <div className="block-row" key={i}>
        {receipt.map((n, j) => numberField(cellLabel(i, j), n, j === 2 ? 20 : 3, value =>
          onChange({ ...block, receipts: replace(block.receipts, i, replace(receipt, j, value)) }), j === 2 ? 1 : 0))}
      </div>)}
    </>
    case 'match': return block.left.map((_, i) => <div className="block-row" key={i}>
      {(['left', 'right'] as const).map((side, j) => tileField(cellLabel(i, j), block[side][i], tile =>
        onChange({ ...block, [side]: replace(block[side], i, tile) })))}
    </div>)
    case 'choices': return block.rows.map((row, i) => <div className="block-row" key={i}>
      {tileField('Vorgabe ' + (i + 1), row.cue, cue =>
        onChange({ ...block, rows: replace(block.rows, i, { ...row, cue }) }))}
      {row.options.map((value, j) => <input key={j} aria-label={cellLabel(i, j)} value={value} maxLength={22}
        onChange={event => {
          const options = replace(row.options, j, event.target.value)
          onChange({ ...block, rows: replace(block.rows, i, { ...row, options }) })
        }} />)}
    </div>)
    case 'wordGrid': return <>
      <p className="detail">Suchwörter</p>
      <div className="block-row words">{block.words.map((word, i) =>
        <input key={i} aria-label={'Suchwort ' + (i + 1)} value={word} maxLength={12}
          onChange={event => onChange({ ...block, words: replace(block.words, i, event.target.value.toUpperCase()) })} />)}</div>
      <p className="detail">Buchstaben im Gitter</p>
      {block.rows.map((row, i) => <input className="grid-letters" key={i} aria-label={'Gitterzeile ' + (i + 1)}
        value={row} maxLength={12} onChange={event =>
          onChange({ ...block, rows: replace(block.rows, i, event.target.value.toUpperCase()) })} />)}
    </>
    case 'table': return <>
      {block.headers && <div className="block-row">{block.headers.map((value, j) =>
        <input key={j} aria-label={'Überschrift ' + (j + 1)} value={value} maxLength={18} onChange={event =>
          onChange({ ...block, headers: replace(block.headers!, j, event.target.value) })} />)}</div>}
      {block.rows.map((row, i) => <div key={i} className="block-row">
        {row.map((value, j) => tileField(cellLabel(i, j), value, tile => {
          const rows = replace(block.rows, i, replace(row, j, tile || null))
          const next = { ...block, rows }
          if (!rows.some(row => row.includes(null))) delete next.writing
          onChange(next)
        }))}
      </div>)}
      {writing}
    </>
  }
}

function cellLabel(i: number, j: number) {
  return 'Zeile ' + (i + 1) + ', Feld ' + (j + 1)
}
