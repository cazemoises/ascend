import { useEffect, useState } from 'react'

import { lessonNotesURL, lessonVideoURL, listLessons, type Lesson } from '../api'
import './LessonsPage.css'

interface LessonGroup {
  key: string
  label: string
  lessons: Lesson[]
}

const monthFormatter = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' })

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
      group = { key, label: monthFormatter.format(date), lessons: [] }
      byKey.set(key, group)
      groups.push(group)
    }
    group.lessons.push(lesson)
  }
  return groups
}

const dateFormatter = new Intl.DateTimeFormat('pt-BR', {
  weekday: 'short',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

function formatSize(bytes?: number): string | null {
  if (!bytes) return null
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`
  return `${Math.round(bytes / 1024 ** 2)} MB`
}

function matchesLessonSearch(lesson: Lesson, query: string): boolean {
  const haystack = [lesson.title, lesson.summary ?? '', ...(lesson.topics ?? [])].join(' ').toLowerCase()
  return haystack.includes(query)
}

type Panel = 'video' | 'notes' | 'transcript' | null

function LessonCard({ lesson }: { lesson: Lesson }) {
  const [panel, setPanel] = useState<Panel>(null)
  const size = formatSize(lesson.size_bytes)

  function toggle(next: Exclude<Panel, null>) {
    setPanel((current) => (current === next ? null : next))
  }

  return (
    <article className="challenge-row lesson-card">
      <div className="lesson-card__header">
        <div className="challenge-row__body">
          <h2>
            {lesson.title}
            {!lesson.in_schedule ? (
              <span className="verdict test-run-tag" title="Fora do horário da mentoria: alunos não veem este encontro">
                SÓ PROFESSOR
              </span>
            ) : null}
          </h2>
          {lesson.summary ? <p className="muted lesson-card__summary">{lesson.summary}</p> : null}
          {lesson.topics && lesson.topics.length > 1 ? (
            <ul className="lesson-card__topics">
              {lesson.topics.map((topic) => (
                <li key={topic}>{topic}</li>
              ))}
            </ul>
          ) : null}
          <div className="challenge-row__meta">
            <span className="muted lesson-card__date">{dateFormatter.format(new Date(lesson.recorded_at))}</span>
            {lesson.video_id ? <span className="muted">gravação{size ? ` · ${size}` : ''}</span> : null}
            {lesson.notes_id ? <span className="muted">ata do Gemini</span> : null}
            {lesson.transcript_id ? <span className="muted">transcrição</span> : null}
          </div>
        </div>
        <div className="lesson-card__actions">
          {lesson.video_id ? (
            <button type="button" className="challenge-submit" onClick={() => toggle('video')}>
              {panel === 'video' ? 'fechar vídeo' : 'assistir'}
            </button>
          ) : null}
          {lesson.notes_id ? (
            <button type="button" className="btn-secondary btn-ghost" onClick={() => toggle('notes')}>
              {panel === 'notes' ? 'fechar ata' : 'ata'}
            </button>
          ) : null}
          {lesson.transcript_id ? (
            <button type="button" className="btn-secondary btn-ghost" onClick={() => toggle('transcript')}>
              {panel === 'transcript' ? 'fechar transcrição' : 'transcrição'}
            </button>
          ) : null}
        </div>
      </div>

      {/* Only mounted while open, so the page never downloads videos nobody
          asked to watch. preload="metadata" fetches just enough to seek. */}
      {panel === 'video' && lesson.video_id ? (
        <video
          className="lesson-card__video"
          controls
          autoPlay
          preload="metadata"
          src={lessonVideoURL(lesson.video_id)}
        />
      ) : null}
      {panel === 'notes' && lesson.notes_id ? (
        <iframe
          className="lesson-card__doc"
          title={`Ata — ${lesson.title}`}
          sandbox=""
          src={lessonNotesURL(lesson.notes_id)}
        />
      ) : null}
      {panel === 'transcript' && lesson.transcript_id ? (
        <iframe
          className="lesson-card__doc"
          title={`Transcrição — ${lesson.title}`}
          sandbox=""
          src={lessonNotesURL(lesson.transcript_id)}
        />
      ) : null}
    </article>
  )
}

export function LessonsPage() {
  const [lessons, setLessons] = useState<Lesson[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState('')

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

      {!loading && !error ? (
        groups.length > 0 ? (
          groups.map((group) => (
            <section key={group.key} className="lesson-group">
              <h2 className="list-section-header lesson-group__month">{group.label}</h2>
              <div className="challenge-feed">
                {group.lessons.map((lesson) => (
                  <LessonCard key={lesson.id} lesson={lesson} />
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
