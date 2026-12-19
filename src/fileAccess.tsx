import { useRef, type ReactNode } from 'react'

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
    browserDownload(data)
  } catch {
    window.alert('Die Datei konnte nicht gespeichert werden. Prüfe den Speicherort und den freien Platz.')
  }
}

interface FileButtonProps {
  children: ReactNode
  disabled?: boolean
  onFile: (file: File) => void
}

export function FileButton({ children, disabled, onFile }: FileButtonProps) {
  const input = useRef<HTMLInputElement>(null)
  return <>
    <input ref={input} hidden type="file" accept=".json,application/json" onChange={event => {
      const file = event.target.files?.[0]
      event.target.value = ''
      if (file) onFile(file)
    }} />
    <button className="btn" disabled={disabled} onClick={() => input.current?.click()}>{children}</button>
  </>
}
