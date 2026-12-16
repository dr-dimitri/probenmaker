import { useLayoutEffect, useState } from 'react'
import { Monitor, Moon, Sun } from 'lucide-react'

const storageKey = 'probenmaker-theme'
const modes = [
  { value: 'system', label: 'Systemeinstellung', icon: Monitor },
  { value: 'light', label: 'Heller Modus', icon: Sun },
  { value: 'dark', label: 'Darkmode', icon: Moon },
] as const
type Mode = typeof modes[number]['value']

function savedMode(): Mode {
  try {
    const saved = localStorage.getItem(storageKey)
    if (saved === 'light' || saved === 'dark') return saved
  } catch {
    // The browser may block access to local storage.
  }
  return 'system'
}

export function ThemeSwitch() {
  const [mode, setMode] = useState(savedMode)

  useLayoutEffect(() => {
    const system = window.matchMedia('(prefers-color-scheme: dark)')
    function apply() {
      const dark = mode === 'dark' || (mode === 'system' && system.matches)
      document.documentElement.dataset.theme = dark ? 'dark' : 'light'
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#191e2d' : '#5146d9')
    }
    apply()
    if (mode !== 'system') return
    system.addEventListener('change', apply)
    return () => system.removeEventListener('change', apply)
  }, [mode])

  function choose(next: Mode) {
    setMode(next)
    try {
      localStorage.setItem(storageKey, next)
    } catch {
      // The current tab can still switch themes without persisting the choice.
    }
  }

  return <div className="theme-switch" role="group" aria-label="Darstellung">
    {modes.map(({ value, label, icon: Icon }) =>
      <button key={value} className="icon-btn" title={label} aria-label={label}
        aria-pressed={mode === value} onClick={() => choose(value)}><Icon /></button>)}
  </div>
}
