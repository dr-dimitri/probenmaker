import { useLayoutEffect, useState } from 'react'
import { Monitor, Moon, Sun } from 'lucide-react'
import type { Design } from './design/DesignPicker'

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

export function ThemeSwitch({ design }: { design: Design }) {
  const [mode, setMode] = useState(savedMode)

  useLayoutEffect(() => {
    const system = window.matchMedia('(prefers-color-scheme: dark)')
    function apply() {
      const dark = mode === 'dark' || (mode === 'system' && system.matches)
      const root = document.documentElement
      root.dataset.theme = dark ? 'dark' : 'light'
      if (design === 'original') delete root.dataset.design
      else root.dataset.design = design
      const color = design === 'original' && !dark ? '#5146d9' : getComputedStyle(root).getPropertyValue('--surface').trim()
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color)
    }
    apply()
    if (mode !== 'system') return
    system.addEventListener('change', apply)
    return () => system.removeEventListener('change', apply)
  }, [mode, design])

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
