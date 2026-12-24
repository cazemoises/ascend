import { useEffect, useRef, useState } from 'react'

import { answerQuiz, type QuizQuestion } from '../api'
import { IconCheck } from './icons'
import { SortableList } from './SortableList'

interface Props {
  slug: string
  lessonId: string
  quiz: QuizQuestion[]
  onChange: (quiz: QuizQuestion[]) => void
}

// What the student did in one question and hasn't been accepted yet.
interface Try {
  // Marked or rearranged, not sent.
  draft?: string[]
  // Refused picks of a choice.
  misses: string[]
  // Why the last answer was refused; gone once the student changes it.
  hint?: string
}

const NOTHING: Try = { misses: [] }

// The lesson's own questions, one at a time in a single box. Marking an option
// or moving a row sends nothing: only Confirmar does.
export function LessonQuiz({ slug, lessonId, quiz, onChange }: Props) {
  const [tries, setTries] = useState<Record<string, Try>>({})
  const [at, setAt] = useState(() => Math.max(0, quiz.findIndex((q) => !q.solved)))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const title = useRef<HTMLHeadingElement>(null)
  const moved = useRef(false)

  const q = quiz[at] ?? quiz[0]
  const state = tries[q.key] ?? NOTHING
  const next = [...quiz.slice(at + 1), ...quiz.slice(0, at)].find((x) => !x.solved)
  const done = quiz.every((x) => x.solved)

  // Whoever uses the keyboard goes on from the new question.
  useEffect(() => {
    if (moved.current) title.current?.focus({ preventScroll: true })
  }, [at])

  function change(patch: Partial<Try>) {
    setTries((all) => ({ ...all, [q.key]: { ...NOTHING, ...all[q.key], ...patch } }))
  }

  function open(index: number) {
    moved.current = true
    setError(null)
    setAt(index)
  }

  async function confirm() {
    const { draft } = state
    if (!draft || busy) return
    setBusy(true)
    setError(null)
    try {
      const verdict = await answerQuiz(slug, lessonId, q.key, draft)
      if (verdict.correct) {
        change({ draft: undefined, hint: undefined })
        onChange(quiz.map((x) => (x.key === q.key ? { ...x, solved: true, answer: draft, why: verdict.text } : x)))
      } else if (q.type === 'choice') change({ draft: undefined, hint: verdict.text, misses: [...state.misses, draft[0]] })
      // The rows stay where the student left them; moving one allows a new try.
      else change({ hint: verdict.text })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não consegui conferir agora.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="quiz" aria-labelledby="quiz-title">
      <header className="quiz__head">
        <h2 id="quiz-title">Exercício</h2>
        <ol className="quiz__steps" aria-label={done ? 'Perguntas, todas certas' : 'Perguntas'}>
          {quiz.map((x, i) => (
            <li key={x.key}>
              <button
                type="button"
                className={x.solved ? 'is-solved' : ''}
                aria-current={i === at ? 'step' : undefined}
                aria-label={`Pergunta ${i + 1}${x.solved ? ', certa' : ''}`}
                disabled={busy}
                onClick={() => open(i)}
              >
                {x.solved ? <IconCheck /> : i + 1}
              </button>
            </li>
          ))}
        </ol>
      </header>

      {/* All of them share one cell, so the box has the height of the tallest
          and the button never moves. */}
      <div className="quiz__body">
        {quiz.map((x, i) => (
          <div key={x.key} className="quiz__question" inert={i !== at}>
            <h3 id={`quiz-${x.key}`} ref={i === at ? title : undefined} tabIndex={-1}>
              {x.prompt.replaceAll('R$ ', 'R$\u00a0')}
            </h3>
            <Answer question={x} state={tries[x.key] ?? NOTHING} onMark={(draft) => { setError(null); change({ draft, hint: undefined }) }} />
          </div>
        ))}
      </div>

      <footer className={`quiz__foot ${q.solved ? 'is-right' : state.hint ? 'is-wrong' : ''}`}>
        <p role="status">
          {error ? (
            <span className="tone--fail">{error}</span>
          ) : q.solved ? (
            <>
              <b className="tone--pass">Certo.</b> {q.why}
            </>
          ) : state.hint ? (
            <>
              <b className="tone--fail">Ainda não.</b> {state.hint}
            </>
          ) : null}
        </p>
        {!q.solved ? (
          <button type="button" className="btn btn--primary" disabled={!state.draft || Boolean(state.hint) || busy} onClick={() => void confirm()}>
            Confirmar
          </button>
        ) : next ? (
          <button type="button" className="btn btn--primary" onClick={() => open(quiz.indexOf(next))}>
            Continuar
          </button>
        ) : null}
      </footer>
    </section>
  )
}

function Answer({ question: q, state, onMark }: { question: QuizQuestion; state: Try; onMark: (draft: string[]) => void }) {
  if (q.type === 'order') {
    const order = state.draft ?? q.answer ?? q.pieces.map((p) => p.key)
    return <SortableList items={order.flatMap((key) => q.pieces.filter((p) => p.key === key))} locked={q.solved} onChange={onMark} />
  }
  return (
    <div className="quiz__options" role="radiogroup" aria-labelledby={`quiz-${q.key}`}>
      {q.pieces.map((p) => {
        const right = q.solved && q.answer?.[0] === p.key
        const wrong = state.misses.includes(p.key)
        return (
          <label key={p.key} className={right ? 'is-right' : wrong ? 'is-wrong' : ''}>
            <input
              type="radio"
              name={`quiz-${q.key}`}
              checked={right || state.draft?.[0] === p.key}
              disabled={q.solved || wrong}
              onChange={() => onMark([p.key])}
            />
            <span>{p.text}</span>
          </label>
        )
      })}
    </div>
  )
}
