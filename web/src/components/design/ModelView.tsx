import { CLASS_KIND_LABELS, RELATION_KIND_LABELS, type DesignModel } from '../../lib/design'

// Read-only rendering of a class model, used for colleagues' models.
export function ModelView({ model, rules }: { model: DesignModel; rules: { key: string; text: string }[] }) {
  const names = new Map(model.classes.map((c) => [c.id, c.name || 'sem nome']))
  if (model.classes.length === 0) return <p className="muted">Modelo vazio.</p>
  return (
    <div className="model-view">
      {model.classes.map((c) => (
        <section key={c.id} className={`uml uml--${c.kind}`}>
          <header className="uml__head">
            <span className="uml__name">{c.name || 'sem nome'}</span>
            <span className="uml__kind">
              {CLASS_KIND_LABELS[c.kind]}
              {c.kind === 'objeto_de_valor' && c.immutable ? ', imutável' : ''}
            </span>
          </header>
          {c.attributes.length > 0 ? (
            <ul className="uml__list">
              {c.attributes.map((a, i) => (
                <li key={i}>
                  <code>
                    {a.private ? '-' : '+'} {a.name}
                    {a.type ? `: ${a.type}` : ''}
                  </code>
                  {a.identity ? <span className="uml__flag">identidade</span> : null}
                </li>
              ))}
            </ul>
          ) : null}
          {c.methods.length > 0 ? (
            <ul className="uml__list">
              {c.methods.map((m, i) => (
                <li key={i}>
                  <code>+ {m.name}()</code>
                </li>
              ))}
            </ul>
          ) : null}
          {c.invariants.length > 0 ? (
            <ul className="uml__list uml__list--invariants">
              {c.invariants.map((inv, i) => (
                <li key={i}>{inv}</li>
              ))}
            </ul>
          ) : null}
          {c.relations.length > 0 ? (
            <ul className="uml__list uml__list--relations">
              {c.relations.map((r, i) => (
                <li key={i}>
                  {RELATION_KIND_LABELS[r.kind]} <strong>{names.get(r.to) ?? '?'}</strong>
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      ))}
      <ul className="model-view__rules">
        {rules.map((rule) => {
          const link = model.rule_links[rule.key]
          return (
            <li key={rule.key}>
              <span>{rule.text}</span>
              <span className={link ? '' : 'is-missing'}>
                {link ? `${names.get(link.class) ?? '?'}${link.member !== rule.text ? `, em ${link.member}` : ''}` : 'sem lugar no modelo'}
              </span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
