import { useEffect, useRef, useState } from 'react'
import { confirmed, requestProof, siteKey } from '../sync/delivery'

interface Turnstile {
  render: (node: HTMLElement, options: Record<string, unknown>) => string
  remove: (id: string) => void
}

declare global {
  interface Window { turnstile?: Turnstile }
}

export function Challenge({ id, onFinish }: { id: string; onFinish?: (id: string, failed: boolean) => void }) {
  const box = useRef<HTMLDivElement>(null)
  const [message, setMessage] = useState('Prüfung wird geladen …')
  useEffect(() => {
    let closed = false, finished = false, widget: string | undefined
    function finish(failed: boolean) {
      if (!onFinish || closed || finished) return
      finished = true
      onFinish(id, failed)
    }
    const failed = () => {
      if (finished) return
      if (!closed) setMessage('Prüfung nicht möglich. Du kannst die Datei exportieren oder die Prüfung unter „Poolstand und Sicherung“ wiederholen.')
      finish(true)
    }
    if (!siteKey) {
      const controller = new AbortController()
      const timeout = setTimeout(() => controller.abort(), 45_000)
      setMessage('Der Browser prüft den Versand. Bitte kurz warten …')
      void requestProof(id, controller.signal).then(async token => {
        if (closed) return
        const receipt = await confirmed(id, token)
        if (closed) return
        if (receipt?.state === 'challenge') return failed()
        finish(false)
        if (receipt?.state === 'rejected') return setMessage(receipt.remote ?
          'Der Vorschlag wurde abgelehnt.' : 'Versand fehlgeschlagen. Bitte prüfe die Aufgabe.')
        setMessage((receipt?.remote ? 'Privat eingegangen. ' : 'Eingang noch nicht bestätigt. ') +
          'Den Stand der Prüfung siehst du unter „Poolstand und Sicherung“.')
      }).catch(failed).finally(() => clearTimeout(timeout))
      return () => { closed = true; clearTimeout(timeout); controller.abort() }
    }
    const timeout = setTimeout(failed, 15_000)
    const script = document.createElement('script')
    function show() {
      if (!box.current || closed || finished || !window.turnstile) return
      clearTimeout(timeout)
      setMessage('Bitte bestätige die Prüfung zum Versand.')
      widget = window.turnstile.render(box.current, { sitekey: siteKey, action: 'proposal',
        callback: async (token: string) => {
          if (closed || finished) return
          setMessage('Der Versandstatus steht unter „Poolstand und Sicherung“.')
          try {
            const receipt = await confirmed(id, token)
            if (receipt?.state === 'challenge') failed()
            else finish(false)
          } catch { failed() }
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
  }, [id, onFinish])
  return <div className="mt-4"><div ref={box} /><p aria-live="polite" className="detail">{message}</p></div>
}
