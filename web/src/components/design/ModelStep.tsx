import { useEffect, useRef, useState } from 'react'

import { getDesignModel, saveDesignModel, type CheckItem, type DesignCaseDetail, type StoredDesignModel } from '../../api'
import {
  CLASS_KIND_LABELS,
  RELATION_KIND_LABELS,
  emptyModel,
  newClass,
  normalizeModel,
  removeClass,
  ruleTargets,
  type ClassKind,
  type DesignModel,
  type ModelClass,
  type RelationKind,
} from '../../lib/design'

interface Props {
  designCase: DesignCaseDetail
  onSubmitted: () => void
}

type SaveState = 'idle' | 'pending' | 'saving' | 'saved' | 'error'

// Step 2: build the class model. Drafts save on their own a moment after the
// last edit; the checklist comes back from the server with every save.
export function ModelStep({ designCase, onSubmitted }: Props) {
  const [model, setModel] = useState<DesignModel>(emptyModel())
  const [stored, setStored] = useState<StoredDesignModel | null>(null)
  const [checklist, setChecklist] = useState<CheckItem[]>([])
  const [loading, setLoading] = useState(true)
  const [saveState, setSaveState] = useState<SaveState>('idle')
  const [error, setError] = useState<string | null>(null)
  const dirty = useRef(false)

  useEffect(() => {
    let active = true
    getDesignModel(designCase.slug)
      .then((res) => {
        if (!active) return
        setStored(res.model)
        setModel(res.model ? normalizeModel(res.model.model) : emptyModel())
        setChecklist(res.checklist)
      })
      .catch((err) => active && setError(err instanceof Error ? err.message : 'Falha ao carregar o modelo'))
      .finally(() => active && setLoading(false))
    return () => {
      active = false
    }
  }, [designCase.slug])

  useEffect(() => {
    if (!dirty.current) return
    setSaveState('pending')
    const timer = window.setTimeout(() => void persist(false), 900)
    return () => window.clearTimeout(timer)
    // persist only reads the latest model through this effect's closure.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model])

  async function persist(submit: boolean) {
    setSaveState('saving')
    setError(null)
    try {
      const res = await saveDesignModel(designCase.slug, model, submit)
      setStored(res.model)
      setChecklist(res.checklist)
      setSaveState('saved')
      if (submit) onSubmitted()
    } catch (err) {
      setSaveState('error')
      setError(err instanceof Error ? err.message : 'Não foi possível salvar.')
    }
  }

  function update(next: DesignModel) {
    dirty.current = true
    setModel(next)
  }

  function updateClass(id: string, patch: Partial<ModelClass>) {
    update({ ...model, classes: model.classes.map((c) => (c.id === id ? { ...c, ...patch } : c)) })
  }

  function addClass(kind: ClassKind) {
    update({ ...model, classes: [...model.classes, newClass(model.classes, kind)] })
  }

  if (loading) return <p className="design-muted">Carregando o seu modelo…</p>

  const submitted = Boolean(stored?.submitted_at)
  const pendingChecks = checklist.filter((item) => !item.ok).length

  return (
    <div className="model-step">
      <p className="design-lead">
        Desenhe as classes que você acha que o caso pede. Não há um modelo único certo: a lista ao lado aponta o que
        vale olhar de novo, e os colegas comentam na etapa 4.
      </p>

      <div className="model-step__grid">
        <div className="model-step__classes">
          {model.classes.length === 0 ? (
            <p className="design-empty">
              Comece pela coisa mais importante do caso. Em geral é a entidade que sofre as ações principais.
            </p>
          ) : null}
          {model.classes.map((c) => (
            <ClassEditor
              key={c.id}
              cls={c}
              others={model.classes.filter((o) => o.id !== c.id)}
              onChange={(patch) => updateClass(c.id, patch)}
              onRemove={() => update(removeClass(model, c.id))}
            />
          ))}
          <div className="model-step__add">
            <button type="button" className="design-btn" onClick={() => addClass('entidade')}>
              Adicionar entidade
            </button>
            <button type="button" className="design-btn" onClick={() => addClass('objeto_de_valor')}>
              Adicionar objeto de valor
            </button>
            <button type="button" className="design-btn design-btn--quiet" onClick={() => addClass('servico')}>
              Adicionar serviço
            </button>
          </div>
        </div>

        <aside className="model-step__side">
          <section className="side-block">
            <h3>Onde mora cada regra</h3>
            <p className="design-muted">Ligue cada regra ao método ou à invariante que a protege.</p>
            <ul className="rule-links">
              {designCase.rules.map((rule) => {
                const link = model.rule_links[rule.key] ?? { class: '', member: '' }
                const target = model.classes.find((c) => c.id === link.class)
                const setLink = (cls: string, member: string) =>
                  update({ ...model, rule_links: { ...model.rule_links, [rule.key]: { class: cls, member } } })
                return (
                  <li key={rule.key}>
                    <p>{rule.text}</p>
                    <div className="rule-links__pick">
                      <select aria-label={`Classe da regra: ${rule.text}`} value={link.class} onChange={(e) => setLink(e.target.value, '')}>
                        <option value="">classe…</option>
                        {model.classes.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name || 'sem nome'}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label={`Método ou invariante da regra: ${rule.text}`}
                        value={link.member}
                        disabled={!target}
                        onChange={(e) => setLink(link.class, e.target.value)}
                      >
                        <option value="">{target && ruleTargets(target).length === 0 ? 'crie um método ou invariante' : 'método ou invariante…'}</option>
                        {target ? ruleTargets(target).map((m) => <option key={m} value={m}>{m}</option>) : null}
                      </select>
                    </div>
                  </li>
                )
              })}
            </ul>
          </section>

          <section className="side-block">
            <h3>Pontos para revisar</h3>
            <ul className="checklist">
              {checklist.map((item) => (
                <li key={item.key} className={item.ok ? 'is-ok' : 'is-open'}>
                  <span className="checklist__mark" aria-hidden="true">{item.ok ? '✓' : '!'}</span>
                  <span>
                    {item.title}
                    {!item.ok && item.detail ? <span className="checklist__detail">{item.detail}</span> : null}
                  </span>
                </li>
              ))}
            </ul>
          </section>

          <section className="side-block side-block--submit">
            <p className="design-muted" aria-live="polite">
              {saveState === 'pending' || saveState === 'saving' ? 'Salvando rascunho…' : null}
              {saveState === 'saved' ? (submitted ? 'Salvo. Os colegas veem a versão mais recente.' : 'Rascunho salvo.') : null}
              {saveState === 'idle' && submitted ? 'Enviado para revisão. Você ainda pode editar.' : null}
            </p>
            {!submitted ? (
              <button
                type="button"
                className="design-btn design-btn--primary"
                disabled={model.classes.length === 0 || saveState === 'saving'}
                onClick={() => void persist(true)}
              >
                {pendingChecks > 0 ? `Enviar para revisão (${pendingChecks} pontos abertos)` : 'Enviar para revisão'}
              </button>
            ) : null}
            {error ? <p className="design-error">{error}</p> : null}
          </section>

          {stored && stored.reviews.length > 0 ? (
            <section className="side-block">
              <h3>Comentários no seu modelo</h3>
              <ul className="reviews">
                {stored.reviews.map((r) => (
                  <li key={r.id}>
                    <p className="reviews__who">{r.reviewer_email.split('@')[0]}</p>
                    <p>{r.body}</p>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </aside>
      </div>
    </div>
  )
}

interface ClassEditorProps {
  cls: ModelClass
  others: ModelClass[]
  onChange: (patch: Partial<ModelClass>) => void
  onRemove: () => void
}

function ClassEditor({ cls, others, onChange, onRemove }: ClassEditorProps) {
  const label = cls.name || 'nova classe'
  return (
    <section className={`class-card class-card--${cls.kind}`} aria-label={`Classe ${label}`}>
      <div className="class-card__head">
        <input
          className="class-card__name"
          value={cls.name}
          placeholder="Nome da classe"
          aria-label="Nome da classe"
          onChange={(e) => onChange({ name: e.target.value })}
        />
        <select
          aria-label={`Tipo de ${label}`}
          value={cls.kind}
          onChange={(e) => {
            const kind = e.target.value as ClassKind
            onChange({ kind, immutable: kind === 'objeto_de_valor' ? true : cls.immutable })
          }}
        >
          {(Object.keys(CLASS_KIND_LABELS) as ClassKind[]).map((k) => (
            <option key={k} value={k}>
              {CLASS_KIND_LABELS[k]}
            </option>
          ))}
        </select>
        <button type="button" className="design-link" onClick={onRemove}>
          Remover
        </button>
      </div>
      {cls.kind === 'objeto_de_valor' ? (
        <label className="class-card__check">
          <input type="checkbox" checked={cls.immutable} onChange={(e) => onChange({ immutable: e.target.checked })} />
          Imutável (para mudar, cria-se outro)
        </label>
      ) : null}

      <fieldset className="class-card__part">
        <legend>Atributos</legend>
        {cls.attributes.map((a, i) => {
          const set = (patch: Partial<typeof a>) =>
            onChange({ attributes: cls.attributes.map((x, j) => (j === i ? { ...x, ...patch } : x)) })
          return (
            <div key={i} className="row row--attr">
              <input value={a.name} placeholder="nome" aria-label="Nome do atributo" onChange={(e) => set({ name: e.target.value })} />
              <input value={a.type} placeholder="tipo" aria-label="Tipo do atributo" onChange={(e) => set({ type: e.target.value })} />
              <label>
                <input type="checkbox" checked={a.private} onChange={(e) => set({ private: e.target.checked })} /> privado
              </label>
              <label>
                <input type="checkbox" checked={a.identity} onChange={(e) => set({ identity: e.target.checked })} /> identidade
              </label>
              <button type="button" className="design-link" aria-label={`Remover atributo ${a.name}`} onClick={() => onChange({ attributes: cls.attributes.filter((_, j) => j !== i) })}>
                ×
              </button>
            </div>
          )
        })}
        <button
          type="button"
          className="design-link"
          onClick={() => onChange({ attributes: [...cls.attributes, { name: '', type: '', private: true, identity: false }] })}
        >
          + atributo
        </button>
      </fieldset>

      <fieldset className="class-card__part">
        <legend>Comportamentos</legend>
        {cls.methods.map((m, i) => (
          <div key={i} className="row">
            <input
              value={m.name}
              placeholder="ex.: sacar"
              aria-label="Nome do método"
              onChange={(e) => onChange({ methods: cls.methods.map((x, j) => (j === i ? { name: e.target.value } : x)) })}
            />
            <button type="button" className="design-link" aria-label={`Remover método ${m.name}`} onClick={() => onChange({ methods: cls.methods.filter((_, j) => j !== i) })}>
              ×
            </button>
          </div>
        ))}
        <button type="button" className="design-link" onClick={() => onChange({ methods: [...cls.methods, { name: '' }] })}>
          + comportamento
        </button>
      </fieldset>

      <fieldset className="class-card__part">
        <legend>Invariantes</legend>
        {cls.invariants.map((inv, i) => (
          <div key={i} className="row">
            <input
              value={inv}
              placeholder="ex.: saldo nunca é negativo"
              aria-label="Invariante"
              onChange={(e) => onChange({ invariants: cls.invariants.map((x, j) => (j === i ? e.target.value : x)) })}
            />
            <button type="button" className="design-link" aria-label="Remover invariante" onClick={() => onChange({ invariants: cls.invariants.filter((_, j) => j !== i) })}>
              ×
            </button>
          </div>
        ))}
        <button type="button" className="design-link" onClick={() => onChange({ invariants: [...cls.invariants, ''] })}>
          + invariante
        </button>
      </fieldset>

      {others.length > 0 ? (
        <fieldset className="class-card__part">
          <legend>Relações</legend>
          {cls.relations.map((r, i) => {
            const set = (patch: Partial<typeof r>) =>
              onChange({ relations: cls.relations.map((x, j) => (j === i ? { ...x, ...patch } : x)) })
            return (
              <div key={i} className="row">
                <select aria-label="Tipo da relação" value={r.kind} onChange={(e) => set({ kind: e.target.value as RelationKind })}>
                  {(Object.keys(RELATION_KIND_LABELS) as RelationKind[]).map((k) => (
                    <option key={k} value={k}>
                      {RELATION_KIND_LABELS[k]}
                    </option>
                  ))}
                </select>
                <select aria-label="Classe relacionada" value={r.to} onChange={(e) => set({ to: e.target.value })}>
                  {others.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name || 'sem nome'}
                    </option>
                  ))}
                </select>
                <button type="button" className="design-link" aria-label="Remover relação" onClick={() => onChange({ relations: cls.relations.filter((_, j) => j !== i) })}>
                  ×
                </button>
              </div>
            )
          })}
          <button
            type="button"
            className="design-link"
            onClick={() => onChange({ relations: [...cls.relations, { to: others[0].id, kind: 'associacao' }] })}
          >
            + relação
          </button>
        </fieldset>
      ) : null}
    </section>
  )
}
