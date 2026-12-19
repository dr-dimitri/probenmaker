import { useEffect, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { Copy, Eye, EyeOff, FileUp, FolderOpen, History, MoreHorizontal, Plus, RefreshCw,
  Search, SlidersHorizontal, Star, Trash2, X } from 'lucide-react'
import { z } from 'zod'
import { subjects } from './curriculum/grade1'
import { subjectOf } from './probe'
import { topicIndex } from './tasks/schema'
import { basename, chooseFolder, importDocuments, libraryState, selectDocuments } from './storage/documents'
import { getSetting, setSetting } from './storage/desktopPool'
import { recent as loadRecent } from './storage/recovery'
import { emptyFilter, notesSchema, schoolYear, views, visibleRecords,
  type Notes, type Sort, type View } from './storage/library'
import type { SavedProbe } from './storage'
import './desktopLibrary.css'

export interface DesktopLibraryProps {
  initialRecent: boolean
  records: SavedProbe[]
  loading: boolean
  onRefresh: () => void
  onNew: () => void
  onOpenFile: (path?: string, copy?: boolean) => void
  onDelete: (record: SavedProbe) => void
  onHistory: (path: string) => void
  onRename: (before: SavedProbe, after: SavedProbe) => void
}

const modified = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeStyle: 'short' })

