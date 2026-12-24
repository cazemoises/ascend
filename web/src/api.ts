// Empty string = same-origin (production behind nginx); dev talks to the Go
// server directly.
import { BASE } from './lib/base'

// Built, the API is under the site's own path; in development, wherever .env says.
export const API_BASE_URL = import.meta.env.PROD ? BASE.slice(0, -1) : (import.meta.env.VITE_API_URL ?? 'http://localhost:8080')

export type UserRole = 'student' | 'teacher'

export interface AuthUser {
  id: string
  email: string
  // real_role never changes for the session; effective_role reflects the
  // "Ver como aluno" override (see viewAs.ts) and is what the UI should
  // gate on everywhere except the toggle's own visibility.
  real_role: UserRole
  effective_role: UserRole
  // Which optional sections this person has; absent from an older API.
  sees_recordings?: boolean
  has_courses?: boolean
  can_buy?: boolean
}

export class ApiError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export type ChallengeDifficulty = 'easy' | 'medium' | 'hard'
export const DIFFICULTY_LABELS: Record<ChallengeDifficulty, string> = {
  easy: 'Fácil',
  medium: 'Médio',
  hard: 'Difícil',
}
export type SubmissionLanguage = 'python' | 'go' | 'javascript' | 'sql' | 'csharp' | 'cpp'

export interface SampleTestCase {
  input: string
  expected_output: string
  ordinal: number
}

export interface Challenge {
  id: string
  slug: string
  title: string
  description: string
  difficulty: ChallengeDifficulty
  time_limit_ms: number
  memory_limit_mb: number
  notes: string | null
  starter_code: string | null
  // Per-language override of starter_code: when a key is present for the
  // student's chosen language, its marker-delimited stub/harness is used
  // instead of starter_code (which only ever holds one language's harness).
  // Absent/undefined for every challenge that predates this field.
  starter_code_by_language?: Partial<Record<SubmissionLanguage, string>> | null
  // null: the student picks. Otherwise the server only takes this one.
  language: SubmissionLanguage | null
  sql_schema: string | null
  collection_id: string | null
  sample_test_cases: SampleTestCase[]
  created_at: string
  updated_at: string
  // Whether the current viewer has an accepted, non-test-run submission for
  // this challenge. Present on GET /challenges and GET /challenges/:id;
  // absent on create/update responses.
  solved?: boolean
  // Join-derived display value, only present on GET /challenges (absent
  // elsewhere, and null on that endpoint too when collection_id is null).
  collection_title?: string | null
  // Join-derived (through the challenge's collection) — a challenge has no
  // group_id column of its own. Same presence/null rules as
  // collection_title: only on GET /challenges, null when there's no group.
  group_id?: string | null
  group_title?: string | null
}

export interface ChallengeCollection {
  id: string
  teacher_id: string
  title: string
  ordinal: number
  group_id: string | null
  created_at: string
  updated_at: string
}

// No updated_at — unlike ChallengeCollection, nothing about a group after
// creation is ever surfaced with a last-modified timestamp.
export interface ChallengeGroup {
  id: string
  teacher_id: string
  title: string
  ordinal: number
  created_at: string
}

export interface SubmissionSummary {
  id: string
  status: string
  language: SubmissionLanguage
  is_test_run: boolean
  created_at: string
}

export interface Submission {
  is_test_run: boolean
  id: string
  challenge_id: string
  language: SubmissionLanguage
  source_code: string
  status: string
  exec_time_ms: number | null
  memory_peak_mb: number | null
  stderr: string | null
  // Only non-null on a wrong_answer verdict — the failing case's actual vs.
  // expected output.
  stdout: string | null
  expected_output: string | null
  // failed_input is only non-null when the failing case is a sample
  // (failed_is_sample true) — a hidden case's input is never sent by the
  // backend at all, not just hidden here. failed_is_sample is tri-state:
  // false means "hidden case, show a notice instead"; null means "this
  // submission predates the column, show neither the input nor the notice"
  // — those two read the same on failed_input alone, so check this first.
  failed_input: string | null
  failed_is_sample: boolean | null
  passed_count: number | null
  total_test_cases: number | null
  time_limit_ms: number
  memory_limit_mb: number
  created_at: string
  updated_at: string
}

export interface CreateSubmissionRequest {
  language: SubmissionLanguage
  source_code: string
}

export interface CreateSubmissionResponse {
  submission_id: string
}

