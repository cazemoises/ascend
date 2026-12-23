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
  if (!c.open) return `${plural(c.lessons, 'aula', 'aulas')}, ${plural(c.exercises, 'exercício', 'exercícios')}`
  return `${c.lessons_done} de ${plural(c.lessons, 'aula', 'aulas')}, ${c.exercises_solved} de ${plural(c.exercises, 'exercício', 'exercícios')}`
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
export function itemPath(item: Pick<CourseItem, 'kind' | 'ref'>, slug: string, lessonId: string): string {
  const back = `curso=${encodeURIComponent(slug)}&aula=${encodeURIComponent(lessonId)}`
  return item.kind === 'design' ? `/design/${item.ref}?${back}` : `/challenges/${item.ref}?${back}`
}

export function lessonPath(slug: string, lessonId: string): string {
  return `/cursos/${encodeURIComponent(slug)}/aulas/${encodeURIComponent(lessonId)}`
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

export function move<T>(list: T[], from: number, step: -1 | 1): T[] {
  const to = from + step
  if (to < 0 || to >= list.length) return list
  const next = [...list]
  ;[next[from], next[to]] = [next[to], next[from]]
  return next
}