export function DesktopLibrary({ initialRecent, records, loading, onRefresh, onNew, onOpenFile, onDelete,
  onHistory, onRename }: DesktopLibraryProps) {
  const [results, setResults] = useState<string[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [notes, setNotes] = useState<Notes>()
  const [recent, setRecent] = useState<string[]>([])
  const [expanded, setExpanded] = useState('')
  const [view, setView] = useState<View>(initialRecent ? 'recent' : 'all')
  const [sort, setSort] = useState<Sort>('changed')
  const [filter, setFilter] = useState(emptyFilter)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const { root, missing, unreadable } = libraryState
  const blocked = loading || busy

  useEffect(() => {
    let active = true
    Promise.all([getSetting('library'), loadRecent()]).then(([saved, paths]) => {
      if (!active) return
      setNotes(notesSchema.parse(JSON.parse(saved ?? '{}')))
      setRecent(z.array(z.string()).parse(paths))
    }).catch(() => { if (active) setError('Die lokalen Angaben zu deinen Proben konnten nicht geladen werden.') })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (blocked) return
    const refresh = () => { if (!document.querySelector('dialog[open]')) onRefresh() }
    window.addEventListener('focus', refresh)
    window.addEventListener('online', refresh)
    const timer = missing ? setInterval(refresh, 5000) : undefined
    return () => {
      window.removeEventListener('focus', refresh)
      window.removeEventListener('online', refresh)
      clearInterval(timer)
    }
  }, [blocked, missing, onRefresh])

  async function run(operation: () => Promise<void>) {
    setBusy(true)
    setError('')
    try { await operation() }
    catch (reason) {
      setError(reason === 'stale' ? 'Die Datei wurde geändert. Aktualisiere die Liste und versuche es erneut.' :
        'Dateizugriff fehlgeschlagen. Prüfe Dateiname, Ordner und Zugriffsrechte.')
    } finally { setBusy(false) }
  }

  async function changeFolder(importing: boolean) {
    setResults([])
    if (importing) {
      const paths = await selectDocuments(true)
      if (!paths.length) return
      setResults(await importDocuments(paths))
    } else if (!await chooseFolder()) return
    setView('all')
    setFilter(emptyFilter)
    setExpanded('')
    onRefresh()
  }

  async function remember(path: string, changes: Notes[string], target = path) {
    if (!notes) return
    const next = { ...notes, [target]: { ...notes[path], ...changes } }
    if (target !== path) delete next[path]
    try {
      await setSetting('library', JSON.stringify(next))
      setNotes(next)
    } catch { setError('Die lokalen Angaben zu dieser Probe konnten nicht gespeichert werden.') }
  }

  async function rename(record: SavedProbe, name: string) {
    const path = String(record.id)
    const stamp = await invoke<{path: string; updatedAt: number; revision: string}>('rename_document',
      { path, revision: record.revision, name })
    setExpanded('')
    if (path === stamp.path) return
    onRename(record, { ...record, id: stamp.path, revision: stamp.revision, updatedAt: stamp.updatedAt })
    setRecent(paths => [stamp.path, ...paths.filter(item => item !== path && item !== stamp.path)])
    await remember(path, {}, stamp.path)
    onRefresh()
  }

  const matches = visibleRecords(records, notes ?? {}, recent, filter, view, sort)
  const years = [...new Set(records.map(item => schoolYear(item.probe.date)))].sort().reverse()
  const topics = new Set(records.flatMap(({ probe }) => probe.sections.map(s => s.topicId)))
  const hasFilters = Object.entries(filter).some(([key, value]) => key !== 'query' && value)
  return <section className="desktop-library" aria-busy={blocked}>
    <div className="title-row">
      <h1>Meine Proben</h1>
      <div className="toolbar" inert={blocked}>
        <button className="btn" onClick={() => run(() => changeFolder(false))}><FolderOpen />Ordner wählen</button>
        <button className="btn" onClick={() => run(() => changeFolder(true))}><FileUp />Proben importieren</button>
        <button className="btn" onClick={() => onOpenFile()}>Datei öffnen</button>
        <button className="btn primary" onClick={onNew}><Plus />Neue Probe</button>
      </div>
    </div>
    <div className="storage-note">
      <FolderOpen size={18} /><span>{root}</span>
      <button className="icon-btn" title="Aktualisieren" disabled={blocked} onClick={onRefresh}><RefreshCw /></button>
    </div>
    {libraryState.warning && <p role="alert" className="error">Die lokale Dateiliste konnte nicht gespeichert werden. Öffne fehlende Dateien beim nächsten Start erneut.</p>}
    {missing && <p role="alert" className="error">Der Probenordner ist nicht erreichbar. Verbinde das Laufwerk erneut oder wähle einen Ordner.</p>}
    {!!unreadable.length && <p role="alert" className="error">Nicht lesbar · {unreadable.join(', ')}</p>}
    {error && <p role="alert" className="error">{error}</p>}
    {!!results.length && <details open className="panel p-4 mb-4"><summary>Ergebnis des Imports</summary>
      {results.map((result, i) => <p key={i}>{result}</p>)}</details>}

    <div className="library-search toolbar">
      <div className="search relative">
        <Search size={18} />
        <input type="search" aria-label="Proben durchsuchen" placeholder="Titel, Aufgaben, Pfad oder Schlagwort …"
          value={filter.query} onChange={event => setFilter({ ...filter, query: event.target.value })} />
        {filter.query && <button className="icon-btn" aria-label="Suche löschen"
          onClick={() => setFilter({ ...filter, query: '' })}><X /></button>}
      </div>
      <button className="btn" aria-expanded={filtersOpen} onClick={() => setFiltersOpen(!filtersOpen)}>
        <SlidersHorizontal />{hasFilters ? 'Filter aktiv' : 'Filter'}</button>
      {hasFilters && <button className="link" onClick={() => setFilter({ ...emptyFilter, query: filter.query })}>Filter zurücksetzen</button>}
    </div>
    {filtersOpen && <div className="library-filters">
      <label className="field">Fach
        <select value={filter.subject} onChange={e => setFilter({ ...filter, subject: e.target.value, topic: '' })}>
          <option value="">Alle Fächer</option>
          {subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </label>
      <label className="field">Thema
        <select value={filter.topic} onChange={e => setFilter({ ...filter, topic: e.target.value })}>
          <option value="">Alle Themen</option>
          {[...topicIndex.values()].filter(({ topic, subject }) => topics.has(topic.id) &&
            (!filter.subject || subject.id === filter.subject)).map(({ topic, subject }) =>
            <option key={topic.id} value={topic.id}>{topic.title} · {subject.name}</option>)}
        </select>
      </label>
      <label className="field">Schuljahr (ab August)
        <select value={filter.year} onChange={e => setFilter({ ...filter, year: e.target.value })}>
          <option value="">Alle Schuljahre</option>
          {years.map(year => <option key={year}>{year}</option>)}
        </select>
      </label>
      <label className="field">Jahrgangsstufe
        <select value={filter.grade} onChange={e => setFilter({ ...filter, grade: e.target.value })}>
          <option value="">Alle</option><option value="1">1. Klasse</option>
        </select>
      </label>
      <label className="field">Probendatum
        <input type="date" value={filter.date} onChange={e => setFilter({ ...filter, date: e.target.value })} />
      </label>
    </div>}

    <div className="toolbar library-switch">
      <div className="bank-switch" role="group" aria-label="Ansicht">
        {(Object.keys(views) as View[]).map(key => <button key={key} aria-pressed={key === view}
          onClick={() => setView(key)}>{views[key]}</button>)}
      </div>
      <span className="detail" role="status">{blocked ? 'Laden …' : matches.length === 1 ? '1 Probe' : matches.length + ' Proben'}</span>
      {view !== 'recent' && <select aria-label="Sortieren" value={sort} onChange={e => setSort(e.target.value as Sort)}>
        <option value="changed">Zuletzt geändert</option><option value="title">Titel A–Z</option><option value="date">Probendatum</option>
      </select>}
    </div>
    <section className="grid gap-3" aria-label="Gespeicherte Proben" inert={blocked}>
      {!matches.length && !blocked && <p className="empty">{records.length ? 'Keine passenden Proben.' :
        'Öffne eine Probe oder importiere die Sicherung aus dem Browser.'}</p>}
      {matches.map(record => {
        const path = String(record.id)
        const info = notes?.[path]
        const { probe } = record
        return <article key={path} className="panel saved-row">
          <div className="saved-name">
            <button className="icon-btn" disabled={!notes} title="Favorit" aria-pressed={!!info?.favorite}
              aria-label={probe.title + ' als Favorit'} onClick={() => run(() => remember(path, { favorite: !info?.favorite }))}>
              <Star fill={info?.favorite ? 'currentColor' : 'none'} /></button>
            <div className="min-w-0">
              <h2>{probe.title}</h2>
              <p className="detail">{subjectOf(probe).name}{probe.date && ' · ' + probe.date.split('-').reverse().join('.')}
                {' · Geändert am ' + modified.format(record.updatedAt)}</p>
              <p className="detail library-path">{path}</p>
              {!!info?.tags?.length && <div className="library-tags">{info.tags.map(tag =>
                <button key={tag} onClick={() => setFilter({ ...filter, query: tag })}>{tag}</button>)}</div>}
            </div>
          </div>
          <div className="toolbar">
            <button className="btn" onClick={() => onOpenFile(path)}>Öffnen</button>
            <button className="icon-btn" title="Als Kopie öffnen" aria-label={probe.title + ' als Kopie öffnen'}
              onClick={() => onOpenFile(path, true)}><Copy /></button>
            <button className="icon-btn" title="Frühere Fassungen" onClick={() => onHistory(path)}><History /></button>
            <button className="icon-btn" title="Weitere Aktionen" aria-expanded={expanded === path}
              onClick={() => setExpanded(path === expanded ? '' : path)}><MoreHorizontal /></button>
          </div>
          {expanded === path && <div className="library-actions">
            <form onSubmit={event => {
              event.preventDefault()
              const name = String(new FormData(event.currentTarget).get('name')).trim()
              if (name) void run(() => rename(record, name))
            }}>
              <label className="field">Dateiname ohne Endung
                <input name="name" required defaultValue={basename(path).replace(/\.probenmaker$/i, '')} />
              </label>
              <button className="btn">Umbenennen</button>
            </form>
            <form onSubmit={event => {
              event.preventDefault()
              const raw = String(new FormData(event.currentTarget).get('tags'))
              const tags = [...new Set(raw.split(',').map(tag => tag.trim()).filter(Boolean))]
              void run(() => remember(path, { tags }))
            }}>
              <label className="field">Schlagwörter mit Komma trennen
                <input name="tags" defaultValue={info?.tags?.join(', ')} />
              </label>
              <button className="btn" disabled={!notes}>Übernehmen</button>
            </form>
            <div className="toolbar">
              <button className="link" onClick={() => run(() => invoke('reveal_document', { path }))}>
                <FolderOpen size={16} />Im Ordner anzeigen</button>
              <button className="link" disabled={!notes} onClick={() => run(() => remember(path, { hidden: !info?.hidden }))}>
                {info?.hidden ? <><Eye size={16} />Wieder einblenden</> : <><EyeOff size={16} />Aus Liste ausblenden</>}</button>
              <button className="link" onClick={() => onDelete(record)}><Trash2 size={16} />Datei löschen</button>
            </div>
          </div>}
        </article>
      })}
    </section>
  </section>
}
