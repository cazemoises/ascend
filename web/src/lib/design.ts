// Pure helpers for the design journey pages (no React, no fetch).

import type { DesignExercise, DesignPiece, DesignProgress } from '../api'

export type ConceptKind = 'entidade' | 'objeto_de_valor' | 'atributo' | 'regra' | 'acao' | 'fora'

export const CONCEPT_KIND_LABELS: Record<ConceptKind, string> = {
  entidade: 'Entidade',
  objeto_de_valor: 'Objeto de valor',
  atributo: 'Atributo',
  regra: 'Regra',
  acao: 'Ação',
  fora: 'Fora do modelo',
}

export const CONCEPT_KIND_HINTS: Record<ConceptKind, string> = {
  entidade: 'Tem identidade e muda com o tempo',
  objeto_de_valor: 'Vale pelo que é; dois iguais são o mesmo',
  atributo: 'Informação guardada por alguém',
  regra: 'O que precisa ser sempre verdade',
  acao: 'Algo que alguém faz e muda o estado',
  fora: 'Existe no negócio, mas não entra aqui',
}

export type StorySegment =
  | { type: 'text'; text: string }
  | { type: 'concept'; key: string; text: string }

// Splits a case story into paragraphs of plain text and [[key|texto]]
// concept spans. A malformed marker is kept as plain text.
export function parseStory(context: string): StorySegment[][] {
  return context
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter((paragraph) => paragraph !== '')
    .map((paragraph) => {
      const segments: StorySegment[] = []
      const pattern = /\[\[([a-z0-9_]+)\|([^\]]+)\]\]/g
      let last = 0
      for (let match = pattern.exec(paragraph); match; match = pattern.exec(paragraph)) {
        if (match.index > last) segments.push({ type: 'text', text: paragraph.slice(last, match.index) })
        segments.push({ type: 'concept', key: match[1], text: match[2] })
        last = match.index + match[0].length
      }
      if (last < paragraph.length) segments.push({ type: 'text', text: paragraph.slice(last) })
      return segments
    })
}

// Display text of each concept key, from the story itself.
export function conceptTexts(context: string): Record<string, string> {
  const texts: Record<string, string> = {}
  for (const paragraph of parseStory(context)) {
    for (const segment of paragraph) {
      if (segment.type === 'concept') texts[segment.key] = segment.text
    }
  }
  return texts
}

// The "class" of pieces that belong nowhere in the model.
export const OUT_OF_MODEL = 'fora'

export const PIECE_KIND_LABELS: Record<DesignPiece['part'], { group: string; hint: string }> = {
  dado: { group: 'Guarda', hint: 'É uma informação que alguém guarda.' },
  acao: { group: 'Faz', hint: 'É algo que alguém sabe fazer.' },
}

export function piecesIn(exercise: DesignExercise, classKey: string): DesignPiece[] {
  return exercise.pieces.filter((p) => p.class === classKey)
}

// How many items were right on the first try.
export function firstTry(items: { misses: number }[]): number {
  return items.filter((i) => i.misses === 0).length
}

export type StepKey = 'ler' | 'montar' | 'proteger' | 'codar'

export const STEP_LABELS: Record<StepKey, string> = {
  ler: 'Ler o caso',
  montar: 'Montar as classes',
  proteger: 'Proteger as regras',
  codar: 'Escrever o código',
}

export function stepsDone(p: DesignProgress): Record<StepKey, boolean> {
  return { ler: p.marked, montar: p.built, proteger: p.guarded, codar: p.solved }
}
