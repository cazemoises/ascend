import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'

import {
  DIFFICULTY_LABELS,
  getChallenge,
  listChallenges,
  type Challenge,
  type ChallengeDifficulty,
  type SampleTestCase,
  type SubmissionLanguage,
} from '../api'
import { useAuth } from '../auth/useAuth'
import { ErrorState } from '../components/ErrorState'
import { IconCheck, IconChevron } from '../components/icons'
import { SampleIO } from '../components/SampleIO'
import { TrailOrganizer } from '../components/TrailOrganizer'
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

const DIFFICULTY_FILTER_OPTIONS: ChallengeDifficulty[] = ['easy', 'medium', 'hard']
const LANGUAGE_FILTER_OPTIONS: SubmissionLanguage[] = ['python', 'javascript', 'go', 'sql', 'csharp', 'cpp']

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
        <Link className="btn btn--primary" to={`/desafios/${challenge.slug}`}>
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
  editable,
}: {
  level: Level
  // The first open challenge of the whole trilha, not of this level.
  nextId: string | null
  showHead: boolean
  collapsed: boolean
  // Absent in search results, which are always open.
  onToggle?: () => void
  editable: boolean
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
                  <Link to={`/desafios/${challenge.slug}`}>
                    {challenge.title}
                    {challenge.solved ? <span className="sr-only"> (resolvido)</span> : null}
                  </Link>
                  <span className="step__meta">{DIFFICULTY_LABELS[challenge.difficulty]}</span>
                  {editable ? (
                    <Link className="icon-btn" to={`/desafios/${challenge.slug}/editar`} title="Editar desafio" aria-label={`Editar ${challenge.title}`}>
                      <IconEdit />
                    </Link>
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
  editable,
}: {
  track: Track
  unfoldNext: boolean
  collapsible?: boolean
  editable: boolean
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
            editable={editable}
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

export function ChallengeList() {
  usePageTitle('Desafios')
  const { isTeacher } = useAuth()
  const [challenges, setChallenges] = useState<Challenge[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [difficultyFilter, setDifficultyFilter] = useState<ChallengeDifficulty | ''>('')
  const [languageFilter, setLanguageFilter] = useState<SubmissionLanguage | ''>('')
  const [selectedTrack, setSelectedTrack] = useState<string | null>(readSavedTrack)

  const [organizing, setOrganizing] = useState(false)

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

  const filtersActive = searchQuery.trim() !== '' || difficultyFilter !== '' || languageFilter !== ''
  const allTracks = buildTracks(challenges)
  const filteredTracks = filtersActive
    ? buildTracks(challenges.filter((c) => matchesFilters(c, searchQuery, difficultyFilter, languageFilter)))
    : allTracks
  const fallbackTrack = defaultTrack(allTracks)
  const activeTrack = allTracks.find((t) => t.key === selectedTrack) ?? fallbackTrack
  const resultCount = filteredTracks.reduce((n, t) => n + t.levels.reduce((m, l) => m + l.challenges.length, 0), 0)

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
          <Link className="btn btn--primary" to="/desafios/novo">
            Criar desafio
          </Link>
          <button type="button" className="btn" onClick={() => setOrganizing((prev) => !prev)} aria-expanded={organizing}>
            {organizing ? 'Fechar organização' : 'Organizar trilhas'}
          </button>
        </div>
      ) : null}

      {isTeacher && organizing ? <TrailOrganizer onChange={() => void refreshChallenges()} /> : null}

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
              <TrackLevels track={track} unfoldNext={false} editable={isTeacher} />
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
            <TrackLevels track={activeTrack} unfoldNext={!isTeacher} collapsible editable={isTeacher} />
          </div>
        </>
      ) : null}
    </main>
  )
}
