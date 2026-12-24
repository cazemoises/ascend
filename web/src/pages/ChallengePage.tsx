import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import rehypeHighlight from 'rehype-highlight'

import {
  createSubmission,
  DIFFICULTY_LABELS,
  getChallenge,
  getChallengeStats,
  getLastSubmission,
  getSubmission,
  listChallengeSubmissions,
  type Challenge,
  type ChallengeStats,
  type Submission,
  type SubmissionLanguage,
  type SubmissionSummary,
} from '../api'
import { useAuth } from '../auth/useAuth'
import { BackLink } from '../components/BackLink'
import { SampleIO } from '../components/SampleIO'
import { usePageTitle } from '../lib/usePageTitle'
import { returnPath } from '../lib/courses'
import { ChallengeInsights } from '../components/ChallengeInsights'
import { ConfirmButton } from '../components/ConfirmButton'
import { clearDraft, isNewer, readDraft, writeDraft } from '../lib/drafts'
import { TOUCH } from '../lib/touchKeys'
import { FILE_NAMES, LANGUAGES, templateFor } from '../lib/starter'
import { AcceptedNext } from '../components/AcceptedNext'
import { ErrorState } from '../components/ErrorState'
import { Verdict } from '../components/Verdict'
import { playAcceptedChime } from '../lib/sound'

// The editor is the heaviest part of the site. The statement shows without
// waiting for it.
const TouchEditor = lazy(() => import('../components/TouchEditor').then((m) => ({ default: m.TouchEditor })))
const CodeEditor = lazy(() => import('../components/CodeEditor').then((m) => ({ default: m.CodeEditor })))

// Keyed by challenge: the "Resolver X" link after passing goes from one
// challenge to another, and each one starts with a clean workspace.
export function ChallengePage() {
  const { id } = useParams<{ id: string }>()
  return id ? <Workspace key={id} id={id} /> : <Navigate to="/desafios" replace />
}

