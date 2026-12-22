// Pure helpers for the design journey pages (no React, no fetch).

import type { DesignProgress } from '../api'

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

export type ClassKind = 'entidade' | 'objeto_de_valor' | 'servico'
export type RelationKind = 'composicao' | 'associacao'

export const CLASS_KIND_LABELS: Record<ClassKind, string> = {
  entidade: 'Entidade',
  objeto_de_valor: 'Objeto de valor',
  servico: 'Serviço',
}

export const RELATION_KIND_LABELS: Record<RelationKind, string> = {
  composicao: 'é dono de (composição)',
  associacao: 'conhece (associação)',
}

export interface ModelAttribute { name: string; type: string; private: boolean; identity: boolean }
export interface ModelMethod { name: string }
export interface ModelRelation { to: string; kind: RelationKind }
export interface ModelClass {
  id: string
  name: string
  kind: ClassKind
  immutable: boolean
  attributes: ModelAttribute[]
  methods: ModelMethod[]
  invariants: string[]
  relations: ModelRelation[]
}
export interface RuleLink { class: string; member: string }
export interface DesignModel { classes: ModelClass[]; rule_links: Record<string, RuleLink> }

export function emptyModel(): DesignModel {
  return { classes: [], rule_links: {} }
}

// Fills in lists the server may have sent as null, so components can map
// over them without guards.
export function normalizeModel(raw: unknown): DesignModel {
  const model = (raw ?? {}) as Partial<DesignModel>
  return {
    classes: (model.classes ?? []).map((c) => ({
      ...c,
      immutable: Boolean(c.immutable),
      attributes: c.attributes ?? [],
      methods: c.methods ?? [],
      invariants: c.invariants ?? [],
      relations: c.relations ?? [],
    })),
    rule_links: model.rule_links ?? {},
  }
}

export function newClass(existing: ModelClass[], kind: ClassKind = 'entidade'): ModelClass {
  let n = existing.length + 1
  const ids = new Set(existing.map((c) => c.id))
  while (ids.has(`c${n}`)) n++
  return { id: `c${n}`, name: '', kind, immutable: kind === 'objeto_de_valor', attributes: [], methods: [], invariants: [], relations: [] }
}

// Members a rule can be placed in: the class's methods and invariants.
export function ruleTargets(cls: ModelClass): string[] {
  return [...cls.methods.map((m) => m.name), ...cls.invariants].filter((m) => m.trim() !== '')
}

// Removing a class must not leave relations or rule links pointing at it.
export function removeClass(model: DesignModel, id: string): DesignModel {
  const rule_links = Object.fromEntries(Object.entries(model.rule_links).filter(([, link]) => link.class !== id))
  return {
    classes: model.classes.filter((c) => c.id !== id).map((c) => ({ ...c, relations: c.relations.filter((r) => r.to !== id) })),
    rule_links,
  }
}

// A rule lives in a class as one of its invariants: placing it adds the
// rule's text to the class and links the rule there. Moving it takes the
// text out of the class it was in.
export function placeRule(model: DesignModel, rule: { key: string; text: string }, classId: string): DesignModel {
  const clean = unplaceRule(model, rule)
  return {
    classes: clean.classes.map((c) =>
      c.id === classId && !c.invariants.includes(rule.text) ? { ...c, invariants: [...c.invariants, rule.text] } : c,
    ),
    rule_links: { ...clean.rule_links, [rule.key]: { class: classId, member: rule.text } },
  }
}

export function unplaceRule(model: DesignModel, rule: { key: string; text: string }): DesignModel {
  const link = model.rule_links[rule.key]
  if (!link) return model
  return {
    classes: model.classes.map((c) =>
      c.id === link.class ? { ...c, invariants: c.invariants.filter((inv) => inv !== rule.text) } : c,
    ),
    rule_links: Object.fromEntries(Object.entries(model.rule_links).filter(([key]) => key !== rule.key)),
  }
}

// The class a rule sits in, or null when it has none (or its class or
// member is gone: the server's checklist counts that as unplaced too).
export function ruleHome(model: DesignModel, ruleKey: string): string | null {
  const link = model.rule_links[ruleKey]
  const home = link && model.classes.find((c) => c.id === link.class)
  return home && ruleTargets(home).includes(link.member) ? home.id : null
}

export type StepKey = 'ler' | 'modelar' | 'provar' | 'revisar'

export const STEP_LABELS: Record<StepKey, string> = {
  ler: 'Ler o caso',
  modelar: 'Modelar',
  provar: 'Provar no código',
  revisar: 'Revisar colegas',
}

export function stepsDone(p: DesignProgress): Record<StepKey, boolean> {
  return { ler: p.marked, modelar: p.model_status === 'submitted', provar: p.solved, revisar: p.reviews_given > 0 }
}
