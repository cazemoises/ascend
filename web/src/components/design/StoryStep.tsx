import { useMemo, useState } from 'react'

import { saveDesignMarks, type DesignCaseDetail, type MarkResult } from '../../api'
import { CONCEPT_KIND_HINTS, CONCEPT_KIND_LABELS, conceptTexts, parseStory, type ConceptKind } from '../../lib/design'

interface Props {
  designCase: DesignCaseDetail
  onChecked: (marks: Record<string, string>, feedback: MarkResult) => void
}

// Step 1: read the story and classify each underlined stretch. Checking
// reveals, right in the text, which ones were classified acceptably.
export function StoryStep({ designCase, onChecked }: Props) {
  const paragraphs = useMemo(() => parseStory(designCase.context), [designCase.context])
  const texts = useMemo(() => conceptTexts(designCase.context), [designCase.context])
  const kinds = designCase.kinds as ConceptKind[]

  const [marks, setMarks] = useState<Record<string, string>>(designCase.marks)
  const [feedback, setFeedback] = useState<MarkResult | null>(designCase.feedback)
  const [active, setActive] = useState<string | null>(designCase.concepts[0]?.key ?? null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const verdict = new Map(feedback?.items.map((item) => [item.key, item]) ?? [])
  const markedCount = Object.keys(marks).length
  const total = designCase.concepts.length
  const allMarked = markedCount === total

  function choose(kind: ConceptKind) {
    if (!active) return
    setMarks((current) => ({ ...current, [active]: kind }))
    // Changing an answer hides the old verdict for that word until the next check.
    setFeedback((current) => current && { ...current, items: current.items.filter((i) => i.key !== active) })
    const order = designCase.concepts.map((c) => c.key)
    const next = order.slice(order.indexOf(active) + 1).find((key) => !marks[key])
    setActive(next ?? null)
  }

  async function check() {
    setSaving(true)
    setError(null)
    try {
      const result = await saveDesignMarks(designCase.slug, marks)
      setFeedback(result)
      onChecked(marks, result)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível conferir agora.')
    } finally {
      setSaving(false)
    }
  }

  const wrongFirst = feedback ? [...feedback.items].sort((a, b) => Number(a.correct) - Number(b.correct)) : []

  return (
    <div className="story-step">
      <p className="design-lead">
        Leia o caso e classifique cada trecho sublinhado. Não existe pegadinha de vocabulário: pense no papel que a coisa
        tem no sistema.
      </p>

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
                  aria-label={`${segment.text}${chosen ? `, marcado como ${CONCEPT_KIND_LABELS[chosen]}` : ', sem classificação'}`}
                  onClick={() => setActive(segment.key)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      setActive(segment.key)
                    }
                  }}
                >
                  {segment.text}
                  {chosen ? <span className="story__tag">{CONCEPT_KIND_LABELS[chosen]}</span> : null}
                </span>
              )
            })}
          </p>
        ))}
      </article>

      <div className="kind-picker" aria-live="polite">
        {active ? (
          <>
            <p className="kind-picker__prompt">
              <span className="kind-picker__word">{texts[active]}</span> é…
            </p>
            <div className="kind-picker__options">
              {kinds.map((kind) => (
                <button
                  key={kind}
                  type="button"
                  className={marks[active] === kind ? 'kind-option is-chosen' : 'kind-option'}
                  onClick={() => choose(kind)}
                >
                  <span className="kind-option__label">{CONCEPT_KIND_LABELS[kind]}</span>
                  <span className="kind-option__hint">{CONCEPT_KIND_HINTS[kind]}</span>
                </button>
              ))}
            </div>
          </>
        ) : (
          <p className="kind-picker__prompt">Toque num trecho sublinhado para classificá-lo.</p>
        )}
      </div>

      <div className="step-actions">
        <p className="step-actions__status">
          {allMarked ? 'Todos os trechos classificados.' : `${markedCount} de ${total} trechos classificados. Classifique todos para conferir.`}
          {feedback && feedback.items.length === total ? ` Última conferência: ${feedback.correct} de ${total} certos.` : ''}
        </p>
        <button type="button" className="design-btn design-btn--primary" disabled={!allMarked || saving} onClick={() => void check()}>
          {saving ? 'Conferindo…' : 'Conferir classificação'}
        </button>
      </div>
      {error ? <p className="design-error">{error}</p> : null}

      {feedback ? (
        <section className="explanations" aria-label="Por que cada classificação">
          <h3>Por que cada trecho é o que é</h3>
          <ul>
            {wrongFirst.map((item) => (
              <li key={item.key} className={item.correct ? 'is-right' : 'is-wrong'}>
                <p className="explanations__head">
                  <strong>{texts[item.key]}</strong>
                  <span>
                    {item.correct
                      ? CONCEPT_KIND_LABELS[item.chosen as ConceptKind]
                      : `${item.chosen ? `você marcou ${CONCEPT_KIND_LABELS[item.chosen as ConceptKind]}; ` : 'sem marcação; '}esperado: ${item.accept.map((k) => CONCEPT_KIND_LABELS[k as ConceptKind]).join(' ou ')}`}
                  </span>
                </p>
                <p className="explanations__why">{item.why}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  )
}
