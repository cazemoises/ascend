import type { Lesson } from '../api'

export interface LessonGroup {
  key: string
  label: string
  lessons: Lesson[]
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

const monthFormatter = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' })

// Lessons arrive newest-first; month buckets keep that order. Most Meet
// recordings are untitled, so the month is a steadier grouping than the title.
export function groupByMonth(lessons: Lesson[]): LessonGroup[] {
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