function Workspace({ id }: { id: string }) {
  const { user, role } = useAuth()
  const [params] = useSearchParams()
  const lesson = returnPath(params)
  const back = lesson ? <BackLink to={lesson}>Voltar à aula</BackLink> : <BackLink to="/desafios">Desafios</BackLink>

  const [challenge, setChallenge] = useState<Challenge | null>(null)
  usePageTitle(challenge?.title)

  // Opened by id: an old link, or a list that only knows the id.
  const navigate = useNavigate()
  const { search } = useLocation()
  useEffect(() => {
    if (challenge && challenge.slug !== id) navigate(`/desafios/${challenge.slug}${search}`, { replace: true })
  }, [challenge, id, search, navigate])
  const [language, setLanguage] = useState<SubmissionLanguage>('python')
  // One entry per language, so changing language never mixes their edits.
  const [codeByLanguage, setCodeByLanguage] = useState<Partial<Record<SubmissionLanguage, string>>>({})
  const [loading, setLoading] = useState<boolean>(true)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState<boolean>(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [submissions, setSubmissions] = useState<SubmissionSummary[]>([])
  const [stats, setStats] = useState<ChallengeStats | null>(null)

  useEffect(() => {
    let active = true

    async function loadChallenge() {
      try {
        setLoading(true)
        setError(null)
        const data = await getChallenge(id)
        if (active) {
          setChallenge(data)
          setLanguage(data.language ?? 'python')
        }

        // Pick up where the student stopped: the last thing sent, or what
        // they typed after it. Never having sent anything is a 404.
        const last = await getLastSubmission(id).catch(() => null)
        if (!active) return
        const draft = readDraft(user?.id, data.id)
        const fresh = draft && isNewer(draft, last?.created_at) && (!data.language || data.language === draft.language) ? draft : null
        setCodeByLanguage({ ...(last ? { [last.language]: last.source_code } : {}), ...fresh?.code })
        if (fresh ?? last) setLanguage((fresh ?? last)!.language)
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Falha ao carregar o desafio')
        }
      } finally {
        if (active) {
          setLoading(false)
        }
      }
    }

    void loadChallenge()

    return () => {
      active = false
    }
  }, [id, user?.id, role])

  useEffect(() => {
    listChallengeSubmissions(id)
      .then(setSubmissions)
      .catch(() => {})
    getChallengeStats(id)
      .then(setStats)
      .catch(() => {})
  }, [id])

  // The run on screen: its id while the judge works, then its result.
  const [runId, setRunId] = useState<string | null>(null)
  const [result, setResult] = useState<Submission | null>(null)
  const resultRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!runId) return
    let active = true
    let timer = 0
    let failures = 0
    async function poll() {
      try {
        const data = await getSubmission(runId!)
        if (!active) return
        failures = 0
        if (data.status !== 'pending' && data.status !== 'running') {
          setResult(data)
          setRunId(null)
          if (data.status === 'accepted') playAcceptedChime()
          listChallengeSubmissions(id).then((d) => active && setSubmissions(d)).catch(() => {})
          getChallengeStats(id).then((d) => active && setStats(d)).catch(() => {})
          return
        }
      } catch (err) {
        if (!active) return
        failures += 1
        if (failures >= 5) {
          setRunId(null)
          setSubmitError(`${err instanceof Error ? err.message : 'Falha ao buscar o resultado.'} O envio foi feito: o resultado vai aparecer no histórico.`)
          return
        }
      }
      timer = window.setTimeout(() => void poll(), 1000)
    }
    void poll()
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [runId, id])

  useEffect(() => {
    if (!result) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    resultRef.current?.scrollIntoView({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' })
  }, [result])

  async function submit(code: string) {
    if (!challenge || loading || submitting || runId) return
    try {
      setSubmitting(true)
      setSubmitError(null)
      const response = await createSubmission(id, { language, source_code: code })
      clearDraft(user?.id, challenge.id)
      setResult(null)
      setRunId(response.submission_id)
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Falha ao enviar a solução')
    } finally {
      setSubmitting(false)
    }
  }

  const starter = challenge ? templateFor(challenge, language) : ''
  const sourceCode = codeByLanguage[language] ?? starter

  function edit(value: string) {
    if (!challenge) return
    const code = { ...codeByLanguage, [language]: value }
    setCodeByLanguage(code)
    writeDraft(user?.id, challenge.id, { language, code })
  }

  function startOver() {
    if (!challenge) return
    const code = { ...codeByLanguage }
    delete code[language]
    setCodeByLanguage(code)
    writeDraft(user?.id, challenge.id, { language, code })
  }

  const [pane, setPane] = useState<'brief' | 'work'>('brief')
  const running = submitting || runId !== null
  const busy = loading || submitting
  const restart =
    sourceCode !== starter && !running ? (
      <ConfirmButton key={language} confirm="Apagar meu código?" onConfirm={startOver}>Recomeçar</ConfirmButton>
    ) : null

  if (error && !challenge) {
    return (
      <main className="page-shell">
        {back}
        <ErrorState title="Não consegui abrir o desafio" message={error} />
      </main>
    )
  }

  return (
    <main className="page-shell page-shell--workspace">
      {loading || !challenge || challenge.slug !== id ? (
        <>
          {back}
          <p className="status-message" role="status">Carregando desafio…</p>
        </>
      ) : (
        <div className="workspace" data-pane={pane}>
          <div className="workspace__top">
            {back}
            {/* Side by side on a computer; one at a time on a phone. */}
            <div className="panes" role="group" aria-label="Mostrar">
              <button type="button" aria-pressed={pane === 'brief'} onClick={() => setPane('brief')}>Enunciado</button>
              <button type="button" aria-pressed={pane === 'work'} onClick={() => setPane('work')}>Código</button>
            </div>
          </div>
          <section className="workspace__brief">
            <div>
              <h1>{challenge.title}</h1>
              <p className="workspace__limits">
                {DIFFICULTY_LABELS[challenge.difficulty]}. Limite de {(challenge.time_limit_ms / 1000).toLocaleString('pt-BR')}{' '}
                {challenge.time_limit_ms === 1000 ? 'segundo' : 'segundos'} e {challenge.memory_limit_mb} MB.
                {challenge.solved ? <strong> Você já resolveu.</strong> : null}
              </p>
            </div>

            <div className="markdown-content">
              <ReactMarkdown rehypePlugins={[rehypeHighlight]}>{challenge.description}</ReactMarkdown>
            </div>

            {challenge.notes ? (
              <div className="notes-callout markdown-content">
                <ReactMarkdown rehypePlugins={[rehypeHighlight]}>{challenge.notes}</ReactMarkdown>
              </div>
            ) : null}

            {challenge.language === 'sql' && challenge.sql_schema ? (
              <div className="samples">
                <h2>Tabelas</h2>
                <pre className="code-well">{challenge.sql_schema}</pre>
              </div>
            ) : null}

            {challenge.sample_test_cases.length > 0 ? (
              <div className="samples">
                <h2>{challenge.sample_test_cases.length === 1 ? 'Exemplo' : 'Exemplos'}</h2>
                {challenge.sample_test_cases.map((tc, i) => (
                  <SampleIO key={i} input={tc.input} output={tc.expected_output} sql={challenge.language === 'sql'} />
                ))}
              </div>
            ) : null}
            <button type="button" className="btn btn--primary workspace__start" onClick={() => setPane('work')}>
              Escrever a solução
            </button>
          </section>

          <div className="workspace__work">
            <form
              className="editor"
              onSubmit={(event) => {
                event.preventDefault()
                void submit(sourceCode)
              }}
            >
              <div className="editor__bar">
                {challenge.language ? (
                  <span className="editor__file">{FILE_NAMES[challenge.language]}</span>
                ) : (
                  <select
                    className="editor__file"
                    aria-label="Linguagem"
                    value={language}
                    disabled={busy}
                    onChange={(e) => setLanguage(e.target.value as SubmissionLanguage)}
                  >
                    {LANGUAGES.map((lang) => (
                      <option key={lang} value={lang}>
                        {FILE_NAMES[lang]}
                      </option>
                    ))}
                  </select>
                )}
                <div className="editor__actions">
                  {TOUCH ? null : restart}
                  <button type="submit" className="btn btn--primary" disabled={busy || running}>
                    {running ? 'Rodando' : 'Enviar solução'}
                  </button>
                </div>
              </div>
              <div className="editor__host">
                <Suspense fallback={<p className="editor__loading" role="status">Carregando editor…</p>}>
                  {TOUCH ? (
                    <TouchEditor language={language} value={sourceCode} onChange={edit} readOnly={busy} />
                  ) : (
                    <CodeEditor
                      language={language}
                      value={sourceCode}
                      onChange={edit}
                      onSubmit={(code) => void submit(code)}
                      readOnly={busy}
                    />
                  )}
                </Suspense>
              </div>
            </form>
            {/* Below, so the editor doesn't move when typing begins. */}
            {TOUCH && restart ? <div className="workspace__restart">{restart}</div> : null}

            <div className="workspace__result" ref={resultRef} aria-live="polite">
              {submitError ? <p className="status-error">{submitError}</p> : null}
              {running ? (
                <div className="running">
                  <span className="running__bar" aria-hidden="true" />
                  <p>Rodando seus testes, um por vez.</p>
                </div>
              ) : null}
              {!running && result ? (
                <Verdict key={result.id} submission={result}>
                  {result.status === 'accepted' ? (
                    lesson ? (
                      <div className="verdict-panel__next">
                        <Link className="btn btn--primary" to={lesson}>Voltar à aula</Link>
                      </div>
                    ) : (
                      <AcceptedNext challengeId={challenge.id} title={challenge.title} />
                    )
                  ) : null}
                </Verdict>
              ) : null}
              {!running && !result && !submitError ? (
                <p className="muted">O juiz roda um teste por vez e para no primeiro que falhar.{TOUCH ? '' : ' Ctrl + Enter também envia.'}</p>
              ) : null}
            </div>

            <ChallengeInsights stats={stats} submissions={submissions} />
          </div>
        </div>
      )}
    </main>
  )
}
