import { useEffect, useState, type FormEvent } from 'react'

import {
  addClassMembers,
  approveCourseRequest,
  deleteClass,
  dismissCourseRequest,
  listClasses,
  listCourseRequests,
  listCourses,
  listSales,
  removeClassMember,
  saveClass,
  type ClassMember,
  type CourseRequest,
  type CourseSummary,
  type Sale,
  type StudentClass,
} from '../api'
import { ConfirmButton } from '../components/ConfirmButton'
import { ErrorState } from '../components/ErrorState'
import { brDay, parseEmails, priceLabel } from '../lib/courses'
import { usePageTitle } from '../lib/usePageTitle'
import './courses.css'

interface Data {
  classes: StudentClass[]
  courses: CourseSummary[]
  requests: CourseRequest[]
  sales: Sale[]
}

async function fetchData(): Promise<Data> {
  const [classes, courses, requests, sales] = await Promise.all([
    listClasses(),
    listCourses(),
    listCourseRequests(),
    // 404 where payment isn't configured.
    listSales().catch(() => []),
  ])
  return { classes, courses, requests, sales }
}

// Runs a change and reloads; resolves to whether it worked.
type Run = (change: () => Promise<unknown>) => Promise<boolean>

export function ClassesPage() {
  usePageTitle('Acessos')
  const [data, setData] = useState<Data | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [name, setName] = useState('')

  useEffect(() => {
    let active = true
    fetchData()
      .then((loaded) => active && setData(loaded))
      .catch((err) => active && setLoadError(err instanceof Error ? err.message : 'Falha ao carregar as turmas'))
    return () => {
      active = false
    }
  }, [])

  const run: Run = async (change) => {
    setError(null)
    try {
      await change()
      setData(await fetchData())
      return true
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não consegui salvar.')
      return false
    }
  }

  // Shown right away, so a second click builds on the first one instead of
  // on what the server had answered before it.
  async function update(changed: StudentClass) {
    setData((d) => d && { ...d, classes: d.classes.map((c) => (c.id === changed.id ? changed : c)) })
    const saved = await run(() => saveClass(changed.id, changed))
    if (!saved) fetchData().then(setData).catch(() => {})
  }

  if (loadError || !data) {
    return (
      <main className="page-shell">
        <header className="page-head"><h1>Acessos</h1></header>
        {loadError ? <ErrorState title="Não consegui carregar as turmas" message={loadError} /> : <p className="status-message" role="status">Carregando turmas…</p>}
      </main>
    )
  }

  async function create(event: FormEvent) {
    event.preventDefault()
    if (await run(() => saveClass(null, { name, sees_recordings: false, courses: [] }))) setName('')
  }

  return (
    <main className="page-shell course-edit">
      <header className="page-head">
        <h1>Acessos</h1>
        <p className="page-head__lead">
          Cada turma abre os cursos marcados para os alunos dela. Aluno novo da mentoria precisa entrar numa turma que veja as gravações.
          Quem compra um curso pelo site entra sozinho na turma de compradores.
        </p>
      </header>
      {error ? <p className="status-error" role="alert">{error}</p> : null}

      {data.requests.length > 0 ? (
        <section>
          <h2 className="course-h2">Pedidos de acesso</h2>
          <ul className="edit-rows">
            {data.requests.map((r) => (
              <RequestRow key={`${r.course_slug}-${r.user_id}`} request={r} classes={data.classes} run={run} />
            ))}
          </ul>
        </section>
      ) : null}

      {data.sales.length > 0 ? (
        <section>
          <h2 className="course-h2">Vendas</h2>
          <ul className="edit-rows">
            {data.sales.map((s) => (
              <li key={`${s.email}-${s.created_at}`}>
                <span className="edit-rows__title">
                  {s.email}
                  <span className="field-hint">
                    {s.course_title}, {priceLabel(s.price_cents, s.billing)}
                  </span>
                </span>
                <SaleState sale={s} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {data.classes.map((c) => (
        <ClassSection key={c.id} item={c} courses={data.courses} run={run} onChange={(changed) => void update(changed)} />
      ))}

      <form className="inline-form" onSubmit={(e) => void create(e)}>
        <label>
          Nova turma
          <input required value={name} placeholder="POO, primeira turma" onChange={(e) => setName(e.target.value)} />
        </label>
        <button type="submit" className="btn">Criar turma</button>
      </form>
    </main>
  )
}

function SaleState({ sale }: { sale: Sale }) {
  const until = sale.paid_until ? `até ${brDay(sale.paid_until)}` : ''
  if (sale.status === 'pending') return <span className="tone--warn">Esperando o pagamento</span>
  if (!sale.paid) return <span className="tone--fail">Estornado</span>
  if (sale.status === 'canceled') return <span className="edit-rows__meta">Cancelou, acesso {until}</span>
  return <span className="tone--pass">Pago {until}</span>
}

function RequestRow({ request, classes, run }: { request: CourseRequest; classes: StudentClass[]; run: Run }) {
  const fitting = classes.filter((c) => c.courses.includes(request.course_slug))
  const [chosen, setChosen] = useState('')
  const [until, setUntil] = useState('')
  const classId = chosen || fitting[0]?.id || ''

  return (
    <li>
      <span className="edit-rows__title">
        {request.email}
        <span className="field-hint">{request.course_title}</span>
      </span>
      {fitting.length === 0 ? (
        <span className="edit-rows__meta">Marque este curso em uma turma para poder aprovar.</span>
      ) : (
        <span className="request-form">
          <label>
            Turma
            <select value={classId} onChange={(e) => setChosen(e.target.value)}>
              {fitting.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </label>
          <label>
            Último dia (opcional)
            <input type="date" value={until} onChange={(e) => setUntil(e.target.value)} />
          </label>
          <button type="button" className="btn btn--primary" onClick={() => void run(() => approveCourseRequest(request, classId, until || null))}>
            Aprovar
          </button>
        </span>
      )}
      <ConfirmButton confirm="Dispensar pedido?" onConfirm={() => void run(() => dismissCourseRequest(request))}>
        Dispensar
      </ConfirmButton>
    </li>
  )
}

interface ClassSectionProps {
  item: StudentClass
  courses: CourseSummary[]
  run: Run
  onChange: (changed: StudentClass) => void
}

function ClassSection({ item, courses, run, onChange }: ClassSectionProps) {
  const [emails, setEmails] = useState('')
  const [until, setUntil] = useState('')
  const parsed = parseEmails(emails)

  async function add(event: FormEvent) {
    event.preventDefault()
    if (await run(() => addClassMembers(item.id, parsed, until || null))) {
      setEmails('')
      setUntil('')
    }
  }

  return (
    <section className="class-section" aria-label={item.name}>
      <div className="course-edit__bar">
        <input
          className="title-input"
          aria-label="Nome da turma"
          defaultValue={item.name}
          onBlur={(e) => {
            const name = e.target.value.trim()
            if (name && name !== item.name) onChange({ ...item, name })
            else e.target.value = item.name
          }}
        />
        <ConfirmButton confirm="Apagar turma e acessos?" onConfirm={() => void run(() => deleteClass(item.id))}>
          Apagar turma
        </ConfirmButton>
      </div>

      <fieldset className="plain-fieldset">
        <legend>Esta turma vê</legend>
        {courses.map((c) => (
          <label key={c.slug} className="check">
            <input
              type="checkbox"
              checked={item.courses.includes(c.slug)}
              onChange={(e) => onChange({ ...item, courses: e.target.checked ? [...item.courses, c.slug] : item.courses.filter((s) => s !== c.slug) })}
            />
            <span>
              {c.title}
              {!c.published ? <span className="tone--warn"> Rascunho</span> : null}
            </span>
          </label>
        ))}
        <label className="check">
          <input type="checkbox" checked={item.sees_recordings} onChange={(e) => onChange({ ...item, sees_recordings: e.target.checked })} />
          <span>Gravações da mentoria</span>
        </label>
      </fieldset>

      {item.members.length > 0 ? (
        <ul className="edit-rows">
          {item.members.map((m) => (
            <MemberRow key={m.email} member={m} classId={item.id} run={run} />
          ))}
        </ul>
      ) : (
        <p className="muted">Nenhum aluno nesta turma.</p>
      )}

      <form className="inline-form" onSubmit={(e) => void add(e)}>
        <label className="inline-form__wide">
          E-mails para adicionar
          <textarea rows={2} value={emails} placeholder="Pode colar vários de uma vez" onChange={(e) => setEmails(e.target.value)} />
        </label>
        <label>
          Último dia (opcional)
          <input type="date" value={until} onChange={(e) => setUntil(e.target.value)} />
        </label>
        <button type="submit" className="btn" disabled={parsed.length === 0}>
          {parsed.length > 1 ? `Adicionar ${parsed.length} alunos` : 'Adicionar aluno'}
        </button>
      </form>
    </section>
  )
}

function MemberRow({ member, classId, run }: { member: ClassMember; classId: string; run: Run }) {
  const current = member.expires_on ?? ''
  return (
    <li>
      <span className="edit-rows__title">
        {member.email}
        {!member.joined ? <span className="field-hint">Ainda não entrou no Ascend</span> : null}
      </span>
      {!member.active ? <span className="tone--warn">Vencido</span> : null}
      <label className="member-until">
        Último dia
        <input
          key={current}
          type="date"
          defaultValue={current}
          onBlur={(e) => {
            const value = e.target.value
            // A half-typed date reads as empty: only a real change is saved.
            if (e.target.validity.badInput || value === current) return
            void run(() => addClassMembers(classId, [member.email], value || null))
          }}
        />
      </label>
      <ConfirmButton confirm="Tirar da turma?" onConfirm={() => void run(() => removeClassMember(classId, member.email))}>
        Tirar
      </ConfirmButton>
    </li>
  )
}
