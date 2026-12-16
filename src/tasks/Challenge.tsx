import { useEffect, useRef, useState } from 'react'
import { confirmed, siteKey } from '../sync/delivery'

interface Turnstile {
  render: (node: HTMLElement, options: Record<string, unknown>) => string
  remove: (id: string) => void
}

declare global {
  interface Window { turnstile?: Turnstile }
}

export function Challenge({ id }: { id: string }) {
  const box = useRef<HTMLDivElement>(null)
  const [message, setMessage] = useState('Prüfung wird geladen …')
  useEffect(() => {
    let closed = false, widget: string | undefined
    const failed = () => {
      if (!closed) setMessage('Prüfung nicht möglich. Du kannst die Datei exportieren oder die Prüfung unter „Poolstand und Sicherung“ wiederholen.')
    }
    const timeout = setTimeout(failed, 15_000)
    const script = document.createElement('script')
    function show() {
      if (!box.current || closed || !window.turnstile) return
      clearTimeout(timeout)
      setMessage('Bitte bestätige die Prüfung zum Versand.')
      widget = window.turnstile.render(box.current, { sitekey: siteKey, action: 'proposal',
        callback: async (token: string) => {
          if (closed) return
          setMessage('Der Versandstatus steht unter „Poolstand und Sicherung“.')
          try { await confirmed(id, token) } catch { failed() }
        },
        'expired-callback': failed, 'error-callback': failed, 'timeout-callback': failed })
    }
    if (window.turnstile) show()
    else {
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
      script.onload = show
      script.onerror = failed
      document.head.append(script)
    }
    return () => {
      closed = true
      clearTimeout(timeout)
      if (widget) window.turnstile?.remove(widget)
      script.remove()
    }
  }, [id])
  return <div className="mt-4"><div ref={box} /><p aria-live="polite" className="detail">{message}</p></div>
}
