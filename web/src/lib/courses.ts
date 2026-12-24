import type { Billing, CourseItem, CourseLessonSummary, CourseSummary } from '../api'

// "Modelagem e POO na prática" → "modelagem-e-poo-na-pratica"
export function slugify(title: string): string {
  return title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

// "2027-01-22" → "22/01/2027", without going through a Date (and its time zone).
export function brDay(day: string): string {
  return day.split('-').reverse().join('/')
}

export function priceLabel(cents: number, billing: Billing): string {
  const value = (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }).replace(/\u00a0/g, ' ')
  return billing === 'monthly' ? `${value} por mês` : value
}

// What the teacher typed ("60", "59,90", "1.200,00") in cents; null when it
// isn't a price.
export function parsePrice(text: string): number | null {
  const clean = text.replace(/[R$\s.]/g, '').replace(',', '.')
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null
  return Math.round(Number(clean) * 100)
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

export function progressLine(c: Pick<CourseSummary, 'open' | 'lessons' | 'lessons_done' | 'exercises' | 'exercises_solved'>): string {
  const lessons = plural(c.lessons, 'aula', 'aulas')
  return [c.open ? `${c.lessons_done} de ${lessons}` : lessons, exercisesLine(c)].filter(Boolean).join(', ')
}

// One lesson's exercises: how many there are, and how many are solved once
// the lesson is open.
export function exercisesLine(l: Pick<CourseLessonSummary, 'open' | 'exercises' | 'exercises_solved'>): string {
  if (l.exercises === 0) return ''
  const total = plural(l.exercises, 'exercício', 'exercícios')
  return l.open ? `${l.exercises_solved} de ${total}` : total
}

// Where the student continues: the first open lesson not done yet.
export function nextLesson(outline: CourseLessonSummary[]): CourseLessonSummary | null {
  return outline.find((l) => l.open && !l.done) ?? null
}

// The exercise's page, knowing which lesson to come back to.
export function itemPath(item: Pick<CourseItem, 'kind' | 'slug'>, slug: string, lesson: string): string {
  const back = `curso=${encodeURIComponent(slug)}&aula=${encodeURIComponent(lesson)}`
  return item.kind === 'design' ? `/design/${item.slug}?${back}` : `/desafios/${item.slug}?${back}`
}

export const coursePath = (slug: string) => `/cursos/${encodeURIComponent(slug)}`

// `lesson` is its slug; an id still opens it.
export function lessonPath(slug: string, lesson: string): string {
  return `/cursos/${encodeURIComponent(slug)}/aulas/${encodeURIComponent(lesson)}`
}

// The lesson in the address of an exercise opened from a course, if any.
export function returnPath(params: URLSearchParams): string | null {
  const slug = params.get('curso')
  const lesson = params.get('aula')
  return slug && lesson ? lessonPath(slug, lesson) : null
}

// E-mails pasted from anywhere: a spreadsheet column, "Nome <e-mail>", commas.
export function parseEmails(text: string): string[] {
  const parts = text
    .split(/[\s,;<>]+/)
    .map((p) => p.trim().toLowerCase())
    .filter((p) => p.includes('@'))
  return [...new Set(parts)]
}

// Puts the item at `from` where `to` is.
export function moveTo<T>(list: T[], from: number, to: number): T[] {
  const next = [...list]
  next.splice(to, 0, ...next.splice(from, 1))
  return next
}

// Where a row dragged by `dy` would land: it takes the place of a neighbour
// once its leading edge passes the neighbour's middle.
export function dropIndex(rows: { top: number; height: number }[], from: number, dy: number): number {
  const top = rows[from].top + dy
  const bottom = top + rows[from].height
  let to = from
  while (to < rows.length - 1 && bottom > rows[to + 1].top + rows[to + 1].height / 2) to++
  while (to > 0 && top < rows[to - 1].top + rows[to - 1].height / 2) to--
  return to
}

export function move<T>(list: T[], from: number, step: -1 | 1): T[] {
  const to = from + step
  if (to < 0 || to >= list.length) return list
  const next = [...list]
  ;[next[from], next[to]] = [next[to], next[from]]
  return next
}
