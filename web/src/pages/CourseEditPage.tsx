import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'

import {
  createCourse,
  deleteCourse,
  getCourse,
  orderCourseLessons,
  updateCourse,
  type Billing,
  type CourseInput,
  type CourseLessonSummary,
} from '../api'
import { useAuth } from '../auth/useAuth'
import { BackLink } from '../components/BackLink'
import { ConfirmButton } from '../components/ConfirmButton'
import { ErrorState } from '../components/ErrorState'
import { lessonPath, move, parsePrice, slugify } from '../lib/courses'
import { usePageTitle } from '../lib/usePageTitle'
import './courses.css'

const EMPTY: CourseInput = { slug: '', title: '', tagline: '', description: '', offer: '', price_cents: null, billing: 'monthly', published: false }

export function CourseEditPage() {
  const { slug } = useParams()
  return <Editor key={slug ?? 'novo'} slug={slug} />
}

function Editor({ slug }: { slug?: string }) {
  usePageTitle(slug ? 'Editar curso' : 'Criar curso')
  const navigate = useNavigate()
  const { user } = useAuth()
  const [price, setPrice] = useState('')
  const [form, setForm] = useState<CourseInput | null>(slug ? null : EMPTY)
  const [lessons, setLessons] = useState<CourseLessonSummary[]>([])
  const [loadError, setLoadError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    if (!slug) return
    let active = true
    getCourse(slug)
      .then(({ title, tagline, description, offer, price_cents, billing, published, outline }) => {
        if (!active) return
        setForm({ slug, title, tagline, description, offer, price_cents, billing, published })
        setPrice(price_cents === null ? '' : (price_cents / 100).toFixed(2).replace('.', ','))
        setLessons(outline)
      })
      .catch((err) => active && setLoadError(err instanceof Error ? err.message : 'Falha ao carregar o curso'))
    return () => {
      active = false
    }
  }, [slug])

  const back = slug ? <BackLink to={`/cursos/${slug}`}>Ver o curso</BackLink> : <BackLink to="/cursos">Cursos</BackLink>
  if (loadError || !form) {
    return (
      <main className="page-shell">
        {back}
        {loadError ? <ErrorState title="Não consegui abrir o curso" message={loadError} /> : <p className="status-message" role="status">Carregando o curso…</p>}
      </main>
    )
  }

  function change(patch: Partial<CourseInput>) {
    setSaved(false)
    setForm((f) => f && { ...f, ...patch })
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    if (!form) return
    const cents = price.trim() === '' ? null : parsePrice(price)
    if (price.trim() !== '' && cents === null) {
      setError('Escreva o preço como 59,90, ou deixe em branco.')
      return
    }
    setSaving(true)
    setError(null)
    try {
      // A new course takes its address from the title; after that the
      // address stays, so links already sent keep working.
      const input = { ...form, price_cents: cents, slug: slug ?? slugify(form.title) }
      if (slug) {
        await updateCourse(slug, input)
        setSaved(true)
      } else {
        await createCourse(input)
        navigate(`/cursos/${input.slug}/editar`, { replace: true })
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não consegui salvar.')
    } finally {
      setSaving(false)
    }
  }

  async function reorder(from: number, step: -1 | 1) {
    const before = lessons
    const after = move(lessons, from, step)
    if (after === before || !slug) return
    setLessons(after)
    setError(null)
    try {
      await orderCourseLessons(slug, after.map((l) => l.id))
    } catch (err) {
      setLessons(before)
      setError(err instanceof Error ? err.message : 'Não consegui mudar a ordem.')
    }
  }

  async function remove() {
    if (!slug) return
    try {
      await deleteCourse(slug)
      navigate('/cursos', { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não consegui apagar.')
    }
  }

  return (
    <main className="page-shell course-edit">
      {back}
      <header className="page-head">
        <h1>{slug ? 'Editar curso' : 'Criar curso'}</h1>
      </header>

      {slug ? (
        <section>
          <div className="course-edit__bar">
            <h2>Aulas</h2>
            <Link className="btn" to={`/cursos/${slug}/aulas/nova`}>
              Adicionar aula
            </Link>
          </div>
          {lessons.length === 0 ? <p className="empty">Nenhuma aula ainda.</p> : null}
          <ol className="edit-rows">
            {lessons.map((lesson, i) => (
              <li key={lesson.id}>
                <Link to={`${lessonPath(slug, lesson.slug)}/editar`}>{lesson.title}</Link>
                <span className="edit-rows__meta">
                  {!lesson.has_video ? 'Sem vídeo' : lesson.preview ? 'Aula grátis' : ''}
                  {!lesson.published ? <span className="tone--warn"> Rascunho</span> : null}
                </span>
                <OrderButtons title={lesson.title} index={i} count={lessons.length} onMove={(step) => void reorder(i, step)} />
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      <form className="stack-form" onSubmit={(e) => void save(e)}>
        {slug ? <h2>Sobre o curso</h2> : null}
        <label>
          Título
          <input required maxLength={120} value={form.title} onChange={(e) => change({ title: e.target.value })} />
        </label>
        <label>
          Uma frase sobre o curso
          <input value={form.tagline} onChange={(e) => change({ tagline: e.target.value })} />
        </label>
        <label>
          O que a pessoa vai aprender e o que precisa saber antes (Markdown)
          <textarea rows={8} value={form.description} onChange={(e) => change({ description: e.target.value })} />
        </label>
        <div className="form-pair form-pair--price">
          <label>
            Preço em reais
            <input inputMode="decimal" placeholder="59,90" value={price} onChange={(e) => { setSaved(false); setPrice(e.target.value) }} />
          </label>
          <label>
            Cobrança
            <select value={form.billing} onChange={(e) => change({ billing: e.target.value as Billing })}>
              <option value="monthly">Todo mês</option>
              <option value="once">Uma vez só</option>
            </select>
          </label>
        </div>
        <p className="field-hint">
          {user?.can_buy
            ? 'Com preço, a pessoa paga pelo Asaas e o acesso abre sozinho. Em branco, ela pede acesso e você libera. Quem já assina continua pagando o preço antigo.'
            : 'O pagamento ainda não está ligado neste ambiente: por enquanto a pessoa pede acesso e você libera.'}
        </p>
        <label>
          Texto ao lado do preço (Markdown)
          <textarea rows={4} value={form.offer} onChange={(e) => change({ offer: e.target.value })} />
          <span className="field-hint">O que está incluído, por exemplo. Só aparece para quem ainda não tem o curso.</span>
        </label>
        <label className="check">
          <input type="checkbox" checked={form.published} onChange={(e) => change({ published: e.target.checked })} />
          <span>
            Publicado
            <span className="field-hint">Todos veem a ementa. As aulas abrem só para quem tem o curso, menos as grátis.</span>
          </span>
        </label>
        {error ? <p className="status-error" role="alert">{error}</p> : null}
        <div className="course-actions">
          <button type="submit" className="btn btn--primary" disabled={saving}>
            {saving ? 'Salvando…' : slug ? 'Salvar curso' : 'Criar curso'}
          </button>
          {saved ? <span role="status" className="tone--pass">Salvo</span> : null}
          {slug ? (
            <ConfirmButton confirm="Apagar curso e aulas?" onConfirm={() => void remove()}>
              Apagar curso
            </ConfirmButton>
          ) : null}
        </div>
      </form>
    </main>
  )
}

export function OrderButtons({ title, index, count, onMove }: { title: string; index: number; count: number; onMove: (step: -1 | 1) => void }) {
  return (
    <span className="order-buttons">
      <button type="button" aria-label={`Subir ${title}`} disabled={index === 0} onClick={() => onMove(-1)}>
        <Chevron up />
      </button>
      <button type="button" aria-label={`Descer ${title}`} disabled={index === count - 1} onClick={() => onMove(1)}>
        <Chevron />
      </button>
    </span>
  )
}

function Chevron({ up = false }: { up?: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={up ? 'm6 15 6-6 6 6' : 'm6 9 6 6 6-6'} />
    </svg>
  )
}
