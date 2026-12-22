import { useMemo, useState } from 'react'

import { saveDesignMarks, type DesignCaseDetail, type MarkResult } from '../../api'
import { CONCEPT_KIND_HINTS, CONCEPT_KIND_LABELS, conceptTexts, parseStory, type ConceptKind } from '../../lib/design'

interface Props {
  designCase: DesignCaseDetail
  onChecked: (marks: Record<string, string>, feedback: MarkResult) => void
  onNext: () => void
}

// Step 1: read the story and classify each underlined stretch. Checking
// reveals, right in the text, which ones were classified acceptably.
export function StoryStep({ designCase, onChecked, onNext }: Props) {
  const paragraphs = useMemo(() => parseStory(designCase.context), [designCase.context])
  const texts = useMemo(() => conceptTexts(designCase.context), [designCase.context])
  const kinds = designCase.kinds as ConceptKind[]

  const [marks, setMarks] = useState<Record<string, string>>(designCase.marks)
  const [feedback, setFeedback] = useState<MarkResult | null>(designCase.feedback)
  const [active, setActive] = useState<string>(
    () => (designCase.concepts.find((c) => !designCase.marks[c.key]) ?? designCase.concepts[0])?.key ?? '',
  )
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const verdict = new Map(feedback?.items.map((item) => [item.key, item]) ?? [])
  const markedCount = Object.keys(marks).length
  const total = designCase.concepts.length
  const allMarked = markedCount === total

  function choose(kind: ConceptKind) {
    setMarks((current) => ({ ...current, [active]: kind }))
    // Changing an answer hides the old verdict for that word until the next check.
    setFeedback((current) => current && { ...current, items: current.items.filter((i) => i.key !== active) })
    const order = designCase.concepts.map((c) => c.key)
    const open = (key: string) => key !== active && !marks[key]
    const next = order.slice(order.indexOf(active) + 1).find(open) ?? order.find(open)
    if (next) setActive(next)
  }

  async function check() {
    setSaving(true)
    setError(null)
    try {
      const result = await saveDesignMarks(designCase.slug, marks)
      setFeedback(result)
      onChecked(marks, result)
      // Start on the first one to rethink.
      const wrong = result.items.find((item) => !item.correct)
      if (wrong) setActive(wrong.key)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível conferir agora.')
    } finally {
      setSaving(false)
    }
  }

  const activeVerdict = verdict.get(active)
  const checked = feedback !== null && feedback.items.length === total
  const left = total - markedCount

  return (
    <div className="story-step">
      <article className="story" aria-label="Caso">
        {paragraphs.map((segments, p) => (
          <p key={p}>
            {segments.map((segment, i) => {
              if (segment.type === 'text') return <span key={i}>{segment.text}</span>
              const chosen = marks[segment.key] as ConceptKind | undefined
              const v = verdict.get(segment.key)
              const state = v ? (v.correct ? 'is-right' : 'is-wrong') : chosen ? 'is-marked' : ''
              // A span, not a <button>: buttons render as inline blocks and
              // break long stretches of the story into centered chunks.
              return (
                <span
                  key={i}
                  role="button"
                  tabIndex={0}
                  className={`story__concept ${state} ${active === segment.key ? 'is-active' : ''}`}
                  aria-pressed={active === segment.key}
                  aria-label={`${segment.text}${chosen ? `, ${CONCEPT_KIND_LABELS[chosen]}${v ? (v.correct ? ', certo' : ', errado') : ''}` : ', sem classificação'}`}
                  onClick={() => setActive(segment.key)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      setActive(segment.key)
                    }
                  }}
                >
                  {segment.text}
                </span>
              )
            })}
          </p>
        ))}
      </article>

      <aside className="kind-picker">
        <div>
          <p className="muted">No sistema, isto é</p>
          <h2 className="kind-picker__word">{texts[active]}</h2>
        </div>
        <div className="kind-picker__options" role="group" aria-label="Classificação">
          {kinds.map((kind) => (
            <button key={kind} type="button" className="kind-option" aria-pressed={marks[active] === kind} onClick={() => choose(kind)}>
              <strong>{CONCEPT_KIND_LABELS[kind]}</strong>
              <span>{CONCEPT_KIND_HINTS[kind]}</span>
            </button>
          ))}
        </div>
        {activeVerdict ? (
          <p className="kind-picker__why" aria-live="polite">
            <strong className={activeVerdict.correct ? 'tone--pass' : 'tone--fail'}>
              {activeVerdict.correct
                ? 'Certo.'
                : `Aqui cabia melhor ${activeVerdict.accept.map((k) => CONCEPT_KIND_LABELS[k as ConceptKind]).join(' ou ')}.`}
            </strong>{' '}
            {activeVerdict.why}
          </p>
        ) : null}
        <p className="muted" aria-live="polite">
          {checked && feedback
            ? `${feedback.correct} de ${total} certos. Toque num trecho para ver o porquê.`
            : left > 0
              ? `${left === 1 ? 'Falta 1 trecho' : `Faltam ${left} trechos`}.`
              : 'Tudo classificado.'}
        </p>
        {checked ? (
          <button type="button" className="btn btn--primary" onClick={onNext}>
            Montar as classes
          </button>
        ) : allMarked ? (
          <button type="button" className="btn btn--primary" disabled={saving} onClick={() => void check()}>
            {saving ? 'Conferindo…' : 'Conferir'}
          </button>
        ) : null}
        {error ? <p className="design-error">{error}</p> : null}
      </aside>
    </div>
  )
}
