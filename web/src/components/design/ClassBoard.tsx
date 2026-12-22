import type { CSSProperties } from 'react'

import { OUT_OF_MODEL, PIECE_KIND_LABELS, piecesIn } from '../../lib/design'
import type { DesignExercise } from '../../api'

interface Props {
  exercise: DesignExercise
  // With onPick every class becomes an answer to "where does this go?".
  onPick?: (classKey: string) => void
  wrong?: string[]
  justPlaced?: string
  // Whether to show the pieces that stay out of the model.
  withOut?: boolean
}

// The case's classes, filled in as the student gets each piece right.
export function ClassBoard({ exercise, onPick, wrong = [], justPlaced, withOut = false }: Props) {
  const out = { key: OUT_OF_MODEL, name: 'Fora do modelo', kind: '', about: 'O sistema não precisa disso agora' }
  const boxes = withOut ? [...exercise.classes, out] : exercise.classes

  return (
    <div className="board" style={{ '--classes': exercise.classes.length } as CSSProperties}>
      {boxes.map((box) => {
        const pieces = piecesIn(exercise, box.key)
        const isWrong = wrong.includes(box.key)
        const body = (
          <>
            <span className="board__head">
              <strong>{box.name}</strong>
              <span>{box.about}</span>
            </span>
            {(['dado', 'acao'] as const).map((part) => {
              const items = pieces.filter((p) => p.part === part)
              if (items.length === 0) return null
              return (
                <span className="board__part" key={part}>
                  <span className="board__label">{PIECE_KIND_LABELS[part].group}</span>
                  {items.map((p) => (
                    <code key={p.key} className={p.key === justPlaced ? 'is-new' : undefined}>
                      {p.label}
                    </code>
                  ))}
                </span>
              )
            })}
            {isWrong ? <span className="board__no">Aqui não</span> : null}
          </>
        )
        const className = `board__box ${box.key === OUT_OF_MODEL ? 'board__box--out' : ''} ${isWrong ? 'is-wrong' : ''}`
        return onPick ? (
          <button key={box.key} type="button" className={className} disabled={isWrong} onClick={() => onPick(box.key)}>
            {body}
          </button>
        ) : (
          <div key={box.key} className={className}>
            {body}
          </div>
        )
      })}
    </div>
  )
}
