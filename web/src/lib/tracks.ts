import type { Challenge } from '../api'

// The challenge list reads as trilhas (challenge groups) made of níveis
// (collections). The API already returns challenges ordered by group
// ordinal, then collection ordinal; this only detects the boundaries and
// orders challenges inside each level by title, numerically ("Soma 2"
// before "Soma 10"), which is how numbered challenges are named.

export type Level = {
  key: string
  number: number
  name: string
  challenges: Challenge[]
}

export type Track = {
  key: string
  title: string
  levels: Level[]
}

export type Progress = { solved: number; total: number }

const LEVEL_LABEL = /^n[íi]vel\s*(\d+)\s*[—–:-]\s*(.+)$/i

// "Nível 2 — Mutabilidade e referências" → { number: 2, name: "Mutabilidade
// e referências" }. Anything else keeps its whole title and takes its
// position as the number.
export function parseLevelLabel(label: string, position: number): { number: number; name: string } {
  const match = LEVEL_LABEL.exec(label.trim())
  if (match) return { number: Number(match[1]), name: match[2].trim() }
  return { number: position, name: label.trim() }
}

const byTitle = (a: Challenge, b: Challenge) =>
  a.title.localeCompare(b.title, 'pt-BR', { numeric: true, sensitivity: 'base' })

export function buildTracks(challenges: Challenge[]): Track[] {
  const tracks: Track[] = []
  const trackByKey = new Map<string, Track>()
  const levelByKey = new Map<string, Level>()

  for (const challenge of challenges) {
    // A collection with no group is a trilha of its own, with one level.
    // Challenges outside any collection share one trailing trilha.
    const collectionKey = challenge.collection_id ?? 'sem-colecao'
    const collectionTitle = challenge.collection_id ? (challenge.collection_title ?? '') : 'Outros desafios'
    const trackKey = challenge.group_id ?? `colecao:${collectionKey}`
    const trackTitle = challenge.group_id ? (challenge.group_title ?? '') : collectionTitle

    let track = trackByKey.get(trackKey)
    if (!track) {
      track = { key: trackKey, title: trackTitle, levels: [] }
      trackByKey.set(trackKey, track)
      tracks.push(track)
    }

    let level = levelByKey.get(collectionKey)
    if (!level) {
      const position = track.levels.length + 1
      const parsed = challenge.group_id ? parseLevelLabel(collectionTitle, position) : { number: 1, name: '' }
      level = { key: collectionKey, number: parsed.number, name: parsed.name, challenges: [] }
      levelByKey.set(collectionKey, level)
      track.levels.push(level)
    }
    level.challenges.push(challenge)
  }

  for (const track of tracks) {
    for (const level of track.levels) level.challenges.sort(byTitle)
  }
  return tracks
}

// Every challenge in the order a student walks it: trilha by trilha,
// level by level. The "next challenge" after a submission follows this.
export function walkOrder(tracks: Track[]): Challenge[] {
  return tracks.flatMap((track) => track.levels.flatMap((level) => level.challenges))
}

export type Neighbours = { prev: Challenge | null; next: Challenge | null }

export function neighboursOf(challenges: Challenge[], id: string): Neighbours {
  const ordered = walkOrder(buildTracks(challenges))
  const index = ordered.findIndex((c) => c.id === id)
  if (index === -1) return { prev: null, next: null }
  return { prev: ordered[index - 1] ?? null, next: ordered[index + 1] ?? null }
}

export function progressOf(challenges: Challenge[]): Progress {
  return { solved: challenges.filter((c) => c.solved).length, total: challenges.length }
}

export function trackProgress(track: Track): Progress {
  return progressOf(track.levels.flatMap((level) => level.challenges))
}

export function firstUnsolved(track: Track): Challenge | null {
  for (const level of track.levels) {
    const found = level.challenges.find((c) => !c.solved)
    if (found) return found
  }
  return null
}

// The trilha to open by default: one the student has started but not
// finished, else the first one with something left, else the first.
export function defaultTrack(tracks: Track[]): Track | null {
  const started = tracks.find((t) => {
    const p = trackProgress(t)
    return p.solved > 0 && p.solved < p.total
  })
  return started ?? tracks.find((t) => firstUnsolved(t) !== null) ?? tracks[0] ?? null
}

// One plain line from a markdown statement, for the list rows: no code
// fences, links, emphasis or headings, cut at a word boundary.
export function summaryLine(markdown: string, max = 120): string {
  const text = markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^#+\s*/gm, '')
    .replace(/[*_>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (text.length <= max) return text
  const cut = text.slice(0, max)
  const space = cut.lastIndexOf(' ')
  return `${(space > 0 ? cut.slice(0, space) : cut).replace(/[,;:.]$/, '')}…`
}

export type RailStep = { railIn: boolean; railOut: boolean; inSeg: number; nodeSeg: number; outSeg: number }

// The green rail of a level, as segments drawn one after the other: into
// a node (when the previous challenge is solved), then out of it (when
// this one is solved and is not the last). The seg numbers order the
// drawing animation; a node lights up when its incoming segment ends.
export function railSteps(challenges: Pick<Challenge, 'solved'>[]): RailStep[] {
  const steps: RailStep[] = []
  let seg = 0
  challenges.forEach((challenge, i) => {
    const railIn = i > 0 && Boolean(challenges[i - 1].solved)
    const inSeg = seg
    if (railIn) seg += 1
    const nodeSeg = seg
    const railOut = Boolean(challenge.solved) && i < challenges.length - 1
    const outSeg = seg
    if (railOut) seg += 1
    steps.push({ railIn, railOut, inSeg, nodeSeg, outSeg })
  })
  return steps
}
