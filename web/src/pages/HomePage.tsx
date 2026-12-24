import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

import {
  getCourse,
  listChallenges,
  listCourseRequests,
  listCourses,
  listDesignCases,
  listLessons,
  listMySubmissions,
  type CourseSummary,
  type Lesson,
  type UserSubmission,
} from '../api'
import { useAuth } from '../auth/useAuth'
import { ErrorState } from '../components/ErrorState'
import { lessonPath, nextLesson, priceLabel } from '../lib/courses'
import { currentCourse, lastWeek, resumeChallenge, resumeDesign, weekSentence, type Day, type Resume } from '../lib/home'
import { usePageTitle } from '../lib/usePageTitle'
import './home.css'

interface Data {
  resume: Resume[]
  submissions: UserSubmission[]
  offers: CourseSummary[]
  recording: Lesson | null
  requests: number
}

const longDate = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })

async function resumeCourse(courses: CourseSummary[]): Promise<Resume | null> {
  const course = currentCourse(courses)
  if (!course) return null
  const next = nextLesson((await getCourse(course.slug)).outline)
  if (!next) return null
  return {
    key: 'curso',
    where: course.title,
    title: next.title,
    to: lessonPath(course.slug, next.slug),
    action: course.lessons_done > 0 ? 'Continuar' : 'Começar',
    done: course.lessons_done,
    total: course.lessons,
    unit: 'aulas',
  }
}

// Challenges are the one thing the page can't do without; anything else that
// fails just isn't shown.
async function load(isTeacher: boolean, seesRecordings: boolean): Promise<Data> {
  const optional = <T,>(promise: Promise<T>, fallback: T) => promise.catch(() => fallback)
  const [challenges, cases, courses, history, lessons, requests] = await Promise.all([
    listChallenges(),
    optional(listDesignCases(), []),
    optional(listCourses(), []),
    optional(listMySubmissions(undefined, 100), { items: [], next_cursor: null }),
    seesRecordings ? optional(listLessons(), []) : [],
    isTeacher ? optional(listCourseRequests(), []) : [],
  ])
  const found = [isTeacher ? null : await optional(resumeCourse(courses), null), resumeChallenge(challenges), resumeDesign(cases)]
  return {
    resume: found.filter((r) => r !== null),
    submissions: history.items,
    offers: courses.filter((c) => c.published && !c.open),
    recording: lessons.find((l) => l.visible) ?? null,
    requests: requests.length,
  }
}

export function HomePage() {
  usePageTitle('Painel')
  const { isTeacher, user, loading: identifying } = useAuth()
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState<string | null>(null)
  const seesRecordings = isTeacher || (user?.sees_recordings ?? false)

  useEffect(() => {
    if (identifying) return
    let active = true
    load(isTeacher, seesRecordings)
      .then((loaded) => active && setData(loaded))
      .catch((err) => active && setError(err instanceof Error ? err.message : 'Falha ao carregar'))
    return () => {
      active = false
    }
  }, [identifying, isTeacher, seesRecordings])

  if (error || !data) {
    return (
      <main className="page-shell home">
        <header className="page-head"><h1>Painel</h1></header>
        {error ? <ErrorState title="Não consegui carregar o seu progresso" message={error} /> : <HomeSkeleton />}
      </main>
    )
  }

  const [first, ...others] = data.resume
  const days = lastWeek(data.submissions, new Date())
  const isNew = data.submissions.length === 0 && data.resume.every((r) => r.done === 0)

  return (
    <main className="page-shell home">
      <h1 className="sr-only">Painel</h1>

      {data.requests > 0 ? (
        <p className="home__notice">
          <Link to="/turmas">{data.requests === 1 ? '1 pessoa pediu acesso a um curso' : `${data.requests} pessoas pediram acesso a cursos`}</Link>
        </p>
      ) : null}

      {first ? (
        <section className="home__next" aria-label="Próximo passo">
          <p className="home__kicker">{isNew ? 'Comece por aqui' : 'Continue de onde parou'}</p>
          <h2>{first.title}</h2>
          <p className="home__where">{first.where}</p>
          <Meter resume={first} />
          <Link className="btn btn--primary" to={first.to}>
            {first.action}
          </Link>
        </section>
      ) : (
        <section className="home__next">
          <h2>Você terminou tudo o que está aberto para você</h2>
          <p className="home__where">Rever um desafio antigo sem olhar a solução também conta como treino.</p>
          <Link className="btn btn--primary" to="/desafios">Ver os desafios</Link>
        </section>
      )}

      {others.length > 0 ? (
        <section>
          <h2 className="home__h2">Também em aberto</h2>
          <ul className="home__list">
            {others.map((r) => (
              <li key={r.key}>
                <div>
                  <Link to={r.to}>{r.title}</Link>
                  <p>{r.where}</p>
                </div>
                <Meter resume={r} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section>
        <h2 className="home__h2">Últimos 7 dias</h2>
        <p className="home__week-text">{weekSentence(days)}</p>
        <Week days={days} />
      </section>

      {data.recording ? (
        <section>
          <h2 className="home__h2">Última gravação da mentoria</h2>
          <ul className="home__list">
            <li>
              <div>
                <Link to="/aulas">{data.recording.title}</Link>
                <p>{longDate.format(new Date(data.recording.recorded_at))}</p>
              </div>
            </li>
          </ul>
        </section>
      ) : null}

      {data.offers.length > 0 ? (
        <section>
          <h2 className="home__h2">Cursos para conhecer</h2>
          <ul className="home__list">
            {data.offers.map((c) => (
              <li key={c.slug}>
                <div>
                  <Link to={`/cursos/${c.slug}`}>{c.title}</Link>
                  <p>{c.tagline}</p>
                </div>
                {c.price_cents ? <span className="home__price">{priceLabel(c.price_cents, c.billing)}</span> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </main>
  )
}

function Meter({ resume: { done, total, unit } }: { resume: Resume }) {
  return (
    <div className="meter">
      <div className="meter__track" aria-hidden="true">
        <span style={{ transform: `scaleX(${total ? done / total : 0})` }} />
      </div>
      <span>
        {done} de {total} {total === 1 ? unit.slice(0, -1) : unit}
      </span>
    </div>
  )
}

function Week({ days }: { days: Day[] }) {
  return (
    <ol className="week">
      {days.map((d) => (
        <li key={d.key}>
          <span className={`week__day ${d.solved > 0 ? 'is-solved' : d.attempts > 0 ? 'is-active' : ''}`} aria-hidden="true">
            {d.solved > 0 ? d.solved : ''}
          </span>
          <span aria-hidden="true">{d.label}</span>
          <span className="sr-only">
            {d.label}: {d.solved} resolvidos, {d.attempts} envios
          </span>
        </li>
      ))}
    </ol>
  )
}

function HomeSkeleton() {
  return (
    <div className="home__skeleton" role="status">
      <span className="sr-only">Carregando…</span>
      <i /><i /><i /><i />
    </div>
  )
}
