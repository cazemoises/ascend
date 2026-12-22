import { useEffect, useRef, useState } from 'react'

import { answerDesign, resetDesignStep, type DesignCaseDetail, type DesignExercise } from '../../api'
import { firstTry, PIECE_KIND_LABELS } from '../../lib/design'
import { ClassBoard } from './ClassBoard'
import { StepProgress } from './StepProgress'
import { StoryRecall } from './StoryRecall'

interface Props {
  designCase: DesignCaseDetail
  onChange: (exercise: DesignExercise) => void
  onNext: () => void
}

// Step 2: one piece at a time, the student picks the class it belongs to.
// A right answer drops it in the diagram; a wrong one gives a hint.
export function BuildStep({ designCase, onChange, onNext }: Props) {
  const { exercise } = designCase
  const pending = exercise.pieces.find((p) => !p.class)
  // The piece just solved stays on screen, with its why, until "Próxima".
  const [settled, setSettled] = useState<string | null>(null)
  const [miss, setMiss] = useState<{ classes: string[]; hint: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const nextRef = useRef<HTMLButtonElement>(null)

  const piece = exercise.pieces.find((p) => p.key === settled) ?? pending
  const doneCount = exercise.pieces.filter((p) => p.class).length
  const total = exercise.pieces.length

  useEffect(() => {
    if (settled) nextRef.current?.focus({ preventScroll: true })
  }, [settled])

  async function pick(classKey: string) {
    if (!piece || settled || busy) return
    setBusy(true)
    setError(null)
    try {
      const verdict = await answerDesign(designCase.slug, 'montar', piece.key, classKey)
      onChange({
        ...exercise,
        pieces: exercise.pieces.map((p) => {
          if (p.key !== piece.key) return p
          return verdict.correct ? { ...p, class: classKey, why: verdict.text } : { ...p, misses: p.misses + 1 }
        }),
      })
      if (verdict.correct) {
        setSettled(piece.key)
        setMiss(null)
      } else {
        setMiss((m) => ({ classes: [...(m?.classes ?? []), classKey], hint: verdict.text }))
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível conferir agora.')
    } finally {
      setBusy(false)
    }
  }

  async function redo() {
    setError(null)
    try {
      await resetDesignStep(designCase.slug, 'montar')
      setSettled(null)
      setMiss(null)
      onChange({ ...exercise, pieces: exercise.pieces.map((p) => ({ ...p, class: undefined, why: undefined, misses: 0 })) })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível recomeçar agora.')
    }
  }

  if (!piece) {
    const clean = firstTry(exercise.pieces)
    return (
      <div className="guided">
        <div className="guided__done">
          <h2>Classes montadas</h2>
          <p>
            Este é o gabarito do caso. Você acertou {clean} de {total} de primeira.
          </p>
          <div className="guided__actions">
            <button type="button" className="btn btn--primary" onClick={onNext}>
              Proteger as regras
            </button>
            <button type="button" className="btn btn--quiet" onClick={() => void redo()}>
              Refazer esta etapa
            </button>
          </div>
          {error ? <p className="design-error">{error}</p> : null}
        </div>
        <ClassBoard exercise={exercise} withOut />
        <details className="whys">
          <summary>Por que cada peça ficou onde ficou</summary>
          <dl>
            {exercise.pieces.map((p) => (
              <div key={p.key}>
                <dt>
                  <code>{p.label}</code>
                </dt>
                <dd>{p.why}</dd>
              </div>
            ))}
          </dl>
        </details>
      </div>
    )
  }

  return (
    <div className="guided">
      <div className="guided__ask">
        <StepProgress noun="Peça" done={settled ? doneCount - 1 : doneCount} total={total} />
        <h2>
          Em qual classe fica <code>{piece.label}</code>?
        </h2>
        <div aria-live="polite">
          {settled ? (
            <p>
              <strong className="tone--pass">Certo.</strong> {piece.why}
            </p>
          ) : miss ? (
            <p>
              <strong className="tone--fail">Ainda não.</strong> {miss.hint}
            </p>
          ) : (
            <p className="muted">{PIECE_KIND_LABELS[piece.part].hint} Clique na classe.</p>
          )}
        </div>
        {settled ? (
          <button ref={nextRef} type="button" className="btn btn--primary" onClick={() => setSettled(null)}>
            {pending ? 'Próxima peça' : 'Ver o resultado'}
          </button>
        ) : null}
        {error ? <p className="design-error">{error}</p> : null}
      </div>
      <ClassBoard
        exercise={exercise}
        withOut
        onPick={settled ? undefined : (key) => void pick(key)}
        wrong={miss?.classes}
        justPlaced={settled ?? undefined}
      />
      <StoryRecall context={designCase.context} />
    </div>
  )
}
