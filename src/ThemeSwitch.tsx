import { getSetting, setSetting } from './storage/desktopPool'
import { useLayoutEffect, useRef, useState } from 'react'
import { Monitor, Moon, Sun } from 'lucide-react'
import type { Design } from './design/DesignPicker'

const storageKey = 'probenmaker-theme'
const modes = [
  { value: 'system', label: 'Systemeinstellung', icon: Monitor },
  { value: 'light', label: 'Heller Modus', icon: Sun },
  { value: 'dark', label: 'Darkmode', icon: Moon },
] as const
type Mode = typeof modes[number]['value']

const desktop = import.meta.env.MODE === 'desktop'
function savedMode(): Mode {
  if (desktop) return 'system'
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
  const chosen = useRef(false)
  useLayoutEffect(() => {
    if (!desktop) return
    void getSetting(storageKey).then(saved => {
      if (!chosen.current && (saved === 'light' || saved === 'dark')) setMode(saved)
    }).catch(() => {})
  }, [])

  useLayoutEffect(() => {
    const system = window.matchMedia('(prefers-color-scheme: dark)')
    function apply() {
      const dark = mode === 'dark' || (mode === 'system' && system.matches)
      const root = document.documentElement
      root.dataset.theme = dark ? 'dark' : 'light'
      if (design === 'original') delete root.dataset.design
      else root.dataset.design = design
      const color = getComputedStyle(root).getPropertyValue('--theme-color').trim()
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color)
    }
    apply()
    if (mode !== 'system') return
    system.addEventListener('change', apply)
    return () => system.removeEventListener('change', apply)
  }, [mode, design])

  function choose(next: Mode) {
    chosen.current = true
    setMode(next)
    if (desktop) {
      void setSetting(storageKey, next).catch(() => {})
      return
    }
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
