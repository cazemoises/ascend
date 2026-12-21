import { useEffect, useState } from 'react'

import { lessonNotesURL, lessonVideoURL, listLessons, setLessonVisibility, type Lesson } from '../api'
import { useAuth } from '../auth/useAuth'
import './LessonsPage.css'

interface LessonGroup {
  key: string
  label: string
  lessons: Lesson[]
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

const monthFormatter = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' })
const weekdayFormatter = new Intl.DateTimeFormat('pt-BR', { weekday: 'short' })
const shortMonthFormatter = new Intl.DateTimeFormat('pt-BR', { month: 'short' })
const timeFormatter = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' })

// Lessons arrive newest-first; month buckets keep that order. Most Meet
// recordings are untitled, so the month is a steadier grouping than the title.
function groupByMonth(lessons: Lesson[]): LessonGroup[] {
  const groups: LessonGroup[] = []
  const byKey = new Map<string, LessonGroup>()
  for (const lesson of lessons) {
    const date = new Date(lesson.recorded_at)
    const key = `${date.getFullYear()}-${date.getMonth()}`
    let group = byKey.get(key)
    if (!group) {
      group = { key, label: capitalize(monthFormatter.format(date)), lessons: [] }
      byKey.set(key, group)
      groups.push(group)
    }
    group.lessons.push(lesson)
  }
  return groups
}

function formatSize(bytes?: number): string | null {
  if (!bytes) return null
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1).replace('.', ',')} GB`
  return `${Math.max(1, Math.round(bytes / 1024 ** 2))} MB`
}

function matchesLessonSearch(lesson: Lesson, query: string): boolean {
  const haystack = [lesson.title, lesson.summary ?? '', ...(lesson.topics ?? [])].join(' ').toLowerCase()
  return haystack.includes(query)
}

type Panel = 'video' | 'notes' | 'transcript' | null

interface LessonItemProps {
  lesson: Lesson
  canManage: boolean
  onVisibilityChange: (lesson: Lesson, visible: boolean) => void
}

function LessonItem({ lesson, canManage, onVisibilityChange }: LessonItemProps) {
  const [panel, setPanel] = useState<Panel>(null)
  const date = new Date(lesson.recorded_at)
  const size = formatSize(lesson.size_bytes)
  // The title is usually the first topic already; list only the others.
  const otherTopics = (lesson.topics ?? []).filter((topic) => topic !== lesson.title)

  function toggle(next: Exclude<Panel, null>) {
    setPanel((current) => (current === next ? null : next))
  }

  return (
    <article className={lesson.visible ? 'lesson' : 'lesson lesson--hidden'}>
      <div className="lesson__row">
        <time className="lesson__date" dateTime={lesson.recorded_at}>
          <span className="lesson__day">{String(date.getDate()).padStart(2, '0')}</span>
          <span className="lesson__month">{shortMonthFormatter.format(date).replace('.', '')}</span>
          <span className="lesson__weekday">{weekdayFormatter.format(date).replace('.', '')}</span>
          <span className="lesson__weekday">{timeFormatter.format(date)}</span>
        </time>

        <div className="lesson__body">
          <h2 className="lesson__title">
            {lesson.title}
            {!lesson.visible ? (
              <span
                className="lesson__badge"
                title={lesson.manual ? 'Você escondeu este encontro dos alunos' : 'Fora do horário da mentoria: alunos não veem este encontro'}
              >
                {lesson.manual ? 'escondida' : 'só professor'}
              </span>
            ) : null}
          </h2>
          {lesson.summary ? <p className="lesson__summary">{lesson.summary}</p> : null}
          {otherTopics.length > 0 ? <p className="lesson__topics">{otherTopics.join(' · ')}</p> : null}
        </div>

        <div className="lesson__actions">
          {lesson.video_id ? (
            <button
              type="button"
              className={panel === 'video' ? 'lesson__btn lesson__btn--primary is-open' : 'lesson__btn lesson__btn--primary'}
              onClick={() => toggle('video')}
            >
              {panel === 'video' ? 'fechar' : 'assistir'}
              {size && panel !== 'video' ? <span className="lesson__btn-meta">{size}</span> : null}
            </button>
          ) : (
            <span className="lesson__no-video">sem gravação</span>
          )}
          {lesson.notes_id ? (
            <button
              type="button"
              className={panel === 'notes' ? 'lesson__btn is-open' : 'lesson__btn'}
              onClick={() => toggle('notes')}
            >
              ata
            </button>
          ) : null}
          {lesson.transcript_id ? (
            <button
              type="button"
              className={panel === 'transcript' ? 'lesson__btn is-open' : 'lesson__btn'}
              onClick={() => toggle('transcript')}
            >
              transcrição
            </button>
          ) : null}
          {canManage ? (
            <button
              type="button"
              className="lesson__btn lesson__btn--ghost"
              title={lesson.visible ? 'Alunos deixam de ver este encontro' : 'Alunos passam a ver este encontro'}
              onClick={() => onVisibilityChange(lesson, !lesson.visible)}
            >
              {lesson.visible ? 'esconder' : 'mostrar'}
            </button>
          ) : null}
        </div>
      </div>

      {/* Only mounted while open, so the page never downloads videos nobody
          asked to watch. preload="metadata" fetches just enough to seek. */}
      {panel === 'video' && lesson.video_id ? (
        <video className="lesson__video" controls autoPlay preload="metadata" src={lessonVideoURL(lesson.video_id)} />
      ) : null}
      {panel === 'notes' && lesson.notes_id ? (
        <iframe className="lesson__doc" title={`Ata — ${lesson.title}`} sandbox="" src={lessonNotesURL(lesson.notes_id)} />
      ) : null}
      {panel === 'transcript' && lesson.transcript_id ? (
        <iframe
          className="lesson__doc"
          title={`Transcrição — ${lesson.title}`}
          sandbox=""
          src={lessonNotesURL(lesson.transcript_id)}
        />
      ) : null}
    </article>
  )
}

export function LessonsPage() {
  const { isTeacher } = useAuth()
  const [lessons, setLessons] = useState<Lesson[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [saveError, setSaveError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    listLessons()
      .then((data) => {
        if (active) setLessons(data)
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Falha ao carregar as aulas')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  // Optimistic: flip it right away, put it back if the save fails.
  function handleVisibilityChange(lesson: Lesson, visible: boolean) {
    const update = (patch: Partial<Lesson>) =>
      setLessons((current) => current.map((l) => (l.id === lesson.id ? { ...l, ...patch } : l)))
    setSaveError(null)
    update({ visible, manual: true })
    setLessonVisibility(lesson.id, visible).catch((err) => {
      update({ visible: lesson.visible, manual: lesson.manual })
      setSaveError(err instanceof Error ? err.message : 'Falha ao salvar a visibilidade')
    })
  }

  const query = searchQuery.trim().toLowerCase()
  const filtered = query === '' ? lessons : lessons.filter((l) => matchesLessonSearch(l, query))
  const groups = groupByMonth(filtered)

  return (
    <main className="page-shell lessons-page">
      <section className="hero">
        <p className="eyebrow">Ascend</p>
        <h1>aulas gravadas</h1>
        <p className="muted">Gravações dos encontros e as atas geradas pelo Gemini.</p>
      </section>

      {lessons.length > 0 ? (
        <div className="challenge-filters">
          <input
            type="search"
            className="challenge-filters__search"
            placeholder="Buscar por assunto (ex.: orientação a objetos)..."
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
          />
        </div>
      ) : null}

      {loading ? <p className="status-message">Carregando aulas...</p> : null}
      {error ? <p className="status-message status-error">{error}</p> : null}
      {saveError ? <p className="status-message status-error">{saveError}</p> : null}

      {!loading && !error ? (
        groups.length > 0 ? (
          groups.map((group) => (
            <section key={group.key} className="lessons-month">
              <h2 className="lessons-month__label">{group.label}</h2>
              <div className="lessons-list">
                {group.lessons.map((lesson) => (
                  <LessonItem
                    key={lesson.id}
                    lesson={lesson}
                    canManage={isTeacher}
                    onVisibilityChange={handleVisibilityChange}
                  />
                ))}
              </div>
            </section>
          ))
        ) : (
          <p className="status-message">
            {lessons.length === 0 ? 'Nenhuma aula gravada ainda.' : 'Nenhuma aula encontrada para essa busca.'}
          </p>
        )
      ) : null}
    </main>
  )
}
