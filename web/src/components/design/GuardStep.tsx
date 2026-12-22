import { useEffect, useRef, useState } from 'react'

import { answerDesign, resetDesignStep, type DesignCaseDetail, type DesignExercise } from '../../api'
import { firstTry } from '../../lib/design'
import { StepProgress } from './StepProgress'
import { StoryRecall } from './StoryRecall'

interface Props {
  designCase: DesignCaseDetail
  onChange: (exercise: DesignExercise) => void
  onNext: () => void
}

// Step 3: one rule at a time, the student picks the code that keeps it.
// Every option answers with what would happen if it were used.
export function GuardStep({ designCase, onChange, onNext }: Props) {
  const { exercise } = designCase
  const pending = exercise.decisions.find((d) => !d.answer)
  const [settled, setSettled] = useState<string | null>(null)
  const [misses, setMisses] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const nextRef = useRef<HTMLButtonElement>(null)

  const decision = exercise.decisions.find((d) => d.rule === settled) ?? pending
  const doneCount = exercise.decisions.filter((d) => d.answer).length
  const total = exercise.decisions.length
  const ruleText = (key: string) => designCase.rules.find((r) => r.key === key)?.text ?? ''

  useEffect(() => {
    if (settled) nextRef.current?.focus({ preventScroll: true })
  }, [settled])

  async function pick(option: string) {
    if (!decision || settled || busy) return
    setBusy(true)
    setError(null)
    try {
      const verdict = await answerDesign(designCase.slug, 'proteger', decision.rule, option)
      onChange({
        ...exercise,
        decisions: exercise.decisions.map((d) => {
          if (d.rule !== decision.rule) return d
          return verdict.correct ? { ...d, answer: option, why: verdict.text } : { ...d, misses: d.misses + 1 }
        }),
      })
      if (verdict.correct) setSettled(decision.rule)
      else setMisses((m) => ({ ...m, [option]: verdict.text }))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível conferir agora.')
    } finally {
      setBusy(false)
    }
  }

  function advance() {
    setSettled(null)
    setMisses({})
  }

  async function redo() {
    setError(null)
    try {
      await resetDesignStep(designCase.slug, 'proteger')
      advance()
      onChange({ ...exercise, decisions: exercise.decisions.map((d) => ({ ...d, answer: undefined, why: undefined, misses: 0 })) })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível recomeçar agora.')
    }
  }

  if (!decision) {
    return (
      <div className="guided">
        <div className="guided__done">
          <h2>Regras protegidas</h2>
          <p>
            Este é o gabarito do caso. Você acertou {firstTry(exercise.decisions)} de {total} de primeira.
          </p>
          <div className="guided__actions">
            <button type="button" className="btn btn--primary" onClick={onNext}>
              Escrever o código
            </button>
            <button type="button" className="btn btn--quiet" onClick={() => void redo()}>
              Refazer esta etapa
            </button>
          </div>
          {error ? <p className="design-error">{error}</p> : null}
        </div>
        <ol className="kept-rules">
          {exercise.decisions.map((d) => {
            const right = d.options.find((o) => o.key === d.answer)
            return (
              <li key={d.rule}>
                <h3>{ruleText(d.rule)}</h3>
                <p>{d.why}</p>
                {right?.code ? <pre>{right.code}</pre> : null}
              </li>
            )
          })}
        </ol>
      </div>
    )
  }

  return (
    <div className="guided">
      <div className="guided__ask guided__ask--rule">
        <StepProgress noun="Regra" done={settled ? doneCount - 1 : doneCount} total={total} />
        <p className="guided__rule">{ruleText(decision.rule)}</p>
        <h2>{decision.question}</h2>
      </div>
      <div className="options" aria-live="polite">
        {decision.options.map((o) => {
          const right = settled !== null && o.key === decision.answer
          const wrongWhy = misses[o.key]
          return (
            <button
              key={o.key}
              type="button"
              className={`option ${right ? 'is-right' : ''} ${wrongWhy ? 'is-wrong' : ''}`}
              disabled={settled !== null || Boolean(wrongWhy)}
              onClick={() => void pick(o.key)}
            >
              <strong>{o.text}</strong>
              {o.code ? <code>{o.code}</code> : null}
              {right ? (
                <span className="option__why">
                  <b className="tone--pass">Certo.</b> {decision.why}
                </span>
              ) : wrongWhy ? (
                <span className="option__why">
                  <b className="tone--fail">Assim não.</b> {wrongWhy}
                </span>
              ) : null}
            </button>
          )
        })}
      </div>
      {settled ? (
        <button ref={nextRef} type="button" className="btn btn--primary guided__next" onClick={advance}>
          {pending ? 'Próxima regra' : 'Ver o resultado'}
        </button>
      ) : null}
      {error ? <p className="design-error">{error}</p> : null}
      <StoryRecall context={designCase.context} />
    </div>
  )
}
