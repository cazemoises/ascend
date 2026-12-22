import type { Lesson } from '../api'

export function formatSize(bytes?: number): string | null {
  if (!bytes) return null
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1).replace('.', ',')} GB`
  return `${Math.max(1, Math.round(bytes / 1024 ** 2))} MB`
}

export function matchesLessonSearch(lesson: Lesson, query: string): boolean {
  const needle = query.trim().toLowerCase()
  if (needle === '') return true
  const haystack = [lesson.title, lesson.summary ?? '', ...(lesson.topics ?? [])].join(' ').toLowerCase()
  return haystack.includes(needle)
}

// How far this browser got into a recording. Kept in localStorage: it is a
// convenience of one device, not a record the teacher sees.
export interface Playback {
  at: number
  duration: number
}

export type PlaybackState = 'new' | 'started' | 'seen'

export function playbackState(p: Playback | null): PlaybackState {
  if (!p || !(p.duration > 0) || p.at < 10) return 'new'
  return p.at >= p.duration * 0.95 ? 'seen' : 'started'
}

// 34:07, or 1:02:09 past the hour.
export function formatClock(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = String(total % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`
}

export function playbackLabel(p: Playback | null): string {
  const state = playbackState(p)
  if (state === 'seen') return 'Vista'
  if (state === 'started' && p) return `Faltam ${Math.max(1, Math.round((p.duration - p.at) / 60))} min`
  return ''
}

const playbackKey = (lessonId: string) => `ascend.aula.${lessonId}`

export function readPlayback(lessonId: string): Playback | null {
  try {
    const raw = JSON.parse(localStorage.getItem(playbackKey(lessonId)) ?? 'null') as Playback | null
    return raw && Number.isFinite(raw.at) && Number.isFinite(raw.duration) ? raw : null
  } catch {
    return null
  }
}

export function savePlayback(lessonId: string, playback: Playback): void {
  try {
    localStorage.setItem(playbackKey(lessonId), JSON.stringify(playback))
  } catch {
    // Sem storage: só não lembra onde parou.
  }
}
