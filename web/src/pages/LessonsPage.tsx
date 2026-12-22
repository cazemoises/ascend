import { useEffect, useRef, useState } from 'react'

import { lessonNotesURL, lessonVideoURL, listLessons, setLessonVisibility, type Lesson } from '../api'
import { useAuth } from '../auth/useAuth'
import { ErrorState } from '../components/ErrorState'
import { IconPlay } from '../components/icons'
import { shortDate } from '../lib/attempts'
import {
  formatClock,
  formatSize,
  matchesLessonSearch,
  playbackLabel,
  playbackState,
  readPlayback,
  savePlayback,
  type Playback,
} from '../lib/lessons'
import { usePageTitle } from '../lib/usePageTitle'
import './LessonsPage.css'

const longDate = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })
const thisYear = new Date().getFullYear()

function rowDate(iso: string): string {
  const year = new Date(iso).getFullYear()
  return year === thisYear ? shortDate(iso) : `${shortDate(iso)} ${year}`
}

function badgeOf(lesson: Lesson): string | null {
  if (lesson.visible) return null
  return lesson.manual ? 'Escondida' : 'Só você vê'
}

export function LessonsPage() {
  usePageTitle('Aulas')
  const { isTeacher } = useAuth()
  const [lessons, setLessons] = useState<Lesson[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [saveError, setSaveError] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [playback, setPlayback] = useState<Record<string, Playback | null>>({})
  const featuredRef = useRef<HTMLElement>(null)

  useEffect(() => {
    let active = true
    listLessons()
      .then((data) => {
        if (!active) return
        setLessons(data)
        setPlayback(Object.fromEntries(data.map((l) => [l.id, readPlayback(l.id)])))
      })
      .catch((err) => active && setError(err instanceof Error ? err.message : 'Falha ao carregar as aulas'))
      .finally(() => active && setLoading(false))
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

  function select(lesson: Lesson) {
    setSelectedId(lesson.id)
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    featuredRef.current?.scrollIntoView({ block: 'start', behavior: reduced ? 'auto' : 'smooth' })
  }

  // Opens on the latest lesson students can watch; the teacher's own calls
  // that landed in the folder don't take the front of the page.
  const selected =
    lessons.find((l) => l.id === selectedId) ??
    lessons.find((l) => l.visible && l.video_id) ??
    lessons.find((l) => l.visible) ??
    lessons[0] ??
    null
  const filtered = lessons.filter((l) => matchesLessonSearch(l, searchQuery))

  return (
    <main className="page-shell">
      <header className="page-head page-head--bar">
        <h1>Aulas</h1>
        {lessons.length > 0 ? (
          <input
            type="search"
            aria-label="Buscar aula por assunto"
            placeholder="Buscar por assunto"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
          />
        ) : null}
      </header>

      {loading ? <p className="status-message" role="status">Carregando aulas…</p> : null}
      {error ? <ErrorState title="Não consegui carregar as aulas" message={error} /> : null}
      {!loading && !error && lessons.length === 0 ? (
        <p className="empty">Nenhuma aula gravada ainda. Elas aparecem aqui quando a gravação chega ao Drive.</p>
      ) : null}

      {selected ? (
        <section className="featured" ref={featuredRef} aria-label={`Aula: ${selected.title}`}>
          <Featured
            key={selected.id}
            lesson={selected}
            playback={playback[selected.id] ?? null}
            canManage={isTeacher}
            onProgress={(p) => {
              savePlayback(selected.id, p)
              setPlayback((current) => ({ ...current, [selected.id]: p }))
            }}
            onVisibilityChange={handleVisibilityChange}
          />
          {saveError ? <p className="status-error">{saveError}</p> : null}
        </section>
      ) : null}

      {lessons.length > 0 ? (
        <section className="lesson-list">
          <h2>{searchQuery.trim() ? 'Resultado da busca' : 'Todas as aulas'}</h2>
          <ul>
            {filtered.map((lesson) => {
              const badge = badgeOf(lesson)
              return (
                <li key={lesson.id}>
                  <button type="button" className="lesson-row" aria-pressed={lesson.id === selected?.id} onClick={() => select(lesson)}>
                    <time dateTime={lesson.recorded_at}>{rowDate(lesson.recorded_at)}</time>
                    <span className="lesson-row__title">
                      {lesson.title}
                      {badge ? <span className="lesson-row__badge">{badge}</span> : null}
                    </span>
                    <span className="lesson-row__state">
                      {lesson.video_id ? playbackLabel(playback[lesson.id] ?? null) : 'Sem gravação'}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
          {filtered.length === 0 ? <p className="status-message">Nenhuma aula fala disso. Tente outro termo.</p> : null}
        </section>
      ) : null}
    </main>
  )
}

interface FeaturedProps {
  lesson: Lesson
  playback: Playback | null
  canManage: boolean
  onProgress: (playback: Playback) => void
  onVisibilityChange: (lesson: Lesson, visible: boolean) => void
}

function Featured({ lesson, playback, canManage, onProgress, onVisibilityChange }: FeaturedProps) {
  // The video only mounts after a click, so the page never downloads a
  // recording nobody asked to watch.
  const [playing, setPlaying] = useState(false)
  const [doc, setDoc] = useState<'notes' | 'transcript' | null>(null)
  const lastSaved = useRef(0)
  const state = playbackState(playback)
  const size = formatSize(lesson.size_bytes)
  // The title is usually the first topic already; list only the others.
  const topics = (lesson.topics ?? []).filter((topic) => topic !== lesson.title)
  const date = longDate.format(new Date(lesson.recorded_at))
  const badge = badgeOf(lesson)
  const label = state === 'seen' ? 'Assistir de novo' : state === 'started' && playback ? `Continuar de ${formatClock(playback.at)}` : 'Assistir'

  function save(video: HTMLVideoElement) {
    if (!Number.isFinite(video.duration) || video.duration <= 0) return
    lastSaved.current = video.currentTime
    onProgress({ at: video.currentTime, duration: video.duration })
  }

  const docId = doc === 'notes' ? lesson.notes_id : doc === 'transcript' ? lesson.transcript_id : undefined

  return (
    <>
      <div className={lesson.video_id ? 'featured__grid' : 'featured__grid featured__grid--text'}>
        {lesson.video_id ? (
          <div className="featured__stage">
            {playing ? (
              <video
                controls
                autoPlay
                preload="metadata"
                src={lessonVideoURL(lesson.video_id)}
                onLoadedMetadata={(event) => {
                  if (state === 'started' && playback) event.currentTarget.currentTime = playback.at
                }}
                onTimeUpdate={(event) => {
                  if (Math.abs(event.currentTarget.currentTime - lastSaved.current) >= 5) save(event.currentTarget)
                }}
                onPause={(event) => save(event.currentTarget)}
              />
            ) : (
              <button type="button" className="featured__play" aria-label={`${label}: ${lesson.title}`} onClick={() => setPlaying(true)}>
                <span className="featured__icon">
                  <IconPlay />
                </span>
                <span className="featured__resume">{label}</span>
                {size && state === 'new' ? <span className="featured__size">{size}</span> : null}
                {playback && state !== 'new' ? (
                  <span className="featured__progress" aria-hidden="true" style={{ width: `${Math.min(100, (playback.at / playback.duration) * 100)}%` }} />
                ) : null}
              </button>
            )}
          </div>
        ) : null}

        <div className="featured__text">
          <div>
            <p className="muted">{date.charAt(0).toUpperCase() + date.slice(1)}</p>
            <h2>{lesson.title}</h2>
          </div>
          {lesson.summary ? <p className="featured__summary">{lesson.summary}</p> : null}
          {topics.length > 0 ? (
            <div>
              <h3>Também falamos de</h3>
              <ul>
                {topics.map((topic) => (
                  <li key={topic}>{topic}</li>
                ))}
              </ul>
            </div>
          ) : null}
          <div className="featured__actions">
            {lesson.notes_id ? (
              <button type="button" className="btn" aria-expanded={doc === 'notes'} onClick={() => setDoc(doc === 'notes' ? null : 'notes')}>
                {doc === 'notes' ? 'Fechar a ata' : 'Ler a ata'}
              </button>
            ) : null}
            {lesson.transcript_id ? (
              <button type="button" className="btn" aria-expanded={doc === 'transcript'} onClick={() => setDoc(doc === 'transcript' ? null : 'transcript')}>
                {doc === 'transcript' ? 'Fechar a transcrição' : 'Transcrição'}
              </button>
            ) : null}
            {canManage ? (
              <button type="button" className="btn btn--quiet" onClick={() => onVisibilityChange(lesson, !lesson.visible)}>
                {lesson.visible ? 'Esconder dos alunos' : 'Mostrar aos alunos'}
              </button>
            ) : null}
          </div>
          {canManage && badge ? (
            <p className="muted featured__hidden">
              {lesson.manual ? 'Você escondeu esta aula. Os alunos não veem.' : 'Fora do horário da mentoria: os alunos não veem.'}
            </p>
          ) : null}
        </div>
      </div>
      {docId ? (
        <iframe className="featured__doc disclose" title={`${doc === 'notes' ? 'Ata' : 'Transcrição'}: ${lesson.title}`} sandbox="" src={lessonNotesURL(docId)} />
      ) : null}
    </>
  )
}
