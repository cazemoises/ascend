import { useState } from 'react'

import { answerQuiz, type QuizQuestion } from '../api'
import { move } from '../lib/courses'
import { OrderButtons } from '../pages/CourseEditPage'
import { IconCheck } from './icons'

interface Props {
  slug: string
  lessonId: string
  quiz: QuizQuestion[]
  onChange: (quiz: QuizQuestion[]) => void
}

// The lesson's own questions, answered right on the page.
export function LessonQuiz({ slug, lessonId, quiz, onChange }: Props) {
  const solved = quiz.filter((q) => q.solved).length
  return (
    <section>
      <div className="quiz__head">
        <h2 className="course-h2">Exercício desta aula</h2>
        <p className={solved === quiz.length ? 'tone--pass' : ''} role="status">
          {solved === quiz.length ? 'Tudo certo' : `${solved} de ${quiz.length} certas`}
        </p>
      </div>
      <ol className="quiz">
        {quiz.map((q) => (
          <Question
            key={q.key}
            question={q}
            answer={(a) => answerQuiz(slug, lessonId, q.key, a)}
            onSolved={(answer, why) => onChange(quiz.map((x) => (x.key === q.key ? { ...x, solved: true, answer, why } : x)))}
          />
        ))}
      </ol>
    </section>
  )
}

interface QuestionProps {
  question: QuizQuestion
  answer: (answer: string[]) => Promise<{ correct: boolean; text: string }>
  onSolved: (answer: string[], why: string) => void
}

function Question({ question: q, answer, onSolved }: QuestionProps) {
  const [order, setOrder] = useState(() => q.answer ?? q.pieces.map((p) => p.key))
  // Wrong picks of a choice, each with its reason; or the hint for an order.
  const [misses, setMisses] = useState<Record<string, string>>({})
  const [hint, setHint] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function send(tried: string[]) {
    if (busy || q.solved) return
    setBusy(true)
    setError(null)
    try {
      const verdict = await answer(tried)
      if (verdict.correct) {
        setHint(null)
        onSolved(tried, verdict.text)
      } else if (q.type === 'choice') setMisses((m) => ({ ...m, [tried[0]]: verdict.text }))
      else setHint(verdict.text)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não consegui conferir agora.')
    } finally {
      setBusy(false)
    }
  }

  function step(index: number, by: -1 | 1) {
    setHint(null)
    setOrder((o) => move(o, index, by))
  }

  const text = (key: string) => q.pieces.find((p) => p.key === key)?.text ?? ''

  return (
    <li className="quiz__question">
      <h3>{q.prompt}</h3>
      {q.type === 'order' ? (
        <>
          <ol className={`quiz__order ${q.solved ? 'is-right' : ''}`}>
            {order.map((key, i) => (
              <li key={key}>
                <span className="quiz__n">{i + 1}</span>
                <span>{text(key)}</span>
                {q.solved ? null : <OrderButtons title={text(key)} index={i} count={order.length} onMove={(by) => step(i, by)} />}
              </li>
            ))}
          </ol>
          {q.solved ? null : (
            <button type="button" className="btn" disabled={busy} onClick={() => void send(order)}>
              Conferir a ordem
            </button>
          )}
        </>
      ) : (
        <div className="quiz__options">
          {q.pieces.map((p) => {
            const right = q.solved && q.answer?.[0] === p.key
            const miss = misses[p.key]
            return (
              <button
                key={p.key}
                type="button"
                className={right ? 'is-right' : miss ? 'is-wrong' : ''}
                disabled={q.solved || Boolean(miss)}
                onClick={() => void send([p.key])}
              >
                <strong>{p.text}</strong>
                {miss ? <span>{miss}</span> : null}
              </button>
            )
          })}
        </div>
      )}
      <div aria-live="polite">
        {q.solved ? (
          <p className="quiz__why">
            <IconCheck />
            <span>
              <b className="tone--pass">Certo.</b> {q.why}
            </span>
          </p>
        ) : hint ? (
          <p className="quiz__why">
            <span>
              <b className="tone--fail">Ainda não.</b> {hint}
            </span>
          </p>
        ) : null}
        {error ? <p className="status-error">{error}</p> : null}
      </div>
    </li>
  )
}
