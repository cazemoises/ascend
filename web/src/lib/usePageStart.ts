import { useEffect, useLayoutEffect, useRef } from 'react'
import { useLocation, useNavigationType } from 'react-router-dom'

// A new page starts at the top, with the keyboard and the screen reader in
// it. Going back returns to where the person was, which the browser can't do
// alone here: the list is still loading when it tries.
export function usePageStart() {
  const page = useRef<HTMLDivElement>(null)
  const { key, pathname } = useLocation()
  const how = useNavigationType()
  const left = useRef(new Map<string, number>())
  const shown = useRef(pathname)

  useEffect(() => {
    window.history.scrollRestoration = 'manual'
  }, [])

  // Layout: swapped before the shorter page makes the browser scroll up.
  useLayoutEffect(() => {
    const positions = left.current
    const remember = () => positions.set(key, window.scrollY)
    window.addEventListener('scroll', remember, { passive: true })
    return () => window.removeEventListener('scroll', remember)
  }, [key])

  useEffect(() => {
    if (shown.current === pathname) return
    shown.current = pathname
    const target = how === 'POP' ? (left.current.get(key) ?? 0) : 0
    page.current?.focus({ preventScroll: true })
    window.scrollTo(0, target)
    if (target === 0) return

    // Until the page is tall enough, or the person scrolls on their own.
    let frame = 0
    const giveUp = performance.now() + 3000
    const stop = () => cancelAnimationFrame(frame)
    const retry = () => {
      window.scrollTo(0, target)
      if (window.scrollY < target - 1 && performance.now() < giveUp) frame = requestAnimationFrame(retry)
    }
    frame = requestAnimationFrame(retry)
    window.addEventListener('wheel', stop, { once: true, passive: true })
    window.addEventListener('touchstart', stop, { once: true, passive: true })
    return () => {
      stop()
      window.removeEventListener('wheel', stop)
      window.removeEventListener('touchstart', stop)
    }
  }, [pathname, key, how])

  return page
}
