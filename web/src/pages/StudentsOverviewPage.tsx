import { Fragment, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

import { getStudentsOverview, type StudentChallengeSummary, type StudentOverview } from '../api'
import { ErrorState } from '../components/ErrorState'
import { agoText, daysAgo, outcomeText, toneOf, whenText } from '../lib/attempts'
import { languageLabel } from '../lib/languages'
import { isMissing, lastAttempt, rosterHeadline, stuckChallenges, stuckReason, weeklyBars } from '../lib/roster'
import { usePageTitle } from '../lib/usePageTitle'

const shortName = (email: string) => email.split('@')[0]

export function StudentsOverviewPage() {
  usePageTitle('Turma')
  const [students, setStudents] = useState<StudentOverview[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    getStudentsOverview()
      .then((data) => active && setStudents(data))
      .catch((err) => active && setError(err instanceof Error ? err.message : 'Falha ao carregar a turma'))
      .finally(() => active && setLoading(false))
    return () => {
      active = false
    }
  }, [])

  // Stuck wins over missing, so each student shows up once.
  const stuck = students.filter((s) => stuckChallenges(s).length > 0)
  const missing = students.filter((s) => stuckChallenges(s).length === 0 && isMissing(s))

  function openStudent(id: string) {
    setOpenId(id)
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    window.requestAnimationFrame(() =>
      document.getElementById(`aluno-${id}`)?.scrollIntoView({ block: 'start', behavior: reduced ? 'auto' : 'smooth' }),
    )
  }

  return (
    <main className="page-shell">
      <header className="page-head">
        <h1>{loading || error || students.length === 0 ? 'Turma' : rosterHeadline(stuck.length, missing.length)}</h1>
        {students.length > 0 ? (
          <p className="page-head__lead">
            Travado: errou o mesmo desafio 3 vezes ou mais e ainda não passou. Sumido: mais de uma semana sem enviar nada.
          </p>
        ) : null}
      </header>

      {loading ? <p className="status-message" role="status">Carregando a turma…</p> : null}
      {error ? <ErrorState title="Não consegui carregar a turma" message={error} /> : null}
      {!loading && !error && students.length === 0 ? <p className="empty">Nenhum aluno enviou solução ainda.</p> : null}

      {stuck.length + missing.length > 0 ? (
        <ul className="attention">
          {stuck.map((student) => {
            const [main, ...others] = stuckChallenges(student)
            return (
              <li key={student.student_id}>
                <h2>{shortName(student.email)}</h2>
                <p>
                  {main.total_attempts} tentativas em <Link to={`/challenges/${main.challenge_id}`}>{main.challenge_title}</Link>. {stuckReason(main)}
                  {others.length > 0 ? ` Travou também em mais ${others.length}.` : ''}
                </p>
                <button type="button" className="link-btn" onClick={() => openStudent(student.student_id)}>
                  Ver as tentativas
                </button>
              </li>
            )
          })}
          {missing.map((student) => {
            const last = lastAttempt(student)!
            return (
              <li key={student.student_id}>
                <h2>{shortName(student.email)}</h2>
                <p>
                  {daysAgo(last.attempt.created_at)} dias sem enviar. Parou em{' '}
                  <Link to={`/challenges/${last.challenge.challenge_id}`}>{last.challenge.challenge_title}</Link>.
                </p>
                <button type="button" className="link-btn" onClick={() => openStudent(student.student_id)}>
                  Ver as tentativas
                </button>
              </li>
            )
          })}
        </ul>
      ) : null}

      {students.length > 0 ? (
        <section>
          <h2 className="roster__title">A turma toda</h2>
          <div className="roster-scroll">
            <table className="roster">
              <thead>
                <tr>
                  <th scope="col">Aluno</th>
                  <th scope="col">Último desafio</th>
                  <th scope="col">Envios nas últimas 8 semanas</th>
                  <th scope="col">Resolvidos</th>
                  <th scope="col">Último envio</th>
                </tr>
              </thead>
              <tbody>
                {students.map((student) => {
                  const open = openId === student.student_id
                  const bars = weeklyBars(student.weekly_progress)
                  const top = Math.max(...bars, 1)
                  const last = lastAttempt(student)
                  return (
                    <Fragment key={student.student_id}>
                      <tr id={`aluno-${student.student_id}`}>
                        <th scope="row">
                          <button
                            type="button"
                            className="link-btn"
                            aria-expanded={open}
                            title={student.email}
                            onClick={() => setOpenId(open ? null : student.student_id)}
                          >
                            {shortName(student.email)}
                          </button>
                        </th>
                        <td>{last?.challenge.challenge_title ?? ''}</td>
                        <td>
                          <div className="weeks" role="img" aria-label={`Envios por semana: ${bars.join(', ')}`}>
                            {bars.map((n, i) => (
                              <span key={i} className={n === 0 ? 'is-zero' : undefined} style={{ height: n === 0 ? 2 : Math.max(4, Math.round((n / top) * 28)) }} />
                            ))}
                          </div>
                        </td>
                        <td>{student.stats.challenges_accepted}</td>
                        <td className={isMissing(student) ? 'tone--warn' : undefined}>{last ? agoText(last.attempt.created_at) : ''}</td>
                      </tr>
                      {open ? (
                        <tr>
                          <td colSpan={5} className="roster__detail">
                            <StudentDetail student={student} />
                          </td>
                        </tr>
                      ) : null}
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </main>
  )
}

function StudentDetail({ student }: { student: StudentOverview }) {
  const { stats } = student
  return (
    <div className="detail disclose">
      <p>
        {student.email}. {stats.total_submissions} envios, {stats.challenges_accepted} de {stats.challenges_attempted} desafios resolvidos
        {stats.avg_attempts_to_solve !== null ? `, ${stats.avg_attempts_to_solve.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} tentativas em média até passar` : ''}.
      </p>
      <ul>
        {student.challenges.map((challenge) => (
          <DetailRow key={challenge.challenge_id} challenge={challenge} />
        ))}
      </ul>
    </div>
  )
}

function DetailRow({ challenge }: { challenge: StudentChallengeSummary }) {
  const [open, setOpen] = useState(false)
  const last = challenge.attempts[challenge.attempts.length - 1]
  const text = (a: typeof last) => outcomeText({ ...a, status: a.verdict })
  return (
    <li>
      <button type="button" className="history__row" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <span className="history__title">{challenge.challenge_title}</span>
        <span className="history__bars" role="img" aria-label={`${challenge.total_attempts} tentativas`}>
          {challenge.attempts.slice(-10).map((a) => (
            <span key={a.submission_id} className={`history__bar history__bar--${toneOf(a.verdict)}`} />
          ))}
        </span>
        <span className={`history__result tone--${toneOf(last.verdict)}`}>{text(last)}</span>
        <span className="history__when">{whenText(last.created_at)}</span>
      </button>
      {open ? (
        <ol className="attempts disclose">
          {challenge.attempts.map((a) => (
            <li key={a.submission_id}>
              <Link to={`/challenges/${challenge.challenge_id}/submissions/${a.submission_id}`}>{text(a)}</Link>
              <span className="muted">
                {languageLabel(a.language)}, {whenText(a.created_at)}
              </span>
            </li>
          ))}
        </ol>
      ) : null}
    </li>
  )
}