// "Ver como aluno": a real teacher's own client-side UI preference, never a
// security boundary (the backend independently ignores X-View-As from
// anyone whose real role isn't teacher). Persisted so it survives reloads.
const VIEW_AS_STORAGE_KEY = 'ascend:viewAsStudent'

export function getViewAsStudent(): boolean {
  return localStorage.getItem(VIEW_AS_STORAGE_KEY) === 'true'
}

export function setViewAsStudent(value: boolean): void {
  if (value) {
    localStorage.setItem(VIEW_AS_STORAGE_KEY, 'true')
  } else {
    localStorage.removeItem(VIEW_AS_STORAGE_KEY)
  }
}

async function requestJSON<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers)
  if (init?.body != null && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }
  if (getViewAsStudent()) {
    headers.set('X-View-As', 'student')
  }

  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}${path}`, { ...init, headers })
  } catch {
    // The browser's own message ("Failed to fetch") says nothing to a student.
    throw new ApiError(0, 'O servidor não respondeu. Confira sua internet e tente de novo em um minuto.')
  }

  if (!response.ok) {
    let message = `O servidor respondeu com erro (${response.status}). Tente de novo em um minuto.`
    const body = await response.text()
    try {
      const payload = JSON.parse(body) as { error?: string }
      if (payload.error) {
        message = payload.error
      }
    } catch {
      if (body) {
        message = body
      }
    }
    throw new ApiError(response.status, message)
  }

  if (response.status === 204) {
    return undefined as T
  }

  return (await response.json()) as T
}

export interface CreateChallengeInput {
  slug: string
  title: string
  description: string
  difficulty: ChallengeDifficulty
  time_limit_ms?: number
  memory_limit_mb?: number
  notes?: string | null
  starter_code?: string | null
  starter_code_by_language?: Partial<Record<SubmissionLanguage, string>> | null
  language?: SubmissionLanguage | null
  sql_schema?: string | null
  collection_id?: string | null
}

export function createChallenge(body: CreateChallengeInput) {
  return requestJSON<Omit<Challenge, 'sample_test_cases'>>('/api/v1/challenges', {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export interface CreateTestCaseInput {
  input: string
  expected_output: string
  is_sample: boolean
  order_matters: boolean
}

export interface TestCase extends CreateTestCaseInput {
  id: string
  challenge_id: string
  ordinal: number
}

export function createTestCase(challengeId: string, body: CreateTestCaseInput) {
  return requestJSON<TestCase>(`/api/v1/challenges/${challengeId}/test-cases`, {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export function updateChallenge(id: string, body: CreateChallengeInput) {
  return requestJSON<Omit<Challenge, 'sample_test_cases'>>(`/api/v1/challenges/${id}`, {
    method: 'PUT',
    body: JSON.stringify(body),
  })
}

export interface ImportTestCaseInput {
  input?: string
  expected_output: string
  is_sample?: boolean
  ordinal?: number
  order_matters?: boolean
}

export interface ImportChallengeInput extends CreateChallengeInput {
  test_cases?: ImportTestCaseInput[]
}

export interface ImportChallengesInput {
  challenges: ImportChallengeInput[]
  // Links every challenge in the batch to this collection (matched
  // case-insensitively against the teacher's own collections, created if
  // none matches) — a whole import normally belongs to one collection.
  collection_title?: string | null
}

export interface ChallengeWithTestCases extends Omit<Challenge, 'sample_test_cases'> {
  test_cases: TestCase[]
}

export function importChallenges(body: ImportChallengesInput) {
  return requestJSON<ChallengeWithTestCases[]>('/api/v1/challenges/import', {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export function listTestCases(challengeId: string) {
  return requestJSON<TestCase[]>(`/api/v1/challenges/${challengeId}/test-cases`)
}

export function listChallengeCollections() {
  return requestJSON<ChallengeCollection[]>('/api/v1/challenge-collections')
}

export interface ChallengeCollectionInput {
  title: string
  // Omitted on create means "next available ordinal"; required on update
  // (the backend defaults a missing value to 0, which would silently reset
  // the collection's position) — always pass the collection's current
  // ordinal when only renaming it.
  ordinal?: number
  // null means "no group". Same rule as ordinal: on update, always pass
  // the collection's current group_id when not deliberately changing it,
  // or omitting it would silently clear the group.
  group_id?: string | null
}

export function createChallengeCollection(body: ChallengeCollectionInput) {
  return requestJSON<ChallengeCollection>('/api/v1/challenge-collections', {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export function updateChallengeCollection(id: string, body: Required<ChallengeCollectionInput>) {
  return requestJSON<ChallengeCollection>(`/api/v1/challenge-collections/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(body),
  })
}

