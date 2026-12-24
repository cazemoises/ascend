import { useEffect, useState } from 'react'

const KEY = 'theme'

export type Theme = 'light' | 'dark'

// index.html applies the saved theme (or the system's) before the first paint;
// this reads it from there, changes it, and follows changes from another tab.
const current = (): Theme => (document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark')

function apply(theme: Theme) {
  if (theme === 'light') document.documentElement.setAttribute('data-theme', 'light')
  else document.documentElement.removeAttribute('data-theme')
  // The phone paints its own bar with it.
  document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!.content = theme === 'light' ? '#f6f7fa' : '#14151b'
}

export function useTheme(): [Theme, () => void] {
  const [theme, setTheme] = useState<Theme>(current)

  useEffect(() => {
    function follow(e: StorageEvent) {
      if (e.key !== KEY) return
      const next = e.newValue === 'light' ? 'light' : 'dark'
      apply(next)
      setTheme(next)
    }
    window.addEventListener('storage', follow)
    return () => window.removeEventListener('storage', follow)
  }, [])

  function toggle() {
    const next = theme === 'light' ? 'dark' : 'light'
    apply(next)
    setTheme(next)
    try {
      localStorage.setItem(KEY, next)
    } catch {
      // Private mode: it lasts until the tab closes.
    }
  }

  return [theme, toggle]
}
