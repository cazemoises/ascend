import { useEffect, useRef, useState } from 'react'

import { getDesignModel, saveDesignModel, type CheckItem, type DesignCaseDetail, type StoredDesignModel } from '../../api'
import { IconCross } from '../icons'
import {
  CLASS_KIND_LABELS,
  RELATION_KIND_LABELS,
  emptyModel,
  newClass,
  normalizeModel,
  placeRule,
  removeClass,
  ruleHome,
  unplaceRule,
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
  // The rule in hand: being dragged, or tapped and waiting for a class.
  const [held, setHeld] = useState<string | null>(null)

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

  function addClass() {
    update({ ...model, classes: [...model.classes, newClass(model.classes)] })
  }

  function drop(classId: string) {
    const rule = designCase.rules.find((r) => r.key === held)
    setHeld(null)
    if (rule) update(placeRule(model, rule, classId))
  }

  if (loading) return <p className="muted">Carregando o seu modelo…</p>

  const submitted = Boolean(stored?.submitted_at)

  const loose = designCase.rules.filter((r) => ruleHome(model, r.key) === null)
  // Rules without a place are already on show in the tray above.
  const open = checklist.filter((item) => !item.ok && item.key !== 'regras')

  return (
    <div className="model-step">
      <section>
        <h2>Qual classe protege cada regra?</h2>
        <p className="muted">
          {model.classes.length === 0
            ? 'Crie a primeira classe. Em geral é a entidade que sofre as ações principais do caso.'
            : held
              ? 'Agora escolha a classe.'
              : loose.length > 0
                ? 'Arraste a regra até a classe, ou toque nela e escolha onde colocar.'
                : 'Toda regra tem dono. Mude de ideia quando quiser: tire a regra da classe e coloque em outra.'}
        </p>
        <div className="rule-tray">
          {loose.map((rule) => (
            <button
              key={rule.key}
              type="button"
              className="rule-chip"
              draggable
              aria-pressed={held === rule.key}
              onClick={() => setHeld((current) => (current === rule.key ? null : rule.key))}
              onDragStart={(event) => {
                event.dataTransfer.setData('text/plain', rule.key)
                event.dataTransfer.effectAllowed = 'move'
                setHeld(rule.key)
              }}
              onDragEnd={() => setHeld(null)}
            >
              {rule.text}
            </button>
          ))}
        </div>
      </section>

      <section className="class-grid" aria-label="Suas classes">
        {model.classes.map((c) => (
          <ClassEditor
            key={c.id}
            cls={c}
            others={model.classes.filter((o) => o.id !== c.id)}
            rules={designCase.rules.filter((r) => ruleHome(model, r.key) === c.id).map((r) => ({ ...r, member: model.rule_links[r.key].member }))}
            holding={held !== null}
            onDropRule={() => drop(c.id)}
            onRemoveRule={(rule) => update(unplaceRule(model, rule))}
            onChange={(patch) => updateClass(c.id, patch)}
            onRemove={() => update(removeClass(model, c.id))}
          />
        ))}
        <button type="button" className="class-new" onClick={addClass}>
          Nova classe
        </button>
      </section>

      {open.length > 0 && model.classes.length > 0 ? (
        <section className="review-points">
          <h2>Vale olhar de novo</h2>
          <ul>
            {open.map((item) => (
              <li key={item.key}>
                {item.title}
                {item.detail ? <span>{item.detail}</span> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="model-step__send">
        {!submitted ? (
          <button
            type="button"
            className="btn btn--primary"
            disabled={model.classes.length === 0 || saveState === 'saving'}
            onClick={() => void persist(true)}
          >
            Enviar para revisão
          </button>
        ) : null}
        <p className="muted" aria-live="polite">
          {saveState === 'pending' || saveState === 'saving'
            ? 'Salvando…'
            : submitted
              ? 'Enviado. Os colegas veem sempre a versão mais recente.'
              : loose.length > 0 && model.classes.length > 0
                ? `${loose.length === 1 ? 'Falta 1 regra' : `Faltam ${loose.length} regras`}. Dá para enviar assim mesmo.`
                : saveState === 'saved'
                  ? 'Rascunho salvo.'
                  : ''}
        </p>
        {error ? <p className="design-error">{error}</p> : null}
      </div>

      {stored && stored.reviews.length > 0 ? (
        <section>
          <h2>O que comentaram do seu modelo</h2>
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
    </div>
  )
}

interface PlacedRule {
  key: string
  text: string
  // The invariant or, in models from before, the method that holds it.
  member: string
}

interface ClassEditorProps {
  cls: ModelClass
  others: ModelClass[]
  rules: PlacedRule[]
  holding: boolean
  onDropRule: () => void
  onRemoveRule: (rule: PlacedRule) => void
  onChange: (patch: Partial<ModelClass>) => void
  onRemove: () => void
}

function ClassEditor({ cls, others, rules, holding, onDropRule, onRemoveRule, onChange, onRemove }: ClassEditorProps) {
  const label = cls.name || 'nova classe'
  // Placed rules are invariants too, but they are moved, not typed.
  const placed = new Set(rules.map((r) => r.text))
  return (
    <article
      className={holding ? 'class-card is-target' : 'class-card'}
      aria-label={`Classe ${label}`}
      onDragOver={(event) => {
        if (holding) event.preventDefault()
      }}
      onDrop={(event) => {
        event.preventDefault()
        onDropRule()
      }}
    >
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
        <button type="button" className="link-btn" onClick={onRemove}>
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
        <legend>Garante que</legend>
        {rules.map((rule) => (
          <div key={rule.key} className="placed disclose">
            <span>
              {rule.text}
              {rule.member !== rule.text ? <em> em {rule.member}()</em> : null}
            </span>
            <button type="button" className="icon-btn" aria-label={`Tirar daqui: ${rule.text}`} onClick={() => onRemoveRule(rule)}>
              <IconCross size={14} />
            </button>
          </div>
        ))}
        {cls.invariants.map((inv, i) =>
          placed.has(inv) ? null : (
            <div key={i} className="row">
              <input
                value={inv}
                placeholder="outra regra desta classe"
                aria-label="Regra da classe"
                onChange={(e) => onChange({ invariants: cls.invariants.map((x, j) => (j === i ? e.target.value : x)) })}
              />
              <button type="button" className="icon-btn" aria-label="Remover regra" onClick={() => onChange({ invariants: cls.invariants.filter((_, j) => j !== i) })}>
                <IconCross size={14} />
              </button>
            </div>
          ),
        )}
        {holding ? (
          <button type="button" className="class-card__drop" onClick={onDropRule}>
            Colocar aqui
          </button>
        ) : (
          <button type="button" className="link-btn" onClick={() => onChange({ invariants: [...cls.invariants, ''] })}>
            Escrever outra regra
          </button>
        )}
      </fieldset>

      <fieldset className="class-card__part">
        <legend>Atributos</legend>
        {cls.attributes.map((a, i) => {
          const set = (patch: Partial<typeof a>) =>
            onChange({ attributes: cls.attributes.map((x, j) => (j === i ? { ...x, ...patch } : x)) })
          return (
            <div key={i} className="row row--attr">
              <input value={a.name} placeholder="nome" aria-label="Nome do atributo" onChange={(e) => set({ name: e.target.value })} />
              <input value={a.type} placeholder="tipo" aria-label="Tipo do atributo" onChange={(e) => set({ type: e.target.value })} />
              <span className="row__flags">
                <button type="button" aria-pressed={a.private} onClick={() => set({ private: !a.private })}>privado</button>
                <button type="button" aria-pressed={a.identity} onClick={() => set({ identity: !a.identity })}>identidade</button>
              </span>
              <button type="button" className="icon-btn" aria-label={`Remover atributo ${a.name}`} onClick={() => onChange({ attributes: cls.attributes.filter((_, j) => j !== i) })}>
                <IconCross size={14} />
              </button>
            </div>
          )
        })}
        <button
          type="button"
          className="link-btn"
          onClick={() => onChange({ attributes: [...cls.attributes, { name: '', type: '', private: true, identity: false }] })}
        >
          Novo atributo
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
            <button type="button" className="icon-btn" aria-label={`Remover método ${m.name}`} onClick={() => onChange({ methods: cls.methods.filter((_, j) => j !== i) })}>
              <IconCross size={14} />
            </button>
          </div>
        ))}
        <button type="button" className="link-btn" onClick={() => onChange({ methods: [...cls.methods, { name: '' }] })}>
          Novo comportamento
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
                <button type="button" className="icon-btn" aria-label="Remover relação" onClick={() => onChange({ relations: cls.relations.filter((_, j) => j !== i) })}>
                  <IconCross size={14} />
                </button>
              </div>
            )
          })}
          <button
            type="button"
            className="link-btn"
            onClick={() => onChange({ relations: [...cls.relations, { to: others[0].id, kind: 'associacao' }] })}
          >
            Nova relação
          </button>
        </fieldset>
      ) : null}
    </article>
  )
}
