import { useRef, useState, type PointerEvent } from 'react'

import { dropIndex, move, moveTo } from '../lib/courses'
import { OrderButtons } from '../pages/CourseEditPage'

interface Props {
  items: { key: string; text: string }[]
  locked: boolean
  onChange: (keys: string[]) => void
}

interface Drag {
  from: number
  to: number
  dy: number
  start: number
  rows: { top: number; height: number }[]
}

// A list to put in order by dragging. With a mouse the whole row is the
// handle; with a finger only the grip is, so the page still scrolls. The
// arrows do the same for the keyboard and for who can't drag.
export function SortableList({ items, locked, onChange }: Props) {
  const list = useRef<HTMLOListElement>(null)
  const [drag, setDrag] = useState<Drag | null>(null)
  const keys = items.map((i) => i.key)

  function start(event: PointerEvent<HTMLLIElement>, index: number) {
    const target = event.target as HTMLElement
    if (locked || event.button !== 0 || !list.current || target.closest('button')) return
    if (event.pointerType !== 'mouse' && !target.closest('.sortable__grip')) return
    event.currentTarget.setPointerCapture(event.pointerId)
    const rows = [...list.current.children].map((row) => {
      const { offsetTop, offsetHeight } = row as HTMLElement
      return { top: offsetTop, height: offsetHeight }
    })
    setDrag({ from: index, to: index, dy: 0, start: event.pageY, rows })
  }

  function follow(event: PointerEvent) {
    if (!drag) return
    const { rows, from } = drag
    const last = rows[rows.length - 1]
    // The row stays inside the list.
    const min = rows[0].top - rows[from].top
    const max = last.top + last.height - rows[from].top - rows[from].height
    const dy = Math.min(max, Math.max(min, event.pageY - drag.start))
    setDrag({ ...drag, dy, to: dropIndex(rows, from, dy) })
  }

  function drop() {
    if (drag && drag.to !== drag.from) onChange(moveTo(keys, drag.from, drag.to))
    setDrag(null)
  }

  function shift(index: number): number {
    if (!drag) return 0
    if (index === drag.from) return drag.dy
    const gap = drag.rows[1].top - drag.rows[0].top - drag.rows[0].height
    const size = drag.rows[drag.from].height + gap
    if (index > drag.from && index <= drag.to) return -size
    if (index < drag.from && index >= drag.to) return size
    return 0
  }

  // The number shown is the place the row would have if dropped now.
  function place(index: number): number {
    if (!drag) return index + 1
    if (index === drag.from) return drag.to + 1
    return index + 1 + Math.sign(shift(index))
  }

  return (
    <ol ref={list} className={`sortable ${drag ? 'is-dragging' : ''} ${locked ? 'is-right' : ''}`}>
      {items.map((item, i) => (
        <li
          key={item.key}
          className={drag?.from === i ? 'is-held' : ''}
          style={drag ? { transform: `translateY(${shift(i)}px)` } : undefined}
          onPointerDown={(e) => start(e, i)}
          onPointerMove={follow}
          onPointerUp={drop}
          onPointerCancel={() => setDrag(null)}
          onLostPointerCapture={() => setDrag(null)}
        >
          {locked ? null : (
            <span className="sortable__grip" aria-hidden="true">
              <Grip />
            </span>
          )}
          <span className="sortable__n">{place(i)}</span>
          <span className="sortable__text">{item.text}</span>
          {locked ? null : <OrderButtons title={item.text} index={i} count={items.length} onMove={(by) => onChange(move(keys, i, by))} />}
        </li>
      ))}
    </ol>
  )
}

function Grip() {
  return (
    <svg width="12" height="20" viewBox="0 0 12 20" fill="currentColor">
      {[4, 10, 16].map((y) => (
        <g key={y}>
          <circle cx="3" cy={y} r="1.6" />
          <circle cx="9" cy={y} r="1.6" />
        </g>
      ))}
    </svg>
  )
}
