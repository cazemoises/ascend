import { useEffect, useState } from 'react'

// A destructive action that asks once more in the same place.
export function ConfirmButton({ children, confirm, onConfirm }: { children: string; confirm: string; onConfirm: () => void }) {
  const [asking, setAsking] = useState(false)

  useEffect(() => {
    if (!asking) return
    const timer = setTimeout(() => setAsking(false), 4000)
    return () => clearTimeout(timer)
  }, [asking])

  return (
    <button
      type="button"
      className={`btn btn--quiet ${asking ? 'btn--danger' : ''}`}
      onClick={() => {
        if (asking) onConfirm()
        setAsking(!asking)
      }}
    >
      {asking ? confirm : children}
    </button>
  )
}
