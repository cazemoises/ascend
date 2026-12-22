import { useCallback, useEffect, useState } from 'react'
import { BackLink } from '../components/BackLink'
import { ErrorState } from '../components/ErrorState'
import { usePageTitle } from '../lib/usePageTitle'
import { Link, useParams, useSearchParams } from 'react-router-dom'

import { getDesignCase, listDesignCases, type DesignCaseDetail, type DesignProgress } from '../api'
import { useAuth } from '../auth/useAuth'
import { ModelStep } from '../components/design/ModelStep'
import { ReviewStep } from '../components/design/ReviewStep'
import { StoryStep } from '../components/design/StoryStep'
import { STEP_LABELS, stepsDone, type StepKey } from '../lib/design'
import '../components/design/design.css'

const STEPS = Object.keys(STEP_LABELS) as StepKey[]

export function DesignCasePage() {
  const { slug = '' } = useParams<{ slug: string }>()
  const [params, setParams] = useSearchParams()
  const { isTeacher } = useAuth()
  const [designCase, setDesignCase] = useState<DesignCaseDetail | null>(null)
  usePageTitle(designCase?.title)
  const [progress, setProgress] = useState<DesignProgress | null>(null)
  const [error, setError] = useState<string | null>(null)

  const requested = params.get('etapa') as StepKey | null
  const step: StepKey = requested && STEPS.includes(requested) ? requested : 'ler'
  const goTo = (next: StepKey) => setParams({ etapa: next }, { replace: false })

  const refreshProgress = useCallback(() => {
    listDesignCases()
      .then((cases) => setProgress(cases.find((c) => c.slug === slug)?.progress ?? null))
      .catch(() => {})
  }, [slug])

  useEffect(() => {
    let active = true
    getDesignCase(slug)
      .then((data) => active && setDesignCase(data))
      .catch((err) => active && setError(err instanceof Error ? err.message : 'Falha ao carregar o caso'))
    refreshProgress()
    return () => {
      active = false
    }
  }, [slug, refreshProgress])

  if (error) {
    return (
      <main className="page-shell design-page">
        <BackLink to="/design">Casos de design</BackLink>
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

  const done = progress ? stepsDone(progress) : null

  return (
    <main className="page-shell design-page">
      <BackLink to="/design">Casos de design</BackLink>
      <header className="page-head">
        <h1>{designCase.title}</h1>
      </header>

      <nav className="stepper" aria-label="Etapas do caso">
        <ol>
          {STEPS.map((key, i) => (
            <li key={key}>
              <button
                type="button"
                className={`stepper__step ${step === key ? 'is-current' : ''} ${done?.[key] ? 'is-done' : ''}`}
                aria-current={step === key ? 'step' : undefined}
                onClick={() => goTo(key)}
              >
                {i + 1}. {STEP_LABELS[key]}
                {done?.[key] ? ', feito' : ''}
              </button>
            </li>
          ))}
        </ol>
      </nav>

      <section className="step-panel" key={step}>
        {step === 'ler' ? (
          <StoryStep
            designCase={designCase}
            onChecked={(marks, feedback) => {
              setDesignCase({ ...designCase, marks, feedback })
              refreshProgress()
            }}
            onNext={() => goTo('modelar')}
          />
        ) : null}
        {step === 'modelar' ? <ModelStep designCase={designCase} onSubmitted={refreshProgress} /> : null}
        {step === 'provar' ? <CodeStep challengeId={designCase.challenge_id} solved={Boolean(progress?.solved)} /> : null}
        {step === 'revisar' ? (
          <ReviewStep designCase={designCase} isTeacher={isTeacher} onGoToModel={() => goTo('modelar')} onReviewed={refreshProgress} />
        ) : null}
      </section>
    </main>
  )
}

// Step 3: the case's rules as executable tests, through a regular challenge.
function CodeStep({ challengeId, solved }: { challengeId: string | null; solved: boolean }) {
  if (!challengeId) return <p className="design-empty">Este caso ainda não tem desafio de código.</p>
  return (
    <div className="code-step">
      <p className="design-lead">
        Agora o modelo vira Python. Os testes não conferem nomes nem estrutura: eles tentam quebrar as regras do caso,
        como sacar mais do que tem, mudar o saldo por fora ou mexer num pedido já fechado. Se o seu código protege as
        regras, ele passa.
      </p>
      <div className="code-step__card">
        <p className={solved ? 'code-step__status is-done' : 'code-step__status'}>
          {solved ? 'Você já passou em todos os testes deste caso.' : 'Ainda sem uma solução aceita.'}
        </p>
        <Link className="btn btn--primary" to={`/challenges/${challengeId}`}>
          {solved ? 'Abrir o desafio de novo' : 'Abrir o desafio'}
        </Link>
      </div>
    </div>
  )
}