export function listChallengeGroups() {
  return requestJSON<ChallengeGroup[]>('/api/v1/challenge-groups')
}

export interface ChallengeGroupInput {
  title: string
  // Same "omitted on create = next available, required on update" rule as
  // ChallengeCollectionInput.ordinal.
  ordinal?: number
}

export function createChallengeGroup(body: ChallengeGroupInput) {
  return requestJSON<ChallengeGroup>('/api/v1/challenge-groups', {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export function updateChallengeGroup(id: string, body: Required<ChallengeGroupInput>) {
  return requestJSON<ChallengeGroup>(`/api/v1/challenge-groups/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(body),
  })
}

export function reorderChallengeGroups(items: { id: string; ordinal: number }[]) {
  return requestJSON<void>('/api/v1/challenge-groups/reorder', {
    method: 'PATCH',
    body: JSON.stringify({ items }),
  })
}

export function reorderChallengeCollections(items: { id: string; ordinal: number }[]) {
  return requestJSON<void>('/api/v1/challenge-collections/reorder', {
    method: 'PATCH',
    body: JSON.stringify({ items }),
  })
}

export function replaceTestCases(challengeId: string, testCases: CreateTestCaseInput[]) {
  return requestJSON<TestCase[]>(`/api/v1/challenges/${challengeId}/test-cases`, {
    method: 'PUT',
    body: JSON.stringify({ test_cases: testCases }),
  })
}

// fetchMe resolves the caller's identity from the Remote-Email header the
// Pangolin proxy sets on every request — there is no login form or token.
// Rejects with a 401 ApiError when Pangolin (or DEV_FAKE_EMAIL locally)
// didn't identify a caller.
// Whether this address signs people in by itself.
export const getLoginOptions = () => requestJSON<{ google: boolean }>('/api/v1/auth/options')
export const signOut = () => send<void>('POST', '/api/v1/login/sair')

export function fetchMe() {
  return requestJSON<AuthUser>('/api/v1/auth/me')
}

// Walks every page of GET /api/v1/challenges (server caps limit at 100) and
// concatenates them — ChallengeList renders the whole catalog with no
// pagination UI of its own, so it needs every challenge regardless of how
// many pages that takes, not just the first page's default 50.
export async function listChallenges() {
  const pageSize = 100
  const all: Challenge[] = []
  let offset = 0
  for (;;) {
    const page = await requestJSON<Challenge[]>(
      `/api/v1/challenges?limit=${pageSize}&offset=${offset}`,
    )
    all.push(...page)
    if (page.length < pageSize) break
    offset += pageSize
  }
  return all
}

export function getChallenge(id: string) {
  return requestJSON<Challenge>(`/api/v1/challenges/${id}`)
}

export function createSubmission(challengeId: string, body: CreateSubmissionRequest) {
  return requestJSON<CreateSubmissionResponse>(`/api/v1/challenges/${challengeId}/submissions`, {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export interface UserSubmission {
  id: string
  challenge_id: string
  challenge_title: string
  language: SubmissionLanguage
  status: string
  is_test_run: boolean
  created_at: string
  passed_count: number | null
  total_test_cases: number | null
}

export interface SubmissionHistoryResponse {
  items: UserSubmission[]
  next_cursor: string | null
}

export function listMySubmissions(cursor?: string, limit = 20) {
  const params = new URLSearchParams({ limit: String(limit) })
  if (cursor !== undefined) {
    params.set('cursor', cursor)
  }
  return requestJSON<SubmissionHistoryResponse>(`/api/v1/submissions?${params.toString()}`)
}

export function getSubmission(submissionId: string) {
  return requestJSON<Submission>(`/api/v1/submissions/${submissionId}`)
}

export function listChallengeSubmissions(challengeId: string) {
  return requestJSON<SubmissionSummary[]>(`/api/v1/challenges/${challengeId}/submissions`)
}

export interface LastSubmissionCode {
  language: SubmissionLanguage
  source_code: string
  created_at: string
}

// 404s when the caller has never submitted to this challenge — callers
// should catch and fall back to starter_code, not surface it as an error.
export function getLastSubmission(challengeId: string) {
  return requestJSON<LastSubmissionCode>(`/api/v1/challenges/${challengeId}/submissions/last`)
}

export interface StatsBucket {
  up_to_ms: number
  count: number
}

export interface ChallengeStats {
  total_runs: number
  user_best_ms: number | null
  faster_than_pct: number | null
  buckets: StatsBucket[]
}

export function getChallengeStats(challengeId: string) {
  return requestJSON<ChallengeStats>(`/api/v1/challenges/${challengeId}/stats`)
}

export interface SubmissionAttempt {
  submission_id: string
  verdict: string
  created_at: string
  language: string
  exec_time_ms: number | null
  passed_count: number | null
  total_test_cases: number | null
}

export interface StudentChallengeSummary {
  challenge_id: string
  challenge_title: string
  attempts: SubmissionAttempt[]
  total_attempts: number
  accepted_count: number
  wrong_answer_count: number
  runtime_error_count: number
  timeout_count: number
}

export interface StudentStats {
  total_submissions: number
  challenges_attempted: number
  challenges_accepted: number
  avg_attempts_to_solve: number | null
  unresolved_challenges: number
  recurring_difficulties: number
  wrong_answer_count: number
  runtime_error_count: number
  timeout_count: number
}

export interface StudentOverview {
  student_id: string
  email: string
  weekly_progress: { week_start: string; attempts: number; newly_solved: number }[]
  stats: StudentStats
  challenges: StudentChallengeSummary[]
}

export function getStudentsOverview() {
  return requestJSON<StudentOverview[]>('/api/v1/teacher/students-overview')
}

// Aulas gravadas (Google Drive via API). O vídeo toca no player do Google,
// direto do Drive; a ata é uma URL carregada por <iframe>, com a identidade
// vinda do cookie do Pangolin.
export interface Lesson {
  id: string
  title: string
  recorded_at: string
  video_id?: string
  notes_id?: string
  transcript_id?: string
  size_bytes?: number
  // Lidos da ata do Gemini, quando existe.
  summary?: string
  topics?: string[]
  // Se os alunos veem a aula: escolha manual do professor (manual=true) ou,
  // sem escolha, a regra de horário. Alunos só recebem as visíveis.
  visible: boolean
  manual?: boolean
}
export function listLessons() { return requestJSON<Lesson[]>('/api/v1/lessons') }
export interface LessonPlayback {
  embed_url: string
  drive_url: string
  // false: o Ascend não conseguiu garantir que a pessoa pode abrir o vídeo.
  shared: boolean
  // Só para o professor: conta que precisa ser editora da pasta no Drive.
  share_with?: string
}
// Libera a gravação no Drive para quem pediu e devolve o endereço do player.
export function playLesson(videoID: string) {
  return requestJSON<LessonPlayback>(`/api/v1/lessons/${encodeURIComponent(videoID)}/play`, { method: 'POST' })
}
// visible=null volta a aula pra regra automática de horário. Só professor.
export function setLessonVisibility(lessonID: string, visible: boolean | null) {
  return requestJSON<{ warning?: string } | undefined>(`/api/v1/lessons/${encodeURIComponent(lessonID)}/visibility`, {
    method: 'PUT',
    body: JSON.stringify({ visible }),
  })
}
export function lessonNotesURL(fileID: string): string { return `${API_BASE_URL}/api/v1/lessons/${encodeURIComponent(fileID)}/notes` }

// Design de domínio (DDD/POO): casos abertos em quatro etapas.
export interface DesignProgress { marked: boolean; built: boolean; guarded: boolean; solved: boolean }
export interface DesignCaseSummary { slug: string; title: string; summary: string; challenge_id: string | null; progress: DesignProgress }
export interface MarkFeedback { key: string; chosen: string; accept: string[]; correct: boolean; why: string }
export interface MarkResult { correct: number; total: number; items: MarkFeedback[] }
export interface DesignCaseDetail {
  slug: string
  title: string
  summary: string
  context: string
  concepts: { key: string }[]
  kinds: string[]
  rules: { key: string; text: string }[]
  challenge_id: string | null
  marks: Record<string, string>
  feedback: MarkResult | null
  exercise: DesignExercise
  progress: DesignProgress
  reference_code: string
}
// class, why and answer are only there once the student got the item right.
export interface DesignPiece { key: string; label: string; part: 'dado' | 'acao'; class?: string; why?: string; misses: number }
export interface DesignDecision {
  rule: string
  question: string
  options: { key: string; text: string; code?: string }[]
  answer?: string
  why?: string
  misses: number
}
export interface DesignExercise {
  classes: { key: string; name: string; kind: string; about: string }[]
  pieces: DesignPiece[]
  decisions: DesignDecision[]
  code_note: string
}
export interface DesignVerdict { correct: boolean; text: string }

const designPath = (slug: string) => `/api/v1/design/cases/${encodeURIComponent(slug)}`
export function listDesignCases() { return requestJSON<DesignCaseSummary[]>('/api/v1/design/cases') }
export function getDesignCase(slug: string) { return requestJSON<DesignCaseDetail>(designPath(slug)) }
export function saveDesignMarks(slug: string, marks: Record<string, string>) {
  return requestJSON<MarkResult>(`${designPath(slug)}/marks`, { method: 'PUT', body: JSON.stringify({ marks }) })
}
const designAnswers = (slug: string, step: 'montar' | 'proteger') => `${designPath(slug)}/steps/${step}/answers`
export function answerDesign(slug: string, step: 'montar' | 'proteger', item: string, choice: string) {
  return requestJSON<DesignVerdict>(designAnswers(slug, step), { method: 'POST', body: JSON.stringify({ item, choice }) })
}
export function resetDesignStep(slug: string, step: 'montar' | 'proteger') {
  return requestJSON<void>(designAnswers(slug, step), { method: 'DELETE' })
}

// The commit the API is running; the site knows its own from the build.
export function getApiVersion() {
  return requestJSON<{ version: string }>('/api/v1/version')
}

// ---------- Cursos e turmas ----------

export type Billing = 'monthly' | 'once'

export interface Purchase {
  // pending: never paid; canceled: no more charges, but paid_until still holds.
  status: 'pending' | 'active' | 'canceled'
  billing: Billing
  price_cents: number
  paid: boolean
  paid_until: string | null
  // The oldest unpaid charge; empty when there is none.
  invoice_url: string
  invoice_due: string | null
}
export interface Sale extends Purchase {
  course_title: string
  email: string
  created_at: string
}

export interface CourseSummary {
  slug: string
  // Absent from an older API; null when not sold through the site.
  price_cents?: number | null
  billing: Billing
  title: string
  tagline: string
  published: boolean
  // Whether the viewer may open its lessons.
  open: boolean
  expires_on: string | null
  lessons: number
  lessons_done: number
  exercises: number
  exercises_solved: number
}
export interface CourseLessonSummary {
  id: string
  // Names the lesson in its address.
  slug: string
  title: string
  summary: string
  minutes: number
  published: boolean
  preview: boolean
  // A picture of the site, relative to its address; empty when there's none.
  cover: string
  open: boolean
  has_video: boolean
  done: boolean
  exercises: number
  exercises_solved: number
}
export interface CourseDetail extends CourseSummary {
  description: string
  offer: string
  // null: not sold through the site.
  price_cents: number | null
  billing: Billing
  requested: boolean
  outline: CourseLessonSummary[]
}
export interface CourseItem {
  kind: 'challenge' | 'design'
  // Challenge id, or design case slug.
  ref: string
  // Names it in the address.
  slug: string
  title: string
  difficulty?: ChallengeDifficulty
  solved: boolean
  course_only: boolean
}
// answer and why only come once the student got it right.
export interface QuizQuestion {
  key: string
  type: 'choice' | 'order'
  prompt: string
  pieces: { key: string; text: string }[]
  answer: string[] | null
  why: string
  solved: boolean
}
export interface CourseLesson extends CourseLessonSummary {
  course_slug: string
  course_title: string
  notes: string
  items: CourseItem[]
  quiz: QuizQuestion[]
  // Only for the teacher.
  video_link?: string
}
export interface CoursePlayback {
  kind: 'drive' | 'youtube'
  embed_url: string
  link?: string
  share_with?: string
}
export interface CourseInput {
  slug: string
  title: string
  tagline: string
  description: string
  offer: string
  price_cents: number | null
  billing: Billing
  published: boolean
}
export interface CourseLessonInput {
  title: string
  summary: string
  notes: string
  minutes: number
  published: boolean
  preview: boolean
  video_link: string
  items: Pick<CourseItem, 'kind' | 'ref' | 'course_only'>[]
}
export interface ClassMember {
  email: string
  expires_on: string | null
  active: boolean
  joined: boolean
}
export interface StudentClass {
  id: string
  name: string
  sees_recordings: boolean
  courses: string[]
  members: ClassMember[]
}
export interface CourseRequest {
  course_slug: string
  course_title: string
  user_id: string
  email: string
  created_at: string
}

const send = <T>(method: string, path: string, body?: unknown) =>
  requestJSON<T>(path, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })
const coursePath = (slug: string) => `/api/v1/courses/${encodeURIComponent(slug)}`
const courseLessonPath = (slug: string, id: string) => `${coursePath(slug)}/lessons/${encodeURIComponent(id)}`

export const listCourses = () => requestJSON<CourseSummary[]>('/api/v1/courses')
export const getCourse = (slug: string) => requestJSON<CourseDetail>(coursePath(slug))
export const requestCourse = (slug: string) => send<void>('POST', `${coursePath(slug)}/request`)
export const getPurchase = (slug: string) => requestJSON<Purchase | null>(`${coursePath(slug)}/purchase`)
export const buyCourse = (slug: string, payer: { name: string; cpf: string }) =>
  send<Purchase>('POST', `${coursePath(slug)}/purchase`, payer)
export const cancelPurchase = (slug: string) => send<void>('DELETE', `${coursePath(slug)}/purchase`)
export const listSales = () => requestJSON<Sale[]>('/api/v1/sales')

// Only answered in homologação: who a tester can be.
export const listTestPeople = () => requestJSON<{ email: string; role: UserRole }[]>('/api/v1/test-people')

export const getCourseLesson = (slug: string, id: string) => requestJSON<CourseLesson>(courseLessonPath(slug, id))
export const playCourseLesson = (slug: string, id: string) =>
  send<CoursePlayback>('POST', `${courseLessonPath(slug, id)}/play`)
export const setCourseLessonDone = (slug: string, id: string, done: boolean) =>
  send<void>('PUT', `${courseLessonPath(slug, id)}/done`, { done })

export const answerQuiz = (slug: string, id: string, question: string, answer: string[]) =>
  send<{ correct: boolean; text: string }>('POST', `${courseLessonPath(slug, id)}/quiz/${encodeURIComponent(question)}`, { answer })

export const createCourse = (input: CourseInput) => send<{ slug: string }>('POST', '/api/v1/courses', input)
export const updateCourse = (slug: string, input: CourseInput) => send<{ slug: string }>('PUT', coursePath(slug), input)
export const deleteCourse = (slug: string) => send<void>('DELETE', coursePath(slug))
export const saveCourseLesson = (slug: string, id: string | null, input: CourseLessonInput) =>
  id
    ? send<{ id: string; warning?: string }>('PUT', courseLessonPath(slug, id), input)
    : send<{ id: string; warning?: string }>('POST', `${coursePath(slug)}/lessons`, input)
export const deleteCourseLesson = (slug: string, id: string) => send<void>('DELETE', courseLessonPath(slug, id))
export const orderCourseLessons = (slug: string, ids: string[]) =>
  send<void>('PUT', `${coursePath(slug)}/lessons/order`, { ids })

export const listClasses = () => requestJSON<StudentClass[]>('/api/v1/classes')
export const saveClass = (id: string | null, input: Pick<StudentClass, 'name' | 'sees_recordings' | 'courses'>) =>
  send<{ id: string }>(id ? 'PUT' : 'POST', id ? `/api/v1/classes/${id}` : '/api/v1/classes', {
    name: input.name,
    sees_recordings: input.sees_recordings,
    courses: input.courses,
  })
export const deleteClass = (id: string) => send<void>('DELETE', `/api/v1/classes/${id}`)
export const addClassMembers = (id: string, emails: string[], expiresOn: string | null) =>
  send<void>('POST', `/api/v1/classes/${id}/members`, { emails, expires_on: expiresOn })
export const removeClassMember = (id: string, email: string) =>
  send<void>('DELETE', `/api/v1/classes/${id}/members/${encodeURIComponent(email)}`)
export const listCourseRequests = () => requestJSON<CourseRequest[]>('/api/v1/course-requests')
export const approveCourseRequest = (request: CourseRequest, classId: string, expiresOn: string | null) =>
  send<void>('POST', '/api/v1/course-requests/approve', {
    course_slug: request.course_slug,
    user_id: request.user_id,
    class_id: classId,
    expires_on: expiresOn,
  })
export const dismissCourseRequest = (request: CourseRequest) =>
  send<void>('DELETE', `/api/v1/course-requests/${encodeURIComponent(request.course_slug)}/${request.user_id}`)
