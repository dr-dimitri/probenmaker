import { invoke } from '@tauri-apps/api/core'
import { useRef, type ReactNode } from 'react'
import { askUser } from './confirm'

export interface ExportFile {
  file: Blob
  filename: string
}

function browserDownload({ file, filename }: ExportFile) {
  const link = document.createElement('a')
  link.download = filename
  link.href = URL.createObjectURL(file)
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(link.href), 30_000)
}

// Export buttons also live inside modal dialogs, where a page-level notice is hidden.
export async function download(data: ExportFile) {
  try {
    if (import.meta.env.MODE === 'desktop') {
      const bytes = new Uint8Array(await data.file.arrayBuffer())
      const chunks = []
      for (let i = 0; i < bytes.length; i += 24576) {
        chunks.push(btoa(String.fromCharCode(...bytes.subarray(i, i + 24576))))
      }
      await invoke('export_document', { name: data.filename, data: chunks.join('') })
    } else browserDownload(data)
  } catch (reason) {
    if (reason === 'cancelled') return
    await askUser('Die Datei konnte nicht gespeichert werden. Prüfe den Speicherort und den freien Platz.', true)
  }
}

interface FileButtonProps {
  children: ReactNode
  accept?: string
  disabled?: boolean
  onFile: (file: File) => void
}

export function FileButton({ children, disabled, onFile, accept = '.json,application/json' }: FileButtonProps) {
  const input = useRef<HTMLInputElement>(null)
  return <>
    <input ref={input} hidden type="file" accept={accept} onChange={event => {
      const file = event.target.files?.[0]
      event.target.value = ''
      if (file) onFile(file)
    }} />
    <button className="btn" disabled={disabled} onClick={() => input.current?.click()}>{children}</button>
  </>
}
