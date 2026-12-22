import { useEffect, useState, type FormEvent } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'

import {
  deleteCourseLesson,
  getCourseLesson,
  listChallenges,
  listDesignCases,
  saveCourseLesson,
  type CourseItem,
  type CourseLessonInput,
} from '../api'
import { BackLink } from '../components/BackLink'
import { ConfirmButton } from '../components/ConfirmButton'
import { ErrorState } from '../components/ErrorState'
import { lessonPath, move } from '../lib/courses'
import { usePageTitle } from '../lib/usePageTitle'
import { OrderButtons } from './CourseEditPage'
import './courses.css'

type Option = Pick<CourseItem, 'kind' | 'ref' | 'title'>
type Form = Omit<CourseLessonInput, 'items'> & { items: (Option & { course_only: boolean })[] }

const EMPTY: Form = { title: '', summary: '', notes: '', minutes: 0, published: false, preview: false, video_link: '', items: [] }

export function CourseLessonEditPage() {
  const { slug = '', id } = useParams()
  return <Editor key={id ?? 'nova'} slug={slug} id={id ?? null} />
}

function Editor({ slug, id }: { slug: string; id: string | null }) {
  usePageTitle(id ? 'Editar aula' : 'Adicionar aula')
  const navigate = useNavigate()
  const [form, setForm] = useState<Form | null>(id ? null : EMPTY)
  const [options, setOptions] = useState<Option[]>([])
  const [loadError, setLoadError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const { state } = useLocation() as { state: { warning?: string } | null }
  const [warning, setWarning] = useState<string | null>(state?.warning ?? null)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    let active = true
    const lesson = id ? getCourseLesson(slug, id) : null
    lesson
      ?.then((l) => {
        if (!active) return
        setForm({
          title: l.title,
          summary: l.summary,
          notes: l.notes,
          minutes: l.minutes,
          published: l.published,
          preview: l.preview,
          video_link: l.video_link ?? '',
          items: l.items.map(({ kind, ref, title, course_only }) => ({ kind, ref, title, course_only })),
        })
      })
      .catch((err) => active && setLoadError(err instanceof Error ? err.message : 'Falha ao carregar a aula'))
    Promise.all([listChallenges(), listDesignCases()])
      .then(([challenges, cases]) => {
        if (!active) return
        setOptions([
          ...challenges.map((c) => ({ kind: 'challenge' as const, ref: c.id, title: c.title })),
          ...cases.map((c) => ({ kind: 'design' as const, ref: c.slug, title: c.title })),
        ])
      })
      .catch(() => active && setError('Não consegui carregar a lista de exercícios. O resto da aula pode ser salvo.'))
    return () => {
      active = false
    }
  }, [slug, id])

  const back = <BackLink to={`/cursos/${slug}/editar`}>Editar curso</BackLink>
  if (loadError || !form) {
    return (
      <main className="page-shell">
        {back}
        {loadError ? <ErrorState title="Não consegui abrir a aula" message={loadError} /> : <p className="status-message" role="status">Carregando a aula…</p>}
      </main>
    )
  }

  function change(patch: Partial<Form>) {
    setSaved(false)
    setForm((f) => f && { ...f, ...patch })
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    if (!form) return
    setSaving(true)
    setError(null)
    setWarning(null)
    try {
      const out = await saveCourseLesson(slug, id, {
        ...form,
        items: form.items.map(({ kind, ref, course_only }) => ({ kind, ref, course_only })),
      })
      setWarning(out.warning ?? null)
      setSaved(true)
      // With a warning to read, stay on the screen that shows it.
      if (!id && !out.warning) navigate(`/cursos/${slug}/editar`)
      else if (!id) navigate(`${lessonPath(slug, out.id)}/editar`, { replace: true, state: { warning: out.warning } })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não consegui salvar.')
    } finally {
      setSaving(false)
    }
  }

  async function remove() {
    if (!id) return
    try {
      await deleteCourseLesson(slug, id)
      navigate(`/cursos/${slug}/editar`, { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não consegui apagar.')
    }
  }

  const chosen = new Set(form.items.map((i) => `${i.kind}:${i.ref}`))
  const available = options.filter((o) => !chosen.has(`${o.kind}:${o.ref}`))

  function add(key: string) {
    const option = options.find((o) => `${o.kind}:${o.ref}` === key)
    if (option && form) change({ items: [...form.items, { ...option, course_only: false }] })
  }

  return (
    <main className="page-shell course-edit">
      {back}
      <header className="page-head">
        <h1>{id ? 'Editar aula' : 'Adicionar aula'}</h1>
      </header>

      <form className="stack-form" onSubmit={(e) => void save(e)}>
        <label>
          Título
          <input required maxLength={160} value={form.title} onChange={(e) => change({ title: e.target.value })} />
        </label>
        <label>
          Resumo em uma ou duas frases
          <input value={form.summary} onChange={(e) => change({ summary: e.target.value })} />
          <span className="field-hint">Aparece na ementa, mesmo para quem não tem o curso.</span>
        </label>
        <div className="form-pair">
          <label>
            Link do vídeo no Google Drive ou no YouTube
            <input value={form.video_link} placeholder="https://drive.google.com/file/d/…" onChange={(e) => change({ video_link: e.target.value })} />
          </label>
          <label>
            Minutos
            <input type="number" min={0} max={600} value={form.minutes || ''} onChange={(e) => change({ minutes: Number(e.target.value) || 0 })} />
          </label>
        </div>
        <p className="field-hint">
          No Drive, o Ascend libera o arquivo para cada aluno. No YouTube, mesmo não listado, quem tiver o link assiste sem passar por aqui.
        </p>
        <label>
          Texto da aula (Markdown)
          <textarea rows={14} value={form.notes} onChange={(e) => change({ notes: e.target.value })} />
        </label>

        <fieldset className="plain-fieldset">
          <legend>Exercícios</legend>
          <ol className="edit-rows">
            {form.items.map((item, i) => (
              <li key={`${item.kind}:${item.ref}`}>
                <span className="edit-rows__title">{item.title}</span>
                {item.kind === 'challenge' ? (
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={item.course_only}
                      onChange={(e) => change({ items: form.items.map((x, j) => (j === i ? { ...x, course_only: e.target.checked } : x)) })}
                    />
                    <span>Só no curso</span>
                  </label>
                ) : (
                  <span className="edit-rows__meta">Design</span>
                )}
                <OrderButtons title={item.title} index={i} count={form.items.length} onMove={(step) => change({ items: move(form.items, i, step) })} />
                <button type="button" className="link-btn" onClick={() => change({ items: form.items.filter((_, j) => j !== i) })}>
                  Tirar
                </button>
              </li>
            ))}
          </ol>
          <select aria-label="Adicionar exercício" value="" onChange={(e) => add(e.target.value)}>
            <option value="">Adicionar exercício…</option>
            <optgroup label="Desafios de código">
              {available.filter((o) => o.kind === 'challenge').map((o) => (
                <option key={o.ref} value={`${o.kind}:${o.ref}`}>{o.title}</option>
              ))}
            </optgroup>
            <optgroup label="Casos de design">
              {available.filter((o) => o.kind === 'design').map((o) => (
                <option key={o.ref} value={`${o.kind}:${o.ref}`}>{o.title}</option>
              ))}
            </optgroup>
          </select>
          {form.items.some((i) => i.course_only) ? (
            <p className="field-hint tone--warn">
              "Só no curso" tira o desafio da trilha dos alunos da mentoria, até de quem já resolveu.
            </p>
          ) : null}
        </fieldset>

        <label className="check">
          <input type="checkbox" checked={form.preview} onChange={(e) => change({ preview: e.target.checked })} />
          <span>
            Aula grátis
            <span className="field-hint">Abre para qualquer pessoa com login no Ascend.</span>
          </span>
        </label>
        <label className="check">
          <input type="checkbox" checked={form.published} onChange={(e) => change({ published: e.target.checked })} />
          <span>
            Publicada
            <span className="field-hint">Enquanto for rascunho, só você vê.</span>
          </span>
        </label>

        {error ? <p className="status-error" role="alert">{error}</p> : null}
        {warning ? <p className="tone--warn" role="alert">{warning}</p> : null}
        <div className="course-actions">
          <button type="submit" className="btn btn--primary" disabled={saving}>
            {saving ? 'Salvando…' : 'Salvar aula'}
          </button>
          {saved && !warning ? <span role="status" className="tone--pass">Salva</span> : null}
          {id ? (
            <ConfirmButton confirm="Apagar esta aula?" onConfirm={() => void remove()}>
              Apagar aula
            </ConfirmButton>
          ) : null}
        </div>
      </form>
    </main>
  )
}
