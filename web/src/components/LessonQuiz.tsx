import { useRef, useState } from 'react'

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
  // Refused picks of a choice, each with its reason.
  misses: Record<string, string>
  // The hint for a refused order.
  hint?: string
}

const NOTHING: Try = { misses: {} }

// The lesson's own questions. Marking an option or moving a row sends
// nothing: only the button of the bar at the bottom does, for the question
// the student touched last.
export function LessonQuiz({ slug, lessonId, quiz, onChange }: Props) {
  const [tries, setTries] = useState<Record<string, Try>>({})
  const [touched, setTouched] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const questions = useRef<Record<string, HTMLLIElement | null>>({})

  const solved = quiz.filter((q) => q.solved).length
  const done = solved === quiz.length
  const current = quiz.find((q) => q.key === touched) ?? quiz.find((q) => !q.solved) ?? quiz[0]
  const state = tries[current.key] ?? NOTHING

  function change(key: string, patch: Partial<Try>) {
    setTries((all) => ({ ...all, [key]: { ...NOTHING, ...all[key], ...patch } }))
  }

  function mark(q: QuizQuestion, draft: string[]) {
    setTouched(q.key)
    setError(null)
    change(q.key, { draft, hint: undefined })
  }

  async function confirm() {
    const { draft } = state
    if (!draft || busy) return
    const q = current
    setTouched(q.key)
    setBusy(true)
    setError(null)
    try {
      const verdict = await answerQuiz(slug, lessonId, q.key, draft)
      if (verdict.correct) {
        change(q.key, { draft: undefined, hint: undefined })
        onChange(quiz.map((x) => (x.key === q.key ? { ...x, solved: true, answer: draft, why: verdict.text } : x)))
      } else if (q.type === 'choice') change(q.key, { draft: undefined, misses: { ...state.misses, [draft[0]]: verdict.text } })
      // The rows stay where the student left them; moving one allows a new try.
      else change(q.key, { hint: verdict.text })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não consegui conferir agora.')
    } finally {
      setBusy(false)
    }
  }

  function next() {
    const at = quiz.indexOf(current)
    const following = [...quiz.slice(at + 1), ...quiz.slice(0, at)]
    const to = following.find((q) => !q.solved)
    if (!to) return
    setTouched(to.key)
    questions.current[to.key]?.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
    questions.current[to.key]?.focus({ preventScroll: true })
  }

  return (
    <section className="quiz-section">
      <div className="quiz__head">
        <h2 className="course-h2">Exercício desta aula</h2>
        <p className={done ? 'tone--pass' : ''}>{done ? 'Tudo certo' : `${solved} de ${quiz.length} certas`}</p>
      </div>
      <ol className="quiz">
        {quiz.map((q) => (
          <li key={q.key} ref={(el) => { questions.current[q.key] = el }} tabIndex={-1} className="quiz__question">
            <Question question={q} state={tries[q.key] ?? NOTHING} onMark={(draft) => mark(q, draft)} />
          </li>
        ))}
      </ol>
      {done ? null : (
        <div className="quiz-bar">
          <div className="quiz-bar__text" role="status">
            <Status question={current} number={quiz.indexOf(current) + 1} state={state} error={error} />
          </div>
          {current.solved ? (
            <button type="button" className="btn btn--primary" onClick={next}>
              Próxima pergunta
            </button>
          ) : (
            <button type="button" className="btn btn--primary" disabled={!state.draft || Boolean(state.hint) || busy} onClick={() => void confirm()}>
              Confirmar
            </button>
          )}
        </div>
      )}
    </section>
  )
}

function Status({ question: q, number, state, error }: { question: QuizQuestion; number: number; state: Try; error: string | null }) {
  const missed = Boolean(state.hint) || Object.keys(state.misses).length > 0
  let text = q.type === 'order' ? 'Arraste para montar a sequência' : 'Escolha uma resposta'
  if (q.solved) text = 'Resposta certa'
  else if (state.hint) text = 'Mude a sequência e tente de novo'
  else if (state.draft) text = q.type === 'order' ? 'Sequência pronta para conferir' : (q.pieces.find((p) => p.key === state.draft?.[0])?.text ?? '')
  else if (missed) text = 'Escolha outra resposta'
  return (
    <>
      <span>
        Pergunta {number}
        {q.solved ? null : missed && !(state.draft && !state.hint) ? <b className="tone--fail"> Ainda não</b> : null}
      </span>
      {error ? <strong className="tone--fail">{error}</strong> : <strong className={q.solved ? 'tone--pass' : ''}>{text}</strong>}
    </>
  )
}

function Question({ question: q, state, onMark }: { question: QuizQuestion; state: Try; onMark: (draft: string[]) => void }) {
  const order = state.draft ?? q.answer ?? q.pieces.map((p) => p.key)
  return (
    <>
      <h3 id={`quiz-${q.key}`}>{q.prompt}</h3>
      {q.type === 'order' ? (
        <SortableList
          items={order.flatMap((key) => q.pieces.filter((p) => p.key === key))}
          locked={q.solved}
          onChange={onMark}
        />
      ) : (
        <div className="quiz__options" role="radiogroup" aria-labelledby={`quiz-${q.key}`}>
          {q.pieces.map((p) => {
            const right = q.solved && q.answer?.[0] === p.key
            const miss = state.misses[p.key]
            return (
              <label key={p.key} className={right ? 'is-right' : miss ? 'is-wrong' : ''}>
                <input
                  type="radio"
                  name={`quiz-${q.key}`}
                  checked={right || state.draft?.[0] === p.key}
                  disabled={q.solved || Boolean(miss)}
                  onChange={() => onMark([p.key])}
                />
                <span>
                  {p.text}
                  {miss ? <small>{miss}</small> : null}
                </span>
              </label>
            )
          })}
        </div>
      )}
      {q.solved ? (
        <p className="quiz__why">
          <IconCheck />
          <span>
            <b className="tone--pass">Certo.</b> {q.why}
          </span>
        </p>
      ) : state.hint ? (
        <p className="quiz__why" role="alert">
          <span>
            <b className="tone--fail">Ainda não.</b> {state.hint}
          </span>
        </p>
      ) : null}
    </>
  )
}
