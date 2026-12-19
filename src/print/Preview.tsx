import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { invoke } from '@tauri-apps/api/core'
import { Download, Printer, X } from 'lucide-react'
import { download } from '../fileAccess'
import { height, width, type Sheet } from './layout'
import type { Printable } from './pdf'
import './desktopPrint.css'

const desktop = import.meta.env.MODE === 'desktop'

interface Props {
  print: Printable
  onClose: () => void
  autoPrint?: boolean
}

export function Marks({ sheet }: { sheet: Sheet }) {
  return <>
    {sheet.art?.map((mark, i) => mark.kind === 'image'
      ? <image key={i} x={mark.x} y={mark.y} href={mark.data} width={mark.w} height={mark.h}
          aria-label={mark.alt} preserveAspectRatio="xMidYMid meet" />
      : <path key={i} transform={'translate(' + mark.x + ' ' + mark.y + ') scale(' + mark.scale + ')'}
          d={mark.d} fill={mark.fill ?? 'none'} stroke={mark.stroke ?? 'none'} strokeWidth={mark.weight / mark.scale} />)}
    {sheet.lines.map((line, i) => <line key={i} x1={line.x1} x2={line.x2} y1={line.y1}
      y2={line.y2} stroke={line.color} strokeWidth={line.thickness} />)}
    {sheet.labels.map((label, i) => <text key={i} x={label.x} y={label.y}
      fontSize={label.size} fontWeight={label.bold ? 700 : 400} fill={label.color}
      xmlSpace="preserve">{label.text}</text>)}
  </>
}

export function Preview({ print, onClose, autoPrint }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const printButton = useRef<HTMLButtonElement>(null)
  const [printing, setPrinting] = useState(false)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])

  useEffect(() => {
    if (!desktop || !autoPrint) return
    const frame = requestAnimationFrame(() => printButton.current?.click())
    return () => cancelAnimationFrame(frame)
  }, [autoPrint])

  async function printPages() {
    setPrinting(true)
    setFailed(false)
    try {
      const pictures = new Set(print.pages.flatMap(sheet =>
        sheet.art?.flatMap(mark => mark.kind === 'image' ? [mark.data] : []) ?? []))
      for (const data of pictures) {
        const image = new Image()
        image.src = data
        await image.decode()
      }
      await document.fonts.ready
      await new Promise(requestAnimationFrame)
      if (dialog.current?.open) await invoke('print_document')
    } catch { setFailed(true) }
    finally { setPrinting(false) }
  }

  const pages = print.pages.map((sheet, page) => (
    <svg key={page} className="paper" viewBox={'0 0 ' + width + ' ' + height}
      aria-label={'Seite ' + (page + 1)} role="img">
      <Marks sheet={sheet} />
    </svg>
  ))
  return <>
    <dialog className="preview" ref={dialog} aria-label="PDF-Vorschau" onCancel={onClose}>
      <div className="preview-toolbar">
        <h2>Vorschau</h2>
        <span className="detail">{print.pages.length} {print.pages.length === 1 ? 'Seite' : 'Seiten'} · DIN A4</span>
        {desktop && <button className="btn desktop-print" ref={printButton} disabled={printing} onClick={printPages}>
          <Printer />Drucken</button>}
        <button className="btn primary" onClick={() => download(print)}><Download />PDF exportieren</button>
        <button className="icon-btn" aria-label="Vorschau schließen" onClick={onClose}><X /></button>
      </div>
      {failed && <p className="error" role="alert">Drucken fehlgeschlagen. Exportiere die Probe als PDF und drucke sie von dort.</p>}
      <div className="sheets">{pages}</div>
    </dialog>
    {/* A modal dialog clips long documents. Keep normal-flow sheets mounted while
        the system print panel asynchronously prepares its pages. */}
    {desktop && createPortal(<div className="print-pages" aria-hidden="true">{pages}</div>, document.body)}
  </>
}
