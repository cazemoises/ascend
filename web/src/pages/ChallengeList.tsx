import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'

import {
  createChallenge,
  createChallengeCollection,
  createChallengeGroup,
  DIFFICULTY_LABELS,
  getChallenge,
  importChallenges,
  listChallengeCollections,
  listChallengeGroups,
  listChallenges,
  listTestCases,
  replaceTestCases,
  reorderChallengeCollections,
  reorderChallengeGroups,
  updateChallenge,
  updateChallengeCollection,
  updateChallengeGroup,
  type Challenge,
  type ChallengeCollection,
  type ChallengeDifficulty,
  type ChallengeGroup,
  type ChallengeLanguage,
  type ImportChallengesInput,
  type SampleTestCase,
  type SubmissionLanguage,
} from '../api'
import { useAuth } from '../auth/useAuth'
import { ErrorState } from '../components/ErrorState'
import { IconCheck } from '../components/icons'
import { SampleIO } from '../components/SampleIO'
import { TelemetryChip } from '../components/TelemetryChip'
import { LANGUAGE_LABELS } from '../lib/languages'
import { usePageTitle } from '../lib/usePageTitle'
import { readCollapsed, saveCollapsed, setAll, toggle } from '../lib/collapsed'
import {
  buildTracks,
  defaultTrack,
  firstUnsolved,
  progressOf,
  railSteps,
  summaryLine,
  trackProgress,
  type Level,
  type Track,
} from '../lib/tracks'

type TestCaseDraft = {
  input: string
  expected_output: string
  is_sample: boolean
  order_matters: boolean
}

// '' means today's multi-language behavior (student picks a tab); 'sql'
// marks the challenge as SQL-only. The scope is deliberately just these two
// options — not a generic per-language restriction.
type LanguageDraft = '' | ChallengeLanguage

const EMPTY_DRAFT = {
  slug: '',
  title: '',
  description: '',
  difficulty: 'easy' as ChallengeDifficulty,
  time_limit_ms: '2000',
  memory_limit_mb: '256',
  starter_code: '',
  language: '' as LanguageDraft,
  sql_schema: '',
  collection_id: '',
}

const EMPTY_TEST_CASE: TestCaseDraft = {
  input: '',
  expected_output: '',
  is_sample: false,
  order_matters: false,
}

const DIFFICULTY_FILTER_OPTIONS: ChallengeDifficulty[] = ['easy', 'medium', 'hard']
const LANGUAGE_FILTER_OPTIONS: SubmissionLanguage[] = ['python', 'javascript', 'go', 'sql', 'csharp', 'cpp']

type JsonImportPreview = {
  collectionTitle: string
  challenges: { title: string; difficulty: string; language: string; testCaseCount: number }[]
}

// Reads only what the preview needs to display — the backend is the sole
// source of truth for shape/business validation.
function toImportPreview(raw: unknown): JsonImportPreview {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const challengesRaw = Array.isArray(obj.challenges) ? obj.challenges : []
  return {
    collectionTitle: typeof obj.collection_title === 'string' ? obj.collection_title : '',
    challenges: challengesRaw.map((raw) => {
      const ch = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
      const testCases = Array.isArray(ch.test_cases) ? ch.test_cases : []
      return {
        title: typeof ch.title === 'string' ? ch.title : '',
        difficulty: typeof ch.difficulty === 'string' ? ch.difficulty : '',
        language: typeof ch.language === 'string' ? ch.language : 'multi-linguagem',
        testCaseCount: testCases.length,
      }
    }),
  }
}

const TRACK_STORAGE_KEY = 'ascend.trilha'

function readSavedTrack(): string | null {
  try {
    return localStorage.getItem(TRACK_STORAGE_KEY)
  } catch {
    return null
  }
}

// A challenge with no pinned language accepts every language the solve
// page offers (keep in sync with ChallengePage's LANGUAGES).
function acceptedLanguages(challenge: Challenge): SubmissionLanguage[] {
  if (challenge.language) return [challenge.language]
  return ['python', 'go', 'javascript', 'csharp', 'cpp']
}

function matchesFilters(
  challenge: Challenge,
  query: string,
  difficulty: ChallengeDifficulty | '',
  language: SubmissionLanguage | '',
): boolean {
  const q = query.trim().toLowerCase()
  if (q !== '' && !challenge.title.toLowerCase().includes(q)) return false
  if (difficulty !== '' && challenge.difficulty !== difficulty) return false
  if (language !== '' && !acceptedLanguages(challenge).includes(language)) return false
  return true
}

function IconEdit() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
    </svg>
  )
}

function IconChevron({ up }: { up?: boolean }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points={up ? '6 15 12 9 18 15' : '6 9 12 15 18 9'} />
    </svg>
  )
}

function plural(n: number, one: string, many: string) {
  return n === 1 ? one : many
}

// The next open challenge, unfolded in its place on the rail: statement,
// one example and the only primary button of the page.
function NextChallenge({ challenge }: { challenge: Challenge }) {
  const [sample, setSample] = useState<SampleTestCase | null>(null)

  // The list doesn't carry examples; without one the card just skips it.
  useEffect(() => {
    let active = true
    getChallenge(challenge.id)
      .then((full) => active && setSample(full.sample_test_cases[0] ?? null))
      .catch(() => {})
    return () => {
      active = false
    }
  }, [challenge.id])

  const short = sample && sample.input.length + sample.expected_output.length <= 240
  return (
    <div className="next">
      <div>
        <h4 className="next__title">{challenge.title}</h4>
        <p className="next__text">{summaryLine(challenge.description, 220)}</p>
      </div>
      {short ? <SampleIO input={sample.input} output={sample.expected_output} sql={challenge.language === 'sql'} /> : null}
      <div className="next__go">
        <Link className="btn btn--primary" to={`/challenges/${challenge.id}`}>
          Resolver
        </Link>
        <span className="muted">
          {DIFFICULTY_LABELS[challenge.difficulty]}
          {challenge.language ? `, em ${LANGUAGE_LABELS[challenge.language]}` : ''}
        </span>
      </div>
    </div>
  )
}

