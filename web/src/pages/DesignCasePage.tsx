import { useEffect, useState } from 'react'
import { BackLink } from '../components/BackLink'
import { ErrorState } from '../components/ErrorState'
import { usePageTitle } from '../lib/usePageTitle'
import { returnPath } from '../lib/courses'
import { useParams, useSearchParams } from 'react-router-dom'

import { getDesignCase, type DesignCaseDetail, type DesignExercise } from '../api'
import { BuildStep } from '../components/design/BuildStep'
import { CodeStep } from '../components/design/CodeStep'
import { GuardStep } from '../components/design/GuardStep'
import { StoryStep } from '../components/design/StoryStep'
import { STEP_LABELS, stepsDone, type StepKey } from '../lib/design'
import '../components/design/design.css'

const STEPS = Object.keys(STEP_LABELS) as StepKey[]

export function DesignCasePage() {
  const { slug = '' } = useParams<{ slug: string }>()
  const [params, setParams] = useSearchParams()
  const [designCase, setDesignCase] = useState<DesignCaseDetail | null>(null)
  usePageTitle(designCase?.title)
  const [error, setError] = useState<string | null>(null)

  const requested = params.get('etapa') as StepKey | null
  const step: StepKey = requested && STEPS.includes(requested) ? requested : 'ler'
  const lesson = returnPath(params)
  const back = lesson ? <BackLink to={lesson}>Voltar à aula</BackLink> : <BackLink to="/design">Casos de design</BackLink>
  const goTo = (next: StepKey) => setParams((p) => {
      p.set('etapa', next)
      return p
    })

  // Answers update the page in place; what's done follows from them.
  function setExercise(exercise: DesignExercise) {
    setDesignCase((current) => current && {
      ...current,
      exercise,
      progress: {
        ...current.progress,
        built: exercise.pieces.every((p) => p.class),
        guarded: exercise.decisions.every((d) => d.answer),
      },
    })
  }

  useEffect(() => {
    let active = true
    getDesignCase(slug)
      .then((data) => active && setDesignCase(data))
      .catch((err) => active && setError(err instanceof Error ? err.message : 'Falha ao carregar o caso'))
    return () => {
      active = false
    }
  }, [slug])

  if (error) {
    return (
      <main className="page-shell design-page">
        {back}
        <ErrorState title="Não consegui abrir o caso" message={error} />
      </main>
    )
  }
  if (!designCase) {
    return (
      <main className="page-shell design-page">
        <p className="muted">Carregando caso…</p>
      </main>
    )
  }

  const done = stepsDone(designCase.progress)

  return (
    <main className="page-shell design-page">
      {back}
      <header className="page-head">
        <h1>{designCase.title}</h1>
      </header>

      <nav className="stepper" aria-label="Etapas do caso">
        <ol>
          {STEPS.map((key, i) => (
            <li key={key}>
              <button
                type="button"
                className={`stepper__step ${step === key ? 'is-current' : ''} ${done[key] ? 'is-done' : ''}`}
                aria-current={step === key ? 'step' : undefined}
                onClick={() => goTo(key)}
              >
                {i + 1}. {STEP_LABELS[key]}
                {done[key] ? ', feito' : ''}
              </button>
            </li>
          ))}
        </ol>
      </nav>

      <section className="step-panel" key={step}>
        {step === 'ler' ? (
          <StoryStep
            designCase={designCase}
            onChecked={(marks, feedback) =>
              setDesignCase({ ...designCase, marks, feedback, progress: { ...designCase.progress, marked: true } })
            }
            onNext={() => goTo('montar')}
          />
        ) : null}
        {step === 'montar' ? (
          <BuildStep designCase={designCase} onChange={setExercise} onNext={() => goTo('proteger')} />
        ) : null}
        {step === 'proteger' ? (
          <GuardStep designCase={designCase} onChange={setExercise} onNext={() => goTo('codar')} />
        ) : null}
        {step === 'codar' ? <CodeStep designCase={designCase} onGoToBuild={() => goTo('montar')} /> : null}
      </section>
    </main>
  )
}
