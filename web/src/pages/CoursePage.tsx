import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'

import { getCourse, requestCourse, type CourseDetail, type CourseLessonSummary } from '../api'
import { useAuth } from '../auth/useAuth'
import { BackLink } from '../components/BackLink'
import { ErrorState } from '../components/ErrorState'
import { IconCheck, IconLock } from '../components/icons'
import { Markdown } from '../components/Markdown'
import { brDay, exercisesLine, lessonPath, nextLesson, progressLine } from '../lib/courses'
import { usePageTitle } from '../lib/usePageTitle'
import './courses.css'

export function CoursePage() {
  const { slug = '' } = useParams()
  const { isTeacher } = useAuth()
  const [course, setCourse] = useState<CourseDetail | null>(null)
  const [error, setError] = useState<string | null>(null)
  usePageTitle(course?.title ?? 'Curso')

  useEffect(() => {
    let active = true
    getCourse(slug)
      .then((data) => active && setCourse(data))
      .catch((err) => active && setError(err instanceof Error ? err.message : 'Falha ao carregar o curso'))
    return () => {
      active = false
    }
  }, [slug])

  if (error || !course) {
    return (
      <main className="page-shell">
        <BackLink to="/cursos">Cursos</BackLink>
        {error ? <ErrorState title="Não consegui abrir o curso" message={error} /> : <p className="status-message" role="status">Carregando o curso…</p>}
      </main>
    )
  }

  const next = nextLesson(course.outline)
  const started = course.outline.some((l) => l.done)

  return (
    <main className="page-shell">
      <BackLink to="/cursos">Cursos</BackLink>
      <header className="page-head">
        <h1>{course.title}</h1>
        {course.tagline ? <p className="page-head__lead">{course.tagline}</p> : null}
        <p className="course-list__meta">
          {progressLine(course)}
          {!course.published ? <span className="tone--warn">Rascunho, só você vê</span> : null}
          {course.expires_on ? <span>Acesso até {brDay(course.expires_on)}</span> : null}
        </p>
        <div className="course-actions">
          {course.open && next ? (
            <Link className="btn btn--primary" to={lessonPath(slug, next.id)}>
              {started ? `Continuar: ${next.title}` : 'Começar'}
            </Link>
          ) : null}
          {isTeacher ? (
            <Link className="btn" to={`/cursos/${slug}/editar`}>
              Editar curso
            </Link>
          ) : null}
        </div>
      </header>

      <div className={course.open ? undefined : 'course-sell'}>
        <div>
          {course.description ? <Markdown>{course.description}</Markdown> : null}
          <h2 className="course-h2">Aulas</h2>
          {course.outline.length === 0 ? <p className="muted">As aulas aparecem aqui quando forem publicadas.</p> : null}
          <ol className="steps">
            {course.outline.map((lesson) => (
              <LessonStep key={lesson.id} slug={slug} lesson={lesson} isNext={course.open && lesson.id === next?.id} />
            ))}
          </ol>
        </div>
        {!course.open ? <Offer course={course} onRequested={() => setCourse({ ...course, requested: true })} /> : null}
      </div>
    </main>
  )
}

function LessonStep({ slug, lesson, isNext }: { slug: string; lesson: CourseLessonSummary; isNext: boolean }) {
  const meta = [lesson.minutes ? `${lesson.minutes} min` : '', exercisesLine(lesson)]
    .filter(Boolean)
    .join(', ')
  return (
    <li className={`step ${lesson.done ? 'step--solved' : isNext ? 'step--next' : ''}`}>
      <span className="step__node" aria-hidden="true">
        {lesson.done ? <IconCheck /> : null}
      </span>
      <div className="lesson-step">
        <div>
          {lesson.open ? (
            <Link to={lessonPath(slug, lesson.id)}>{lesson.title}</Link>
          ) : (
            <span className="lesson-step__locked">
              <IconLock />
              {lesson.title}
            </span>
          )}
          {lesson.done ? <span className="sr-only"> (concluída)</span> : null}
          {lesson.summary ? <p>{lesson.summary}</p> : null}
        </div>
        <span className="step__meta">
          {!lesson.published ? <span className="tone--warn">Rascunho</span> : lesson.preview ? <span className="tone--pass">Aula grátis</span> : null}
          {meta}
        </span>
      </div>
    </li>
  )
}

function Offer({ course, onRequested }: { course: CourseDetail; onRequested: () => void }) {
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function ask() {
    setSending(true)
    setError(null)
    try {
      await requestCourse(course.slug)
      onRequested()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não consegui enviar o pedido.')
    } finally {
      setSending(false)
    }
  }

  return (
    <aside className="offer">
      <h2>Como entrar</h2>
      {course.offer ? <Markdown>{course.offer}</Markdown> : <p>Peça acesso e o professor libera para você.</p>}
      {course.requested ? (
        <p role="status">
          <strong className="tone--pass">Pedido enviado.</strong> O curso abre aqui assim que o professor confirmar.
        </p>
      ) : (
        <button type="button" className="btn btn--primary" disabled={sending} onClick={() => void ask()}>
          {sending ? 'Enviando…' : 'Pedir acesso'}
        </button>
      )}
      {error ? <p className="status-error" role="alert">{error}</p> : null}
    </aside>
  )
}
