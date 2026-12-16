import { useEffect, useRef } from 'react'
import { Download, X } from 'lucide-react'
import { download } from '../files'
import { height, width, type Sheet } from './layout'
import type { Printable } from './pdf'

interface Props {
  print: Printable
  onClose: () => void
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

export function Preview({ print, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])

  return <dialog className="preview" ref={dialog} aria-label="PDF-Vorschau" onCancel={onClose}>
    <div className="preview-toolbar">
      <h2>Vorschau</h2>
      <span className="detail hidden sm:inline">{print.pages.length} {print.pages.length === 1 ? 'Seite' : 'Seiten'} · DIN A4</span>
      <button className="btn primary" onClick={() => download(print)}><Download />PDF exportieren</button>
      <button className="icon-btn" aria-label="Vorschau schließen" onClick={onClose}><X /></button>
    </div>
    <div className="sheets">
      {print.pages.map((sheet, page) => (
        <svg key={page} className="paper" viewBox={'0 0 ' + width + ' ' + height}
          aria-label={'Seite ' + (page + 1)} role="img">
          <Marks sheet={sheet} />
        </svg>
      ))}
    </div>
  </dialog>
}