// One level of a trilha: its name on the left, a rail with one node per
// challenge on the right. The green part is what the student already
// walked; it draws itself down to the next challenge, one segment after
// the other (--seg orders the animation).
function LevelSteps({
  level,
  nextId,
  showHead,
  collapsed,
  onToggle,
  onEdit,
}: {
  level: Level
  // The first open challenge of the whole trilha, not of this level.
  nextId: string | null
  showHead: boolean
  collapsed: boolean
  // Absent in search results, which are always open.
  onToggle?: () => void
  onEdit: ((challenge: Challenge) => void) | null
}) {
  const progress = progressOf(level.challenges)
  const rail = railSteps(level.challenges)

  const stepsId = `nivel-${level.key}`
  const count = `Nível ${level.number}, ${progress.solved} de ${progress.total}`

  return (
    <li className={`level ${showHead ? '' : 'level--bare'} ${collapsed ? 'is-collapsed' : ''}`}>
      {showHead && onToggle ? (
        <h3 className="level__head">
          <button type="button" className="level__toggle" aria-expanded={!collapsed} aria-controls={stepsId} onClick={onToggle}>
            <IconChevron />
            <span className="level__name">{level.name}</span>
            <span className="level__count">{count}</span>
          </button>
        </h3>
      ) : showHead ? (
        <div className="level__head">
          <h3>{level.name}</h3>
          <p>{count}</p>
        </div>
      ) : null}
      {collapsed ? (
        <div className="level__dots" aria-hidden="true">
          {level.challenges.map((c) => (
            <span key={c.id} className={c.solved ? 'is-solved' : ''} />
          ))}
        </div>
      ) : null}
      <ol className="steps" id={stepsId} hidden={collapsed}>
        {level.challenges.map((challenge, i) => {
          const { railIn, railOut, inSeg, nodeSeg, outSeg } = rail[i]
          const isNext = challenge.id === nextId
          const state = challenge.solved ? 'step step--solved' : isNext ? 'step step--next' : 'step'
          const seg = (n: number) => ({ '--seg': n }) as React.CSSProperties
          return (
            <li key={challenge.id} className={state} style={seg(nodeSeg)}>
              {railIn ? <span className="step__rail step__rail--in" style={seg(inSeg)} aria-hidden="true" /> : null}
              {railOut ? <span className="step__rail step__rail--out" style={seg(outSeg)} aria-hidden="true" /> : null}
              <span className="step__node" aria-hidden="true">
                {challenge.solved ? <IconCheck /> : null}
              </span>
              {isNext ? (
                <NextChallenge challenge={challenge} />
              ) : (
                <div className="step__row">
                  <Link to={`/challenges/${challenge.id}`}>
                    {challenge.title}
                    {challenge.solved ? <span className="sr-only"> (resolvido)</span> : null}
                  </Link>
                  <span className="step__meta">{DIFFICULTY_LABELS[challenge.difficulty]}</span>
                  {onEdit ? (
                    <button type="button" className="icon-btn" title="Editar desafio" aria-label={`Editar ${challenge.title}`} onClick={() => onEdit(challenge)}>
                      <IconEdit />
                    </button>
                  ) : null}
                </div>
              )}
            </li>
          )
        })}
      </ol>
    </li>
  )
}

function TrackLevels({
  track,
  unfoldNext,
  collapsible = false,
  onEdit,
}: {
  track: Track
  unfoldNext: boolean
  collapsible?: boolean
  onEdit: ((challenge: Challenge) => void) | null
}) {
  const [saved, setSaved] = useState(readCollapsed)
  const keys = track.levels.map((l) => l.key)
  const canCollapse = collapsible && track.levels.length > 1
  const collapsed = canCollapse ? saved : []
  const allCollapsed = keys.every((k) => collapsed.includes(k))

  function change(next: string[]) {
    setSaved(next)
    saveCollapsed(next)
  }

  const showHeads = track.levels.length > 1 || track.levels[0]?.name !== ''
  const nextId = unfoldNext ? (firstUnsolved(track)?.id ?? null) : null
  return (
    <>
      {canCollapse ? (
        <div className="levels__bar">
          <button type="button" className="link-btn" onClick={() => change(setAll(saved, keys, !allCollapsed))}>
            {allCollapsed ? 'Expandir todos os níveis' : 'Recolher todos os níveis'}
          </button>
        </div>
      ) : null}
      <ol className="levels">
        {track.levels.map((level) => (
          <LevelSteps
            key={level.key}
            level={level}
            nextId={nextId}
            showHead={showHeads}
            collapsed={collapsed.includes(level.key)}
            onToggle={canCollapse ? () => change(toggle(saved, level.key)) : undefined}
            onEdit={onEdit}
          />
        ))}
      </ol>
    </>
  )
}

// The trilhas as tabs. One underline glides to the chosen tab.
function TrackTabs({ tracks, activeKey, onSelect }: { tracks: Track[]; activeKey: string; onSelect: (key: string) => void }) {
  const listRef = useRef<HTMLDivElement>(null)
  const barRef = useRef<HTMLSpanElement>(null)

  useLayoutEffect(() => {
    function place() {
      const tab = listRef.current?.querySelector<HTMLElement>('[aria-selected="true"]')
      if (!tab || !barRef.current) return
      barRef.current.style.left = `${tab.offsetLeft}px`
      barRef.current.style.width = `${tab.offsetWidth}px`
    }
    place()
    // The web font changes the tab widths when it arrives.
    void document.fonts.ready.then(place)
    window.addEventListener('resize', place)
    return () => window.removeEventListener('resize', place)
  }, [activeKey, tracks])

  function move(from: number, step: number) {
    const next = tracks[(from + step + tracks.length) % tracks.length]
    onSelect(next.key)
    document.getElementById(`aba-${next.key}`)?.focus()
  }

  return (
    <div className="track-tabs" role="tablist" aria-label="Trilhas" ref={listRef}>
      {tracks.map((track, i) => {
        const p = trackProgress(track)
        const selected = track.key === activeKey
        return (
          <button
            key={track.key}
            type="button"
            role="tab"
            id={`aba-${track.key}`}
            aria-selected={selected}
            aria-controls="trilha-ativa"
            tabIndex={selected ? 0 : -1}
            className="track-tab"
            onClick={() => onSelect(track.key)}
            onKeyDown={(event) => {
              if (event.key === 'ArrowRight') move(i, 1)
              if (event.key === 'ArrowLeft') move(i, -1)
            }}
          >
            {track.title}{' '}
            <span className="track-tab__count">
              {p.solved}/{p.total}
            </span>
          </button>
        )
      })}
      <span className="track-tabs__bar" ref={barRef} aria-hidden="true" />
    </div>
  )
}

