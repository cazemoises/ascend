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
