import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

import { getSubmission, listMySubmissions, type Submission, type UserSubmission } from '../api'
import { ErrorState } from '../components/ErrorState'
import { diffLines, groupAttempts, outcomeText, toneOf, whenText, type ChallengeHistory } from '../lib/attempts'
import { languageLabel } from '../lib/languages'
import { usePageTitle } from '../lib/usePageTitle'

const PAGE_SIZE = 100

// One row per challenge. Each attempt is a bar (tall and green when it
// passed); opening a row shows what changed in the code between attempts.
export function SubmissionHistoryPage() {
  usePageTitle('Histórico')
  const [items, setItems] = useState<UserSubmission[]>([])
  const [nextCursor, setNextCursor] = useState<string | null>(null)
  const [pageCursor, setPageCursor] = useState<string | undefined>(undefined)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    listMySubmissions(pageCursor, PAGE_SIZE)
      .then((page) => {
        if (!active) return
        setItems((prev) => (pageCursor === undefined ? page.items : [...prev, ...page.items]))
        setNextCursor(page.next_cursor)
        setError(null)
      })
      .catch((err) => active && setError(err instanceof Error ? err.message : 'Falha ao carregar o histórico'))
      .finally(() => active && setLoading(false))
    return () => {
      active = false
    }
  }, [pageCursor])

  const groups = groupAttempts(items)

  return (
    <main className="page-shell">
      <header className="page-head">
        <h1>Histórico</h1>
      </header>

      {error && items.length === 0 ? <ErrorState title="Não consegui carregar o histórico" message={error} /> : null}
      {error && items.length > 0 ? <p className="status-message status-error">{error}</p> : null}
      {loading && items.length === 0 ? <p className="status-message" role="status">Carregando histórico…</p> : null}
      {!loading && !error && items.length === 0 ? (
        <div className="empty">
          <p>Você ainda não enviou nenhuma solução.</p>
          <Link className="btn btn--primary" to="/desafios">Ir para os desafios</Link>
        </div>
      ) : null}

      <ul className="history">
        {groups.map((group) => (
          <HistoryRow
            key={group.challengeId}
            group={group}
            open={openId === group.challengeId}
            onToggle={() => setOpenId((current) => (current === group.challengeId ? null : group.challengeId))}
          />
        ))}
      </ul>

      {nextCursor !== null ? (
        <button
          type="button"
          className="btn"
          disabled={loading}
          onClick={() => {
            setLoading(true)
            setPageCursor(nextCursor)
          }}
        >
          {loading ? 'Carregando…' : 'Ver envios mais antigos'}
        </button>
      ) : null}
    </main>
  )
}

function HistoryRow({ group, open, onToggle }: { group: ChallengeHistory; open: boolean; onToggle: () => void }) {
  const { attempts } = group
  const last = attempts[attempts.length - 1]
  const summary = `${attempts.length} ${attempts.length === 1 ? 'tentativa' : 'tentativas'}: ${attempts.map(outcomeText).join('; ')}`
  return (
    <li>
      <button type="button" className="history__row" aria-expanded={open} onClick={onToggle}>
        <span className="history__title">{group.title}</span>
        <span className="history__bars" role="img" aria-label={summary}>
          {attempts.slice(-10).map((a) => (
            <span key={a.id} className={`history__bar history__bar--${toneOf(a.status)}`} />
          ))}
        </span>
        <span className={`history__result tone--${toneOf(last.status)}`}>{outcomeText(last)}</span>
        <span className="history__when">{whenText(last.created_at)}</span>
      </button>
      {open ? <Versions group={group} /> : null}
    </li>
  )
}

function Versions({ group }: { group: ChallengeHistory }) {
  const { attempts } = group
  const [at, setAt] = useState(attempts.length - 1)
  const [details, setDetails] = useState<Record<string, Submission>>({})
  const [error, setError] = useState<string | null>(null)

  const current = attempts[at]
  const before = attempts[at - 1] ?? null
  // Comparing Python with Go says nothing; show the new version whole.
  const comparable = before !== null && before.language === current.language

  useEffect(() => {
    let active = true
    const wanted = [current.id, ...(comparable && before ? [before.id] : [])]
    Promise.all(wanted.map((id) => getSubmission(id)))
      .then((found) => {
        if (!active) return
        setError(null)
        setDetails((prev) => ({ ...prev, ...Object.fromEntries(found.map((s) => [s.id, s])) }))
      })
      .catch((err) => active && setError(err instanceof Error ? err.message : 'Falha ao carregar o código'))
    return () => {
      active = false
    }
  }, [current.id, before, comparable])

  const now = details[current.id]
  const old = comparable && before ? details[before.id] : undefined
  const ready = Boolean(now && (!comparable || old))
  const lines = ready ? diffLines(old ? old.source_code : null, now.source_code) : []
  const changed = lines.some((line) => line.sign !== ' ')

  let note = 'Sua primeira versão.'
  if (attempts.length === 1) note = current.status === 'accepted' ? 'Resolvido de primeira.' : 'Sua única tentativa até agora.'
  else if (before && !comparable) note = `Você trocou de ${languageLabel(before.language)} para ${languageLabel(current.language)}.`
  else if (before && ready) note = changed ? `O que você mudou da ${at}ª para a ${at + 1}ª tentativa.` : `Código igual ao da ${at}ª tentativa.`

  return (
    <div className="versions disclose">
      <div className="versions__tries" role="group" aria-label="Tentativas">
        {attempts.map((a, i) => (
          <button key={a.id} type="button" className="versions__try" aria-pressed={i === at} onClick={() => setAt(i)}>
            <strong>{i + 1}ª</strong> <span className={`tone--${toneOf(a.status)}`}>{outcomeText(a)}</span>
          </button>
        ))}
      </div>
      {error ? <p className="status-error">{error}</p> : null}
      {!error && !ready ? <p className="muted" role="status">Carregando código…</p> : null}
      {ready ? (
        <>
          <p className="versions__note">
            {note} <span className="muted">{languageLabel(current.language)}, {whenText(current.created_at)}{current.is_test_run ? ', envio de teste' : ''}.</span>
          </p>
          <div className="diff" role="region" aria-label="Código da tentativa" tabIndex={0}>
            {lines.map((line, i) => (
              <div key={i} className={line.sign === '+' ? 'diff__line diff__line--add' : line.sign === '-' ? 'diff__line diff__line--del' : 'diff__line'}>
                <span className="diff__sign">{line.sign === '-' ? '\u2212' : line.sign}</span>
                <span className="diff__text">{line.text || ' '}</span>
              </div>
            ))}
          </div>
        </>
      ) : null}
      <div className="versions__links">
        <Link to={`/challenges/${group.challengeId}`}>Abrir o desafio</Link>
        <Link to={`/challenges/${group.challengeId}/submissions/${current.id}`}>Ver o resultado completo</Link>
      </div>
    </div>
  )
}
