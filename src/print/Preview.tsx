import { useEffect, useRef } from 'react'
import { Download, X } from 'lucide-react'
import { height, width } from './layout'
import type { Printable } from './pdf'

interface Props {
  print: Printable
  onClose: () => void
}

export function download(print: Printable) {
  const link = document.createElement('a')
  link.download = print.filename
  link.href = URL.createObjectURL(print.file)
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(link.href), 30_000)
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
      <button className="btn primary" onClick={() => download(print)}><Download />PDF exportieren</button>
      <button className="icon-btn" aria-label="Vorschau schließen" onClick={onClose}><X /></button>
    </div>
    <div className="sheets">
      {print.pages.map((sheet, page) => (
        <svg key={page} className="paper" viewBox={'0 0 ' + width + ' ' + height}
          aria-label={'Seite ' + (page + 1)} role="img">
          {sheet.lines.map((line, i) => <line key={i} x1={line.x1} x2={line.x2} y1={line.y1}
            y2={line.y2} stroke={line.color} strokeWidth={line.thickness} />)}
          {sheet.labels.map((label, i) => <text key={i} x={label.x} y={label.y}
            fontSize={label.size} fontWeight={label.bold ? 700 : 400} fill={label.color}
            xmlSpace="preserve">{label.text}</text>)}
        </svg>
      ))}
    </div>
  </dialog>
}
