import { useEffect, useRef, useState, type FormEvent } from 'react'
import { X } from 'lucide-react'
import type { Subject } from '../curriculum/grade1'
import { saveTasks } from '../storage'
import { checkTask, embedImage, readPack } from './transfer'
import { taskSchema, type Task } from './schema'

interface Props {
  subject: Subject
  topicId?: string
  tasks: Task[]
  onClose: () => void
  onSaved: (items: Task[]) => void
}

async function fromForm(form: FormData) {
  const title = String(form.get('title'))
  const image = form.get('picture') as File
  const blocks = []
  if (image.size) {
    blocks.push({
      type: 'image', data: await embedImage(image), alt: title, heightMm: Number(form.get('height')),
    })
  }
  const style = form.get('style')
  if (style) {
    blocks.push({ type: 'space', style, rows: Number(form.get('rows')) })
  }
  if (!blocks.length) throw new RangeError('Bitte wähle ein Bild oder eine Schreibfläche.')
  const result = taskSchema.safeParse({
    id: 'lokal-' + crypto.randomUUID(), topicId: form.get('topic'), title, prompt: form.get('prompt'),
    points: Number(form.get('points')), blocks,
  })
  if (!result.success) throw new RangeError('Bitte prüfe Titel, Auftrag und Bildgröße.')
  await checkTask(result.data)
  return [result.data]
}

export function NewTask({ subject, topicId, tasks, onClose, onSaved }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [upload, setUpload] = useState(false)
  const [style, setStyle] = useState(subject.id === 'mathematik' ? 'grid' : 'lines')
  const [picture, setPicture] = useState<File>()
  const [thumbnail, setThumbnail] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!picture) return
    const url = URL.createObjectURL(picture)
    setThumbnail(url)
    return () => URL.revokeObjectURL(url)
  }, [picture])
  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    try {
      const items = upload ? await readPack(form.get('pack') as File) : await fromForm(form)
      const duplicate = items.find(item => tasks.some(task => task.id === item.id))
      if (duplicate) throw new RangeError('„' + duplicate.title + '“ ist bereits im Pool. Keine Aufgabe wurde importiert.')
      await saveTasks(items)
      onSaved(items)
    } catch (reason) {
      setError(reason instanceof RangeError ? reason.message :
        reason instanceof SyntaxError ? 'Bitte wähle eine gültige .aufgaben.json-Datei.' :
          'Speichern fehlgeschlagen. Prüfe den freien Speicher und die Aufgabenkennungen.')
      setBusy(false)
    }
  }

  return <dialog ref={dialog} className="task-dialog panel" aria-labelledby="create-heading"
    onCancel={event => busy ? event.preventDefault() : onClose()}>
    <div className="panel-head">
      <h2 id="create-heading">Eigene Aufgaben</h2>
      <button className="icon-btn" aria-label="Schließen" onClick={onClose} disabled={busy}><X /></button>
    </div>
    <div className="bank-switch">
      <button disabled={busy} aria-pressed={!upload} onClick={() => { setError(''); setUpload(false) }}>Aufgabe anlegen</button>
      <button disabled={busy} aria-pressed={upload} onClick={() => { setError(''); setUpload(true) }}>Datei importieren</button>
    </div>
    <form onSubmit={submit}>
      <fieldset disabled={busy || upload} hidden={upload}>
        <label className="field">{subject.name} · Thema
          <select name="topic" defaultValue={topicId}>{subject.areas.map(area => <optgroup key={area.number} label={area.title}>
            {area.topics.map(topic => <option key={topic.id} value={topic.id}>{topic.title}</option>)}
          </optgroup>)}</select>
        </label>
        <div className="task-pair">
          <label className="field">Titel im Pool
            <input name="title" placeholder="z. B. Obst zählen" required maxLength={80} />
          </label>
          <label className="field">Punkte
            <input type="number" name="points" required min={0} max={99} defaultValue={1} />
          </label>
        </div>
        <label className="field">Auftrag auf der Probe
          <input name="prompt" placeholder="z. B. Wie viele Äpfel siehst du?" required maxLength={150} />
        </label>
        <div className="task-pair">
          <label className="field">Bild <span className="optional">(optional)</span>
            <input ref={input} name="picture" type="file" accept="image/png,image/jpeg"
              onChange={event => setPicture(event.target.files?.[0])} />
          </label>
          <label className="field">Höhe (mm)
            <input type="number" name="height" disabled={!picture} required min={10} max={125} defaultValue={45} />
          </label>
        </div>
        <p className="detail">Wähle einen zugeschnittenen Bildausschnitt ohne Namen und Lösungen. PNG oder JPEG, bis 16 MB.</p>
        {picture && thumbnail && <div className="flex items-start gap-3">
          <img className="min-w-0 max-h-36 object-contain" src={thumbnail} alt="Gewählter Bildausschnitt" />
          <button type="button" className="icon-btn delete shrink-0" aria-label="Bild entfernen" onClick={() => {
            input.current!.value = ''
            setPicture(undefined)
          }}><X /></button>
        </div>}
        <div className="task-pair">
          <label className="field">Schreibfläche
            <select name="style" value={style} onChange={e => setStyle(e.target.value)}>
              <option value="grid">Kästchen</option>
              <option value="lines">Linien</option>
              <option value="primary">Schreiblinien · Klasse 1</option>
              <option value="blank">Zeichenfläche</option>
              <option value="">Nur Bild</option>
            </select>
          </label>
          <label className="field">Zeilen
            <input type="number" name="rows" disabled={!style} required min={1} max={10} defaultValue={3} />
          </label>
        </div>
      </fieldset>
      <fieldset disabled={busy || !upload} hidden={!upload}>
        <label className="field">Aufgabendatei (.aufgaben.json)
          <input name="pack" type="file" accept=".json,application/json" required />
        </label>
        <p className="detail">Die Aufgaben werden nach Fach und Thema einsortiert. Vorhandene Aufgaben bleiben erhalten.</p>
      </fieldset>
      {error && <p className="error" role="alert">{error}</p>}
      <p className="detail mt-4">Deine Aufgaben bleiben in diesem Browser.</p>
      <div className="toolbar justify-end mt-4">
        <button type="button" className="btn plain" onClick={onClose} disabled={busy}>Abbrechen</button>
        <button type="submit" className="btn primary" disabled={busy}>
          {busy ? 'Speichert …' : upload ? 'Importieren' : 'Im Pool speichern'}
        </button>
      </div>
    </form>
  </dialog>
}
