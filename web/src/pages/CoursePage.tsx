import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'

import { getCourse, type CourseDetail, type CourseLessonSummary } from '../api'
import { useAuth } from '../auth/useAuth'
import { BackLink } from '../components/BackLink'
import { CourseOffer, SubscriptionNote } from '../components/CourseOffer'
import { ErrorState } from '../components/ErrorState'
import { IconCheck, IconLock, IconPlay } from '../components/icons'
import { Markdown } from '../components/Markdown'
import { brDay, exercisesLine, lessonPath, nextLesson, progressLine } from '../lib/courses'
import { asset } from '../lib/base'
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

  const reload = useCallback(() => {
    getCourse(slug).then(setCourse).catch(() => {})
  }, [slug])

  if (error || !course) {
    return (
      <main className="page-shell">
        <BackLink to="/cursos">Cursos</BackLink>
        {error ? <ErrorState title="Não consegui abrir o curso" message={error} /> : <p className="status-message" role="status">Carregando o curso…</p>}
      </main>
    )
  }

  if (!course.open) return <CourseWindow course={course} onChange={reload} />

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
          {next ? (
            <Link className="btn btn--primary" to={lessonPath(slug, next.slug)}>
              {started ? `Continuar: ${next.title}` : 'Começar'}
            </Link>
          ) : null}
          {isTeacher ? (
            <Link className="btn" to={`/cursos/${slug}/editar`}>
              Editar curso
            </Link>
          ) : null}
        </div>
        {course.price_cents !== null && !isTeacher ? <SubscriptionNote slug={slug} /> : null}
      </header>

      {course.description ? <Markdown>{course.description}</Markdown> : null}
      <Outline slug={slug} outline={course.outline} next={next} />
    </main>
  )
}

// What someone without the course sees, signed in or not.
function CourseWindow({ course, onChange }: { course: CourseDetail; onChange: () => void }) {
  const { isAuthenticated } = useAuth()
  const free = course.outline.find((l) => l.preview && l.open)
  return (
    <main className="page-shell">
      {isAuthenticated ? <BackLink to="/cursos">Cursos</BackLink> : null}
      <div className="course-sell">
        <header className="page-head course-sell__head">
          <h1>{course.title}</h1>
          {course.tagline ? <p className="page-head__lead">{course.tagline}</p> : null}
          {free ? (
            <Link className={`free-lesson ${free.cover ? 'free-lesson--cover' : ''}`} to={lessonPath(course.slug, free.slug)}>
              {free.cover ? <img src={asset(free.cover)} alt="" width="1280" height="720" /> : null}
              <span className="free-lesson__play">
                <IconPlay />
                Primeira aula grátis
              </span>
            </Link>
          ) : null}
        </header>
        <CourseOffer course={course} onChange={onChange} />
        <div className="course-sell__body">
          {course.description ? <Markdown>{course.description}</Markdown> : null}
          <Outline slug={course.slug} outline={course.outline} next={null} />
        </div>
      </div>
    </main>
  )
}

function Outline({ slug, outline, next }: { slug: string; outline: CourseLessonSummary[]; next: CourseLessonSummary | null }) {
  return (
    <>
      <h2 className="course-h2">Aulas</h2>
      {outline.length === 0 ? <p className="muted">As aulas aparecem aqui quando forem publicadas.</p> : null}
      <ol className="steps">
        {outline.map((lesson) => (
          <LessonStep key={lesson.id} slug={slug} lesson={lesson} isNext={lesson.id === next?.id} />
        ))}
      </ol>
    </>
  )
}

function LessonStep({ slug, lesson, isNext }: { slug: string; lesson: CourseLessonSummary; isNext: boolean }) {
  const { isAuthenticated } = useAuth()
  const meta = [lesson.minutes ? `${lesson.minutes} min` : '', exercisesLine({ ...lesson, open: lesson.open && isAuthenticated })]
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
            <Link to={lessonPath(slug, lesson.slug)}>{lesson.title}</Link>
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