// The page's own shape while it loads, with a light walking down the rail.
function TrailSkeleton() {
  return (
    <div role="status">
      <span className="sr-only">Carregando sua trilha…</span>
      <div className="skeleton" aria-hidden="true">
        {[3, 4].map((rows) => (
          <div className="skeleton__level" key={rows}>
            <div className="skeleton__head"><i /><i /></div>
            <div className="skeleton__steps">
              <span className="skeleton__rail" />
              {Array.from({ length: rows }, (_, i) => (
                <div key={i}><b /><i /></div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

const STARTER_PLACEHOLDER = `def somar_numeros(a, b):
    # TODO: implemente aqui
    return 0

# [[ASCEND::RUNNER]]
import sys

def main():
    a, b = map(int, sys.stdin.read().split())
    print(somar_numeros(a, b))

if __name__ == '__main__':
    main()
`

export function ChallengeList() {
  usePageTitle('Desafios')
  const { isTeacher } = useAuth()
  const [challenges, setChallenges] = useState<Challenge[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [collections, setCollections] = useState<ChallengeCollection[]>([])
  const [searchQuery, setSearchQuery] = useState('')
  const [difficultyFilter, setDifficultyFilter] = useState<ChallengeDifficulty | ''>('')
  const [languageFilter, setLanguageFilter] = useState<SubmissionLanguage | ''>('')
  const [selectedTrack, setSelectedTrack] = useState<string | null>(readSavedTrack)

  const [creating, setCreating] = useState(false)
  const [editingChallengeId, setEditingChallengeId] = useState<string | null>(null)
  const [draft, setDraft] = useState(EMPTY_DRAFT)
  const [testCases, setTestCases] = useState<TestCaseDraft[]>([{ ...EMPTY_TEST_CASE }])
  const [saveError, setSaveError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  // Import mode only exists when creating — editing an existing challenge
  // keeps the manual form, same rule as ListFormPage.
  const [mode, setMode] = useState<'manual' | 'json'>('manual')
  const [jsonText, setJsonText] = useState('')
  const [jsonError, setJsonError] = useState<string | null>(null)
  const [jsonPreview, setJsonPreview] = useState<JsonImportPreview | null>(null)

  // Tracks whether the component is still mounted, for refreshChallenges'
  // post-mutation calls below (fired from event handlers, not an effect —
  // the mount fetch below guards itself the same way local effects
  // elsewhere in this file do, with its own `active` flag).
  const mountedRef = useRef(true)
  useEffect(() => {
    return () => {
      mountedRef.current = false
    }
  }, [])

  // Re-fetches the canonical, server-sorted-and-joined listing (collection
  // ordinal, then created_at, with collection_title already resolved).
  // Called after any mutation that can affect a challenge's collection
  // (create/update/import) instead of splicing the mutation's own response
  // into state — that response never carries collection_title (it isn't a
  // real column, only ListChallengesForViewer's join produces it), and a
  // naive prepend doesn't land the item in its collection's position
  // either. Re-fetching sidesteps both problems at once.
  async function refreshChallenges() {
    try {
      setLoading(true)
      setError(null)
      const data = await listChallenges()
      if (mountedRef.current) setChallenges(data)
    } catch (err) {
      if (mountedRef.current) {
        setError(err instanceof Error ? err.message : 'Falha ao carregar desafios')
      }
    } finally {
      if (mountedRef.current) setLoading(false)
    }
  }

  useEffect(() => {
    let active = true

    async function loadChallenges() {
      try {
        setLoading(true)
        setError(null)
        const data = await listChallenges()
        if (active) {
          setChallenges(data)
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Falha ao carregar desafios')
        }
      } finally {
        if (active) {
          setLoading(false)
        }
      }
    }

    void loadChallenges()

    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (!isTeacher) return
    let active = true
    listChallengeCollections()
      .then((data) => {
        if (active) setCollections(data)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [isTeacher])

  const [groups, setGroups] = useState<ChallengeGroup[]>([])

  useEffect(() => {
    if (!isTeacher) return
    let active = true
    listChallengeGroups()
      .then((data) => {
        if (active) setGroups(data)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [isTeacher])

  const [managingCollections, setManagingCollections] = useState(false)
  const [newCollectionTitle, setNewCollectionTitle] = useState('')
  const [newCollectionGroupId, setNewCollectionGroupId] = useState('')
  // Per-row draft title, keyed by collection id — only entries the teacher
  // has actually touched exist here; everything else falls back to the
  // collection's own title.
  const [collectionEdits, setCollectionEdits] = useState<Record<string, string>>({})
  const [collectionActionError, setCollectionActionError] = useState<string | null>(null)
  const [collectionSaving, setCollectionSaving] = useState(false)

  const [newGroupTitle, setNewGroupTitle] = useState('')
  const [groupEdits, setGroupEdits] = useState<Record<string, string>>({})

  async function handleCreateCollection() {
    const title = newCollectionTitle.trim()
    if (title === '') return
    setCollectionSaving(true)
    setCollectionActionError(null)
    try {
      const created = await createChallengeCollection({
        title,
        group_id: newCollectionGroupId === '' ? null : newCollectionGroupId,
      })
      setCollections((prev) => [...prev, created])
      setNewCollectionTitle('')
      setNewCollectionGroupId('')
    } catch (err) {
      setCollectionActionError(err instanceof Error ? err.message : 'Falha ao criar coleção')
    } finally {
      setCollectionSaving(false)
    }
  }

  async function handleRenameCollection(cc: ChallengeCollection) {
    const title = (collectionEdits[cc.id] ?? cc.title).trim()
    if (title === '' || title === cc.title) return
    setCollectionSaving(true)
    setCollectionActionError(null)
    try {
      const updated = await updateChallengeCollection(cc.id, {
        title,
        ordinal: cc.ordinal,
        group_id: cc.group_id,
      })
      setCollections((prev) => prev.map((c) => (c.id === cc.id ? updated : c)))
      await refreshChallenges()
    } catch (err) {
      setCollectionActionError(err instanceof Error ? err.message : 'Falha ao renomear coleção')
    } finally {
      setCollectionSaving(false)
    }
  }

  async function handleChangeCollectionGroup(cc: ChallengeCollection, groupId: string) {
    setCollectionSaving(true)
    setCollectionActionError(null)
    try {
      const updated = await updateChallengeCollection(cc.id, {
        title: cc.title,
        ordinal: cc.ordinal,
        group_id: groupId === '' ? null : groupId,
      })
      setCollections((prev) => prev.map((c) => (c.id === cc.id ? updated : c)))
      await refreshChallenges()
    } catch (err) {
      setCollectionActionError(err instanceof Error ? err.message : 'Falha ao mudar o grupo da coleção')
    } finally {
      setCollectionSaving(false)
    }
  }

  async function handleMoveCollection(index: number, direction: -1 | 1) {
    const targetIndex = index + direction
    if (targetIndex < 0 || targetIndex >= collections.length) return
    const a = collections[index]
    const b = collections[targetIndex]
    setCollectionActionError(null)
    try {
      await reorderChallengeCollections([
        { id: a.id, ordinal: b.ordinal },
        { id: b.id, ordinal: a.ordinal },
      ])
      setCollections((prev) => {
        const next = [...prev]
        next[index] = { ...b, ordinal: a.ordinal }
        next[targetIndex] = { ...a, ordinal: b.ordinal }
        return next
      })
      await refreshChallenges()
    } catch (err) {
      setCollectionActionError(err instanceof Error ? err.message : 'Falha ao reordenar coleções')
    }
  }

  async function handleCreateGroup() {
    const title = newGroupTitle.trim()
    if (title === '') return
    setCollectionSaving(true)
    setCollectionActionError(null)
    try {
      const created = await createChallengeGroup({ title })
      setGroups((prev) => [...prev, created])
      setNewGroupTitle('')
    } catch (err) {
      setCollectionActionError(err instanceof Error ? err.message : 'Falha ao criar grupo')
    } finally {
      setCollectionSaving(false)
    }
  }

  async function handleRenameGroup(cg: ChallengeGroup) {
    const title = (groupEdits[cg.id] ?? cg.title).trim()
    if (title === '' || title === cg.title) return
    setCollectionSaving(true)
    setCollectionActionError(null)
    try {
      const updated = await updateChallengeGroup(cg.id, { title, ordinal: cg.ordinal })
      setGroups((prev) => prev.map((g) => (g.id === cg.id ? updated : g)))
    } catch (err) {
      setCollectionActionError(err instanceof Error ? err.message : 'Falha ao renomear grupo')
    } finally {
      setCollectionSaving(false)
    }
  }

  async function handleMoveGroup(index: number, direction: -1 | 1) {
    const targetIndex = index + direction
    if (targetIndex < 0 || targetIndex >= groups.length) return
    const a = groups[index]
    const b = groups[targetIndex]
    setCollectionActionError(null)
    try {
      await reorderChallengeGroups([
        { id: a.id, ordinal: b.ordinal },
        { id: b.id, ordinal: a.ordinal },
      ])
      setGroups((prev) => {
        const next = [...prev]
        next[index] = { ...b, ordinal: a.ordinal }
        next[targetIndex] = { ...a, ordinal: b.ordinal }
        return next
      })
      await refreshChallenges()
    } catch (err) {
      setCollectionActionError(err instanceof Error ? err.message : 'Falha ao reordenar grupos')
    }
  }

  function clearFilters() {
    setSearchQuery('')
    setDifficultyFilter('')
    setLanguageFilter('')
  }

  function selectTrack(key: string) {
    setSelectedTrack(key)
    try {
      localStorage.setItem(TRACK_STORAGE_KEY, key)
    } catch {
      // Sem storage (modo privado, iframe bloqueado): só não lembra.
    }
  }

  function updateTestCase(index: number, patch: Partial<TestCaseDraft>) {
    setTestCases((prev) => prev.map((tc, i) => (i === index ? { ...tc, ...patch } : tc)))
  }

  function addTestCase() {
    setTestCases((prev) => [...prev, { ...EMPTY_TEST_CASE }])
  }

  function removeTestCase(index: number) {
    setTestCases((prev) => prev.filter((_, i) => i !== index))
  }

  function closeStudio() {
    setDraft(EMPTY_DRAFT)
    setTestCases([{ ...EMPTY_TEST_CASE }])
    setSaveError(null)
    setEditingChallengeId(null)
    setCreating(false)
    setMode('manual')
    setJsonText('')
    setJsonError(null)
    setJsonPreview(null)
  }

  function handlePreviewJson() {
    setJsonError(null)
    try {
      const parsed: unknown = JSON.parse(jsonText)
      setJsonPreview(toImportPreview(parsed))
    } catch (err) {
      setJsonPreview(null)
      setJsonError(err instanceof Error ? err.message : 'JSON inválido')
    }
  }

  async function handleImportSubmit() {
    let parsed: unknown
    try {
      parsed = JSON.parse(jsonText)
    } catch (err) {
      setJsonError(err instanceof Error ? err.message : 'JSON inválido')
      return
    }
    setJsonError(null)
    setSaving(true)
    try {
      await importChallenges(parsed as ImportChallengesInput)
      await refreshChallenges()
      closeStudio()
    } catch (err) {
      // Backend error is shown verbatim — it already identifies which
      // challenge/test case and field failed.
      setSaveError(err instanceof Error ? err.message : 'Falha ao importar desafios')
    } finally {
      setSaving(false)
    }
  }

  async function openEditor(challenge: Challenge) {
    setError(null)
    setSaveError(null)
    // The Studio's own Modalidade select only offers the two language modes
    // it can actually write back: multi (null) and SQL — see LanguageDraft
    // and its <select>'s two <option>s below. A challenge pinned to any
    // other SubmissionLanguage (e.g. the Trilha de Evolução's "python",
    // set outside this form — see Challenge.language's comment in api.ts)
    // can't be represented in that select, and handleSaveEdit always
    // resends `language` unconditionally on every save regardless of
    // whether the teacher touches that field — so opening this editor on
    // such a challenge risks either silently erasing the pin (if it
    // defaulted to "Multi-linguagem") or the whole save failing outright
    // (the backend's validateSQLFields rejects anything but null/"sql").
    // Refusing to open the editor here is the safe, non-destructive option
    // pending a real decision on whether/how the Studio should support
    // editing pinned-language challenges — out of scope for this change.
    if (challenge.language !== null && challenge.language !== 'sql') {
      setError(
        `"${challenge.title}" está fixado na linguagem "${challenge.language}" fora do Studio — edição não é suportada aqui ainda.`,
      )
      return
    }
    try {
      const cases = await listTestCases(challenge.id)
      setDraft({
        slug: challenge.slug,
        title: challenge.title,
        description: challenge.description,
        difficulty: challenge.difficulty,
        time_limit_ms: String(challenge.time_limit_ms),
        memory_limit_mb: String(challenge.memory_limit_mb),
        starter_code: challenge.starter_code ?? '',
        language: challenge.language ?? '',
        sql_schema: challenge.sql_schema ?? '',
        collection_id: challenge.collection_id ?? '',
      })
      setTestCases(
        cases.length > 0
          ? cases.map((tc) => ({
              input: tc.input,
              expected_output: tc.expected_output,
              is_sample: tc.is_sample,
              order_matters: tc.order_matters,
            }))
          : [{ ...EMPTY_TEST_CASE }],
      )
      setEditingChallengeId(challenge.id)
      setCreating(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao carregar o desafio para edição')
    }
  }

  async function handlePublish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaveError(null)

    if (mode === 'json') {
      await handleImportSubmit()
      return
    }

    // Blank rows are ignored; a filled row without expected output is a
    // teacher mistake the backend would reject anyway — fail early.
    const suite = testCases.filter(
      (tc) => tc.input.trim() !== '' || tc.expected_output.trim() !== '',
    )
    const invalid = suite.findIndex((tc) => tc.expected_output.trim() === '')
    if (invalid !== -1) {
      setSaveError(`Caso de teste ${invalid + 1}: a saída esperada (stdout) é obrigatória.`)
      return
    }
    if (draft.language === 'sql' && draft.sql_schema.trim() === '') {
      setSaveError('Schema SQL é obrigatório para desafios SQL.')
      return
    }

    setSaving(true)
    try {
      const timeLimit = Number.parseInt(draft.time_limit_ms, 10)
      const memoryLimit = Number.parseInt(draft.memory_limit_mb, 10)
      const payload = {
        slug: draft.slug,
        title: draft.title,
        description: draft.description,
        difficulty: draft.difficulty,
        time_limit_ms: Number.isNaN(timeLimit) ? undefined : timeLimit,
        memory_limit_mb: Number.isNaN(memoryLimit) ? undefined : memoryLimit,
        starter_code: draft.starter_code.trim() === '' ? null : draft.starter_code,
        language: draft.language === '' ? null : draft.language,
        sql_schema: draft.language === 'sql' ? draft.sql_schema : null,
        collection_id: draft.collection_id === '' ? null : draft.collection_id,
      }
      const suiteInput = suite.map((tc) => ({
        input: tc.input,
        expected_output: tc.expected_output,
        is_sample: tc.is_sample,
        order_matters: tc.order_matters,
      }))

      if (editingChallengeId !== null) {
        await updateChallenge(editingChallengeId, payload)
        await replaceTestCases(editingChallengeId, suiteInput)
        await refreshChallenges()
        closeStudio()
        return
      }

      const created = await createChallenge(payload)
      try {
        await replaceTestCases(created.id, suiteInput)
      } catch (err) {
        await refreshChallenges()
        setSaveError(
          'O desafio foi publicado, mas a suíte de testes falhou ao salvar' +
            (err instanceof Error ? ` (${err.message})` : '') +
            '. Use o botão Editar do desafio para reenviá-la.',
        )
        return
      }

      await refreshChallenges()
      closeStudio()
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Falha ao salvar o desafio')
    } finally {
      setSaving(false)
    }
  }

  if (isTeacher && creating) {
    return (
      <main className="page-shell studio">
        <form onSubmit={handlePublish}>
          <header className="studio__header">
            <nav className="studio__breadcrumbs" aria-label="Breadcrumb">
              <span>Desafios</span>
              <span className="studio__breadcrumb-sep">/</span>
              <strong>{editingChallengeId !== null ? 'Editar desafio' : 'Novo desafio'}</strong>
            </nav>
            <div className="studio__actions">
              <button
                type="button"
                className="btn-secondary btn-ghost"
                onClick={closeStudio}
                disabled={saving}
              >
                Cancelar
              </button>
              <button type="submit" className="challenge-submit" disabled={saving}>
                {saving
                  ? 'Salvando…'
                  : editingChallengeId !== null
                    ? 'Salvar alterações'
                    : 'Publicar desafio'}
              </button>
            </div>
          </header>

          {saveError ? <p className="status-message status-error">{saveError}</p> : null}

          {editingChallengeId === null ? (
            <div className="studio__mode-tabs" role="tablist" aria-label="Modo de criação">
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'manual'}
                className={
                  mode === 'manual' ? 'studio__mode-tab studio__mode-tab--active' : 'studio__mode-tab'
                }
                onClick={() => setMode('manual')}
                disabled={saving}
              >
                Preencher manualmente
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'json'}
                className={
                  mode === 'json' ? 'studio__mode-tab studio__mode-tab--active' : 'studio__mode-tab'
                }
                onClick={() => setMode('json')}
                disabled={saving}
              >
                Importar JSON
              </button>
            </div>
          ) : null}

          {mode === 'json' ? (
            <section className="studio__panel">
              <h2 className="studio__panel-title">Importar JSON</h2>
              <p className="studio__panel-hint">
                Cole o JSON de um ou mais desafios (com suíte de testes completa) para criar tudo
                de uma vez. Um desafio inválido no array cancela a importação inteira — nada é
                salvo até que todos passem.
              </p>
              <label className="studio__field--full">
                JSON
                <textarea
                  className="input-code input-code--tall"
                  value={jsonText}
                  onChange={(e) => {
                    setJsonText(e.target.value)
                    setJsonPreview(null)
                    setJsonError(null)
                  }}
                  placeholder='{"challenges": [{"slug": "...", "title": "...", "difficulty": "easy", "test_cases": [...]}]}'
                  disabled={saving}
                />
              </label>
              {jsonError ? <p className="status-message status-error">{jsonError}</p> : null}
              <button
                type="button"
                className="btn-secondary"
                onClick={handlePreviewJson}
                disabled={saving || jsonText.trim() === ''}
              >
                Pré-visualizar
              </button>
              {jsonPreview ? (
                <div className="studio__json-preview">
                  <p className="studio__panel-hint">
                    <strong>{jsonPreview.challenges.length}</strong> desafio(s)
                    {jsonPreview.collectionTitle ? (
                      <>
                        {' '}
                        — coleção: <strong>{jsonPreview.collectionTitle}</strong>
                      </>
                    ) : null}
                  </p>
                  <ul>
                    {jsonPreview.challenges.map((ch, i) => (
                      <li key={i}>
                        {ch.title || '(sem título)'} — {ch.difficulty || '(sem dificuldade)'} —{' '}
                        {ch.language} — {ch.testCaseCount} caso(s) de teste
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </section>
          ) : (
          <>
          <section className="studio__panel">
            <h2 className="studio__panel-title">Nome e limites</h2>
            <p className="studio__panel-hint">
              Como o desafio aparece na trilha e quanto tempo e memória a solução pode usar.
            </p>
            <div className="studio__grid">
              <label className="studio__field--3">
                Título
                <input
                  value={draft.title}
                  onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                  placeholder="Soma de dois números"
                  required
                  disabled={saving}
                />
              </label>
              <label className="studio__field--3">
                Slug
                <input
                  value={draft.slug}
                  onChange={(e) => setDraft({ ...draft, slug: e.target.value })}
                  placeholder="soma-de-dois"
                  required
                  disabled={saving}
                />
              </label>
              <label className="studio__field--2">
                Dificuldade
                <select
                  value={draft.difficulty}
                  onChange={(e) =>
                    setDraft({ ...draft, difficulty: e.target.value as ChallengeDifficulty })
                  }
                  disabled={saving}
                >
                  <option value="easy">Fácil</option>
                  <option value="medium">Médio</option>
                  <option value="hard">Difícil</option>
                </select>
              </label>
              <label className="studio__field--2">
                Linguagem
                <select
                  value={draft.language}
                  onChange={(e) => setDraft({ ...draft, language: e.target.value as LanguageDraft })}
                  disabled={saving}
                >
                  <option value="">Qualquer linguagem</option>
                  <option value="sql">SQL</option>
                </select>
              </label>
              <label className="studio__field--2">
                Nível
                <select
                  value={draft.collection_id}
                  onChange={(e) => setDraft({ ...draft, collection_id: e.target.value })}
                  disabled={saving}
                >
                  <option value="">Sem nível</option>
                  {collections.map((cc) => (
                    <option key={cc.id} value={cc.id}>
                      {cc.title}
                    </option>
                  ))}
                </select>
              </label>
              <label className="studio__field--2">
                Limite de Tempo (ms)
                <input
                  type="number"
                  min={100}
                  step={100}
                  value={draft.time_limit_ms}
                  onChange={(e) => setDraft({ ...draft, time_limit_ms: e.target.value })}
                  disabled={saving}
                />
              </label>
              <label className="studio__field--2">
                Limite de Memória (MB)
                <input
                  type="number"
                  min={16}
                  step={16}
                  value={draft.memory_limit_mb}
                  onChange={(e) => setDraft({ ...draft, memory_limit_mb: e.target.value })}
                  disabled={saving}
                />
              </label>
              <div className="studio__field--full studio__telemetry-preview">
                <span className="studio__panel-hint">Assim vai aparecer para o aluno:</span>
                <TelemetryChip
                  timeLimitMs={Number.parseInt(draft.time_limit_ms, 10) || 2000}
                  memoryLimitMb={Number.parseInt(draft.memory_limit_mb, 10) || 256}
                />
              </div>
              <label className="studio__field--full">
                Descrição
                <textarea
                  className="input-code"
                  value={draft.description}
                  onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                  placeholder="Leia dois inteiros da entrada padrão e imprima a soma."
                  disabled={saving}
                />
              </label>
            </div>
          </section>

          <section className="studio__panel">
            <h2 className="studio__panel-title">Casos de teste</h2>
            <p className="studio__panel-hint">
              Casos públicos aparecem como exemplos no enunciado. Os ocultos só o juiz vê.
            </p>

            <div className="tc-list">
              {testCases.map((tc, index) => (
                <div className="tc-card" key={index}>
                  <div className="tc-card__head">
                    <span className="tc-card__label">Caso de Teste {index + 1}</span>
                    <label className="tc-visibility">
                      <input
                        type="checkbox"
                        checked={tc.is_sample}
                        onChange={(e) => updateTestCase(index, { is_sample: e.target.checked })}
                        disabled={saving}
                      />
                      <span className="tc-visibility__track" aria-hidden="true" />
                      <span className="tc-visibility__text">Público</span>
                    </label>
                    {draft.language === 'sql' ? (
                      <label className="tc-visibility">
                        <input
                          type="checkbox"
                          checked={tc.order_matters}
                          onChange={(e) =>
                            updateTestCase(index, { order_matters: e.target.checked })
                          }
                          disabled={saving}
                        />
                        <span className="tc-visibility__track" aria-hidden="true" />
                        <span className="tc-visibility__text">Ordem importa</span>
                      </label>
                    ) : null}
                    <button
                      type="button"
                      className="btn-remove"
                      onClick={() => removeTestCase(index)}
                      disabled={saving || testCases.length === 1}
                    >
                      Remover
                    </button>
                  </div>
                  <div className="tc-card__io">
                    <label>
                      {draft.language === 'sql' ? 'Dados de Seed (INSERTs)' : 'Entrada Padrão (stdin)'}
                      <textarea
                        className="input-code"
                        value={tc.input}
                        onChange={(e) => updateTestCase(index, { input: e.target.value })}
                        placeholder={
                          draft.language === 'sql'
                            ? "INSERT INTO students VALUES (1,'Ana',9.5);"
                            : '2 3'
                        }
                        disabled={saving}
                      />
                    </label>
                    <label>
                      {draft.language === 'sql'
                        ? 'Resultado Esperado (colunas separadas por |, uma linha por registro)'
                        : 'Saída Esperada (stdout)'}
                      <textarea
                        className="input-code"
                        value={tc.expected_output}
                        onChange={(e) =>
                          updateTestCase(index, { expected_output: e.target.value })
                        }
                        placeholder={draft.language === 'sql' ? 'Ana|9.5' : '5'}
                        disabled={saving}
                      />
                    </label>
                  </div>
                </div>
              ))}
            </div>

            <button type="button" className="btn-add" onClick={addTestCase} disabled={saving}>
              Adicionar caso de teste
            </button>
          </section>

          {draft.language === 'sql' ? (
            <section className="studio__panel">
              <h2 className="studio__panel-title">Schema SQL</h2>
              <p className="studio__panel-hint">
                DDL e dados base compartilhados por todos os casos de teste (ex:{' '}
                <code>CREATE TABLE</code> + linhas comuns a todo caso). Os dados que variam entre
                casos vão no campo "Dados de Seed" de cada caso de teste, não aqui.
              </p>
              <textarea
                className="input-code input-code--tall"
                aria-label="Schema SQL"
                value={draft.sql_schema}
                onChange={(e) => setDraft({ ...draft, sql_schema: e.target.value })}
                placeholder={'CREATE TABLE students(id INTEGER, name TEXT, grade REAL);'}
                spellCheck={false}
                disabled={saving}
              />
            </section>
          ) : (
            <section className="studio__panel">
              <h2 className="studio__panel-title">Código inicial</h2>
              <p className="studio__panel-hint">
                O que fica <strong>acima</strong> da linha <code>[[ASCEND::RUNNER]]</code> é o stub
                visível que inicializa o editor do estudante; o que fica <strong>abaixo</strong> é
                o harness oculto de stdin/stdout que o judge concatena à solução na execução. Sem o
                marcador, o snippet inteiro é exibido e a solução roda como enviada. Deixe em
                branco para usar os templates padrão por linguagem.
              </p>
              <textarea
                className="input-code input-code--tall"
                aria-label="Código inicial"
                value={draft.starter_code}
                onChange={(e) => setDraft({ ...draft, starter_code: e.target.value })}
                placeholder={STARTER_PLACEHOLDER}
                spellCheck={false}
                disabled={saving}
              />
            </section>
          )}
          </>
          )}
        </form>
      </main>
    )
  }

  const filtersActive = searchQuery.trim() !== '' || difficultyFilter !== '' || languageFilter !== ''
  const allTracks = buildTracks(challenges)
  const filteredTracks = filtersActive
    ? buildTracks(challenges.filter((c) => matchesFilters(c, searchQuery, difficultyFilter, languageFilter)))
    : allTracks
  const fallbackTrack = defaultTrack(allTracks)
  const activeTrack = allTracks.find((t) => t.key === selectedTrack) ?? fallbackTrack
  const resultCount = filteredTracks.reduce((n, t) => n + t.levels.reduce((m, l) => m + l.challenges.length, 0), 0)

  const edit = isTeacher ? (c: Challenge) => void openEditor(c) : null
  const allSolved = !isTeacher && challenges.length > 0 && challenges.every((c) => c.solved)

  return (
    <main className="page-shell">
      <header className="page-head page-head--bar">
        <h1>Desafios</h1>
        {challenges.length > 0 ? (
          <div className="filters" role="search">
            <input
              type="search"
              placeholder="Buscar desafio"
              aria-label="Buscar desafio pelo nome"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            <select aria-label="Dificuldade" value={difficultyFilter} onChange={(e) => setDifficultyFilter(e.target.value as ChallengeDifficulty | '')}>
              <option value="">Dificuldade</option>
              {DIFFICULTY_FILTER_OPTIONS.map((d) => (
                <option key={d} value={d}>
                  {DIFFICULTY_LABELS[d]}
                </option>
              ))}
            </select>
            <select aria-label="Linguagem" value={languageFilter} onChange={(e) => setLanguageFilter(e.target.value as SubmissionLanguage | '')}>
              <option value="">Linguagem</option>
              {LANGUAGE_FILTER_OPTIONS.map((l) => (
                <option key={l} value={l}>
                  {LANGUAGE_LABELS[l]}
                </option>
              ))}
            </select>
          </div>
        ) : null}
      </header>

      {isTeacher ? (
        <div className="teacher-bar">
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => {
              setSaveError(null)
              setCreating(true)
            }}
          >
            Criar desafio
          </button>
          <button type="button" className="btn" onClick={() => setManagingCollections((prev) => !prev)} aria-expanded={managingCollections}>
            {managingCollections ? 'Fechar organização' : 'Organizar trilhas'}
          </button>
        </div>
      ) : null}

      {isTeacher && managingCollections ? (
        <section className="collection-manager disclose" aria-label="Organizar trilhas e níveis">
          {collectionActionError ? <p className="status-message status-error">{collectionActionError}</p> : null}

          <h2 className="collection-manager__title">Trilhas</h2>
          <p className="collection-manager__hint">Aparecem como abas na lista, nesta ordem.</p>
          {groups.length === 0 ? (
            <p className="collection-manager__hint">Nenhuma trilha criada ainda.</p>
          ) : (
            groups.map((cg, index) => (
              <div className="collection-manager__row" key={cg.id}>
                <input
                  value={groupEdits[cg.id] ?? cg.title}
                  onChange={(e) => setGroupEdits((prev) => ({ ...prev, [cg.id]: e.target.value }))}
                  onBlur={() => void handleRenameGroup(cg)}
                  disabled={collectionSaving}
                  aria-label={`Nome da trilha ${cg.title}`}
                />
                <div className="list-item__actions">
                  <button type="button" className="list-item__icon-btn" title="Subir" aria-label={`Subir ${cg.title}`} disabled={collectionSaving || index === 0} onClick={() => void handleMoveGroup(index, -1)}>
                    <IconChevron up />
                  </button>
                  <button type="button" className="list-item__icon-btn" title="Descer" aria-label={`Descer ${cg.title}`} disabled={collectionSaving || index === groups.length - 1} onClick={() => void handleMoveGroup(index, 1)}>
                    <IconChevron />
                  </button>
                </div>
              </div>
            ))
          )}
          <div className="collection-manager__create">
            <input
              value={newGroupTitle}
              onChange={(e) => setNewGroupTitle(e.target.value)}
              placeholder="Nova trilha"
              aria-label="Nome da nova trilha"
              disabled={collectionSaving}
            />
            <button type="button" className="btn" onClick={() => void handleCreateGroup()} disabled={collectionSaving || newGroupTitle.trim() === ''}>
              Criar trilha
            </button>
          </div>

          <h2 className="collection-manager__title collection-manager__title--spaced">Níveis</h2>
          <p className="collection-manager__hint">
            Nomeie como “Nível 2 — Laços” para a lista mostrar o número à parte. A ordem aqui é a ordem dentro da trilha.
          </p>
          {collections.length === 0 ? (
            <p className="collection-manager__hint">Nenhum nível criado ainda.</p>
          ) : (
            collections.map((cc, index) => (
              <div className="collection-manager__row" key={cc.id}>
                <input
                  value={collectionEdits[cc.id] ?? cc.title}
                  onChange={(e) => setCollectionEdits((prev) => ({ ...prev, [cc.id]: e.target.value }))}
                  onBlur={() => void handleRenameCollection(cc)}
                  disabled={collectionSaving}
                  aria-label={`Nome do nível ${cc.title}`}
                />
                <select
                  value={cc.group_id ?? ''}
                  onChange={(e) => void handleChangeCollectionGroup(cc, e.target.value)}
                  disabled={collectionSaving}
                  aria-label={`Trilha de ${cc.title}`}
                >
                  <option value="">Sem trilha</option>
                  {groups.map((cg) => (
                    <option key={cg.id} value={cg.id}>
                      {cg.title}
                    </option>
                  ))}
                </select>
                <div className="list-item__actions">
                  <button type="button" className="list-item__icon-btn" title="Subir" aria-label={`Subir ${cc.title}`} disabled={collectionSaving || index === 0} onClick={() => void handleMoveCollection(index, -1)}>
                    <IconChevron up />
                  </button>
                  <button type="button" className="list-item__icon-btn" title="Descer" aria-label={`Descer ${cc.title}`} disabled={collectionSaving || index === collections.length - 1} onClick={() => void handleMoveCollection(index, 1)}>
                    <IconChevron />
                  </button>
                </div>
              </div>
            ))
          )}
          <div className="collection-manager__create">
            <input
              value={newCollectionTitle}
              onChange={(e) => setNewCollectionTitle(e.target.value)}
              placeholder="Novo nível"
              aria-label="Nome do novo nível"
              disabled={collectionSaving}
            />
            <select value={newCollectionGroupId} onChange={(e) => setNewCollectionGroupId(e.target.value)} disabled={collectionSaving} aria-label="Trilha do novo nível">
              <option value="">Sem trilha</option>
              {groups.map((cg) => (
                <option key={cg.id} value={cg.id}>
                  {cg.title}
                </option>
              ))}
            </select>
            <button type="button" className="btn" onClick={() => void handleCreateCollection()} disabled={collectionSaving || newCollectionTitle.trim() === ''}>
              Criar nível
            </button>
          </div>
        </section>
      ) : null}

      {loading && challenges.length === 0 ? <TrailSkeleton /> : null}
      {error ? <ErrorState title="Não consegui carregar os desafios" message={error} /> : null}

      {!loading && !error && challenges.length === 0 ? (
        <p className="empty">{isTeacher ? 'Nenhum desafio publicado ainda. Crie o primeiro.' : 'O professor ainda não publicou desafios.'}</p>
      ) : null}

      {!error && filtersActive ? (
        <>
          <p className="found" aria-live="polite">
            {resultCount === 0
              ? 'Nenhum desafio com esses filtros.'
              : `${resultCount} ${plural(resultCount, 'desafio encontrado', 'desafios encontrados')}.`}{' '}
            <button type="button" className="link-btn" onClick={clearFilters}>
              Limpar filtros
            </button>
          </p>
          {filteredTracks.map((track) => (
            <section key={track.key} className="found__track">
              <h2>{track.title}</h2>
              <TrackLevels track={track} unfoldNext={false} onEdit={edit} />
            </section>
          ))}
        </>
      ) : null}

      {!error && !filtersActive && activeTrack ? (
        <>
          {allTracks.length > 1 ? <TrackTabs tracks={allTracks} activeKey={activeTrack.key} onSelect={selectTrack} /> : <h2 className="sr-only">{activeTrack.title}</h2>}
          {allSolved ? <p className="found">Você resolveu todos os desafios. Os próximos aparecem aqui.</p> : null}
          <div
            key={activeTrack.key}
            id="trilha-ativa"
            role={allTracks.length > 1 ? 'tabpanel' : undefined}
            aria-labelledby={allTracks.length > 1 ? `aba-${activeTrack.key}` : undefined}
          >
            <TrackLevels track={activeTrack} unfoldNext={!isTeacher} collapsible onEdit={edit} />
          </div>
        </>
      ) : null}
    </main>
  )
}
