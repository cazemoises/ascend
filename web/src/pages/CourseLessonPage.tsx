import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'

import {
  ApiError,
  DIFFICULTY_LABELS,
  getCourse,
  getCourseLesson,
  playCourseLesson,
  setCourseLessonDone,
  type CourseLesson,
  type CourseLessonSummary,
  type CoursePlayback,
} from '../api'
import { useAuth } from '../auth/useAuth'
import { BackLink } from '../components/BackLink'
import { ErrorState } from '../components/ErrorState'
import { IconCheck, IconPlay } from '../components/icons'
import { Markdown } from '../components/Markdown'
import { LessonQuiz } from '../components/LessonQuiz'
import { itemPath, lessonPath } from '../lib/courses'
import { asset } from '../lib/base'
import { usePageTitle } from '../lib/usePageTitle'
import './LessonsPage.css'
import './courses.css'

export function CourseLessonPage() {
  const { slug = '', id = '' } = useParams()
  // A new lesson starts from scratch: no video or answer from the last one.
  return <LessonView key={id} slug={slug} id={id} />
}

function LessonView({ slug, id }: { slug: string; id: string }) {
  const { isTeacher } = useAuth()
  const [lesson, setLesson] = useState<CourseLesson | null>(null)
  const [outline, setOutline] = useState<CourseLessonSummary[]>([])
  const [error, setError] = useState<{ message: string; locked: boolean } | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  usePageTitle(lesson?.title ?? 'Aula')
  const navigate = useNavigate()

  // Opened by an address from before lessons had names.
  useEffect(() => {
    if (lesson && lesson.slug !== id) navigate(lessonPath(slug, lesson.slug), { replace: true })
  }, [lesson, slug, id, navigate])

  useEffect(() => {
    let active = true
    getCourseLesson(slug, id)
      .then((data) => active && setLesson(data))
      .catch((err) => {
        if (active) setError({ message: err instanceof Error ? err.message : 'Falha ao carregar a aula', locked: err instanceof ApiError && err.status === 403 })
      })
    // Only for "próxima aula"; the page works without it.
    getCourse(slug)
      .then((course) => active && setOutline(course.outline))
      .catch(() => {})
    return () => {
      active = false
    }
  }, [slug, id])

  if (error?.locked) {
    return (
      <main className="page-shell">
        <BackLink to={`/cursos/${slug}`}>Voltar ao curso</BackLink>
        <div className="error-state">
          <h2>Esta aula é de quem tem o curso</h2>
          <p>Se você já tinha acesso, ele terminou. Na página do curso você vê como entrar.</p>
          <Link className="btn btn--primary" to={`/cursos/${slug}`}>
            Ver o curso
          </Link>
        </div>
      </main>
    )
  }
  if (error || !lesson) {
    return (
      <main className="page-shell">
        <BackLink to={`/cursos/${slug}`}>Voltar ao curso</BackLink>
        {error ? <ErrorState title="Não consegui abrir a aula" message={error.message} /> : <p className="status-message" role="status">Carregando a aula…</p>}
      </main>
    )
  }

  const position = outline.findIndex((l) => l.id === lesson.id)
  const next = position >= 0 ? (outline.slice(position + 1).find((l) => l.open) ?? null) : null

  function setDone(done: boolean) {
    setSaveError(null)
    setLesson((l) => l && { ...l, done })
    setCourseLessonDone(slug, id, done).catch((err) => {
      setLesson((l) => l && { ...l, done: !done })
      setSaveError(err instanceof Error ? err.message : 'Não consegui salvar.')
    })
  }

  return (
    <main className="page-shell course-lesson">
      <BackLink to={`/cursos/${slug}`}>{lesson.course_title}</BackLink>
      <header className="page-head">
        <h1>{lesson.title}</h1>
        {lesson.summary ? <p className="page-head__lead">{lesson.summary}</p> : null}
        {!lesson.published ? <p className="tone--warn">Rascunho: os alunos não veem.</p> : null}
      </header>

      {lesson.has_video ? <Video slug={slug} lesson={lesson} /> : isTeacher ? <p className="empty">Sem vídeo ainda. Cole o link em Editar aula.</p> : null}

      {lesson.quiz.length > 0 ? (
        <LessonQuiz slug={slug} lessonId={id} quiz={lesson.quiz} onChange={(quiz) => setLesson((l) => l && { ...l, quiz })} />
      ) : null}

      {lesson.items.length > 0 ? (
        <section>
          <h2 className="course-h2">{lesson.quiz.length > 0 ? 'Agora em código' : 'Pratique'}</h2>
          <ol className="steps">
            {lesson.items.map((item) => (
              <li key={`${item.kind}-${item.ref}`} className={`step ${item.solved ? 'step--solved' : ''}`}>
                <span className="step__node" aria-hidden="true">
                  {item.solved ? <IconCheck /> : null}
                </span>
                <div className="step__row">
                  <Link to={itemPath(item, slug, id)}>
                    {item.title}
                    {item.solved ? <span className="sr-only"> (resolvido)</span> : null}
                  </Link>
                  <span className="step__meta">
                    {item.kind === 'design' ? 'Design' : item.difficulty ? DIFFICULTY_LABELS[item.difficulty] : ''}
                  </span>
                </div>
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      {lesson.notes ? (
        <section className="course-notes">
          <Markdown>{lesson.notes}</Markdown>
        </section>
      ) : null}

      <footer className="course-foot">
        {lesson.done ? (
          <>
            {next ? (
              <Link className="btn btn--primary" to={lessonPath(slug, next.slug)}>
                Próxima: {next.title}
              </Link>
            ) : (
              <Link className="btn btn--primary" to={`/cursos/${slug}`}>
                Ver o curso
              </Link>
            )}
            <span className="course-foot__done">
              <IconCheck /> Concluída
            </span>
            <button type="button" className="link-btn" onClick={() => setDone(false)}>
              Desfazer
            </button>
          </>
        ) : (
          <button type="button" className="btn btn--primary" onClick={() => setDone(true)}>
            Concluir a aula
          </button>
        )}
        {isTeacher ? (
          <Link className="btn" to={`${lessonPath(slug, id)}/editar`}>
            Editar aula
          </Link>
        ) : null}
        {saveError ? <p className="status-error" role="alert">{saveError}</p> : null}
      </footer>
    </main>
  )
}

function Video({ slug, lesson }: { slug: string; lesson: CourseLesson }) {
  // Nothing loads from Google before the click: that is also when Ascend
  // opens a Drive file to this student.
  const [playback, setPlayback] = useState<CoursePlayback | null>(null)
  const [opening, setOpening] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function play() {
    setOpening(true)
    setError(null)
    try {
      setPlayback(await playCourseLesson(slug, lesson.id))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não consegui abrir o vídeo.')
    } finally {
      setOpening(false)
    }
  }

  return (
    <div className="course-video">
      <div className="featured__stage">
        {playback ? (
          <iframe title={lesson.title} src={playback.embed_url} allow="autoplay; fullscreen; encrypted-media" allowFullScreen />
        ) : (
          <button type="button" className={`featured__play ${lesson.cover ? 'featured__play--cover' : ''}`} aria-label={`Assistir: ${lesson.title}`} disabled={opening} onClick={() => void play()}>
            {lesson.cover ? <img src={asset(lesson.cover)} alt="" /> : null}
            <span className="featured__icon">
              <IconPlay />
            </span>
            <span className="featured__resume">{opening ? 'Abrindo…' : 'Assistir'}</span>
            {lesson.minutes ? <span className="featured__size">{lesson.minutes} min</span> : null}
          </button>
        )}
      </div>
      {error ? <p className="featured__note status-error" role="alert">{error}</p> : null}
      {playback?.share_with ? (
        <p className="featured__note tone--warn">
          O Ascend não consegue liberar este vídeo para os alunos. No Drive, torne {playback.share_with} editora do arquivo.
        </p>
      ) : null}
      {playback?.link ? (
        <p className="featured__note">
          Não abriu?{' '}
          <a href={playback.link} target="_blank" rel="noreferrer">
            Assista no Drive
          </a>{' '}
          com a mesma conta Google que você usa aqui.
        </p>
      ) : null}
    </div>
  )
}
