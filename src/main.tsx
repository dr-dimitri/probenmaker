import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/dm-sans'
import './styles.css'
import { App } from './App'

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then(registration => {
    const check = () => { if (navigator.onLine) void registration.update().catch(() => undefined) }
    window.addEventListener('online', check)
    setInterval(check, 60 * 60_000)
  }).catch(error => {
    console.warn('Die Offline-Funktion konnte nicht eingerichtet werden.', error)
  })
}
