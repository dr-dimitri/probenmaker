import { useEffect, useRef, useState } from 'react'
import { RefreshCw } from 'lucide-react'

export function AppUpdate({ dirty, busy }: { dirty: boolean; busy: boolean }) {
  const [worker, setWorker] = useState<ServiceWorker>()
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState('')
  const blocked = useRef(false)
  blocked.current = dirty || busy

  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
    const lifetime = new AbortController()
    const { signal } = lifetime
    let timer: ReturnType<typeof setInterval> | undefined
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then(registration => {
      if (signal.aborted) return
      function observe() {
        const next = registration.installing ?? registration.waiting
        if (!next) return
        function changed() {
          if (next?.state === 'installed' && registration.active) {
            setWorker(next)
            setMessage('')
          }
          if (next?.state === 'redundant') setWorker(current => current === next ? undefined : current)
        }
        next.addEventListener('statechange', changed, { signal })
        changed()
      }
      registration.addEventListener('updatefound', observe, { signal })
      observe()
      const check = () => { if (navigator.onLine) void registration.update().catch(() => undefined) }
      window.addEventListener('online', check, { signal })
      timer = setInterval(check, 60 * 60_000)
    }).catch(error => console.warn('Die Offline-Funktion konnte nicht eingerichtet werden.', error))
    return () => { lifetime.abort(); clearInterval(timer) }
  }, [])

  useEffect(() => {
    if (!pending || !worker) return
    function finish(reason: string) {
      setPending(false)
      setMessage(reason)
    }
    function activated() {
      if (worker?.state !== 'activated') return
      // Only the tab that explicitly requested the switch may reload.
      if (!blocked.current && !document.querySelector('dialog[open]')) location.reload()
      else finish('Bitte schließe die Bearbeitung vor dem Neuladen ab.')
    }
    const channel = new MessageChannel()
    channel.port1.onmessage = () => finish('Schließe zuerst die anderen Probenmaker-Tabs und versuche es erneut.')
    worker.addEventListener('statechange', activated)
    const timer = setTimeout(() => finish('Bitte versuche es erneut oder öffne die App neu.'), 15_000)
    if (worker.state === 'activated') activated()
    else if (worker.state === 'installed') worker.postMessage('activate-update', [channel.port2])
    else if (worker.state === 'redundant') finish('Bitte öffne die App neu.')
    return () => {
      clearTimeout(timer)
      worker.removeEventListener('statechange', activated)
      channel.port1.close()
    }
  }, [pending, worker])

  if (!worker) return null
  return <section className="app-update" aria-label="App-Update" aria-live="polite">
    <RefreshCw size={20} aria-hidden="true" />
    <div>
      <strong>Neue Version verfügbar</strong>
      <p>{dirty ? 'Speichere zuerst deinen Entwurf im Editor.' :
        message || 'Die App wird neu geladen. Gespeicherte Proben bleiben erhalten.'}</p>
    </div>
    <button className="btn primary" disabled={dirty || busy || pending}
      onClick={() => setPending(true)}>{pending ? 'Aktualisiere …' : 'Jetzt aktualisieren'}</button>
    <button className="btn plain" disabled={pending} onClick={() => setWorker(undefined)}>Später</button>
  </section>
}
