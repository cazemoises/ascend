import { useEffect, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'

import {
  createChallenge,
  getChallenge,
  importChallenges,
  listChallengeCollections,
  listTestCases,
  replaceTestCases,
  updateChallenge,
  type ChallengeCollection,
  type ChallengeDifficulty,
  type ImportChallengesInput,
  type SubmissionLanguage,
} from '../api'
import { BackLink } from '../components/BackLink'
import { ErrorState } from '../components/ErrorState'
import { TelemetryChip } from '../components/TelemetryChip'
import { LANGUAGE_LABELS } from '../lib/languages'
import { usePageTitle } from '../lib/usePageTitle'

type TestCaseDraft = {
  input: string
  expected_output: string
  is_sample: boolean
  order_matters: boolean
}

// '' lets the student pick; anything else pins the challenge to one language.
type LanguageDraft = '' | SubmissionLanguage

const LANGUAGES: SubmissionLanguage[] = ['python', 'javascript', 'go', 'csharp', 'cpp', 'sql']

const EMPTY_DRAFT = {
  slug: '',
  title: '',
  description: '',
  difficulty: 'easy' as ChallengeDifficulty,
  time_limit_ms: '2000',
  memory_limit_mb: '256',
  starter_code: '',
  language: '' as LanguageDraft,
  sql_schema: '',
  collection_id: '',
}

const EMPTY_TEST_CASE: TestCaseDraft = {
  input: '',
  expected_output: '',
  is_sample: false,
  order_matters: false,
}

type JsonImportPreview = {
  collectionTitle: string
  challenges: { title: string; difficulty: string; language: string; testCaseCount: number }[]
}

// Reads only what the preview needs to display — the backend is the sole
// source of truth for shape/business validation.
function toImportPreview(raw: unknown): JsonImportPreview {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const challengesRaw = Array.isArray(obj.challenges) ? obj.challenges : []
  return {
    collectionTitle: typeof obj.collection_title === 'string' ? obj.collection_title : '',
    challenges: challengesRaw.map((raw) => {
      const ch = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
      const testCases = Array.isArray(ch.test_cases) ? ch.test_cases : []
      return {
        title: typeof ch.title === 'string' ? ch.title : '',
        difficulty: typeof ch.difficulty === 'string' ? ch.difficulty : '',
        language: typeof ch.language === 'string' ? ch.language : 'multi-linguagem',
        testCaseCount: testCases.length,
      }
    }),
  }
}

const STARTER_PLACEHOLDER = `def somar_numeros(a, b):
    # TODO: implemente aqui
    return 0

# [[ASCEND::RUNNER]]
import sys

def main():
    a, b = map(int, sys.stdin.read().split())
    print(somar_numeros(a, b))

if __name__ == '__main__':
    main()
`

export function ChallengeEditPage() {
  const { id } = useParams()
  return <Editor key={id ?? 'novo'} id={id} />
}

function Editor({ id }: { id?: string }) {
  usePageTitle(id ? 'Editar desafio' : 'Criar desafio')
  const navigate = useNavigate()
  const [loading, setLoading] = useState(Boolean(id))
  const [loadError, setLoadError] = useState<string | null>(null)
  const [collections, setCollections] = useState<ChallengeCollection[]>([])
  const [draft, setDraft] = useState(EMPTY_DRAFT)
  const [testCases, setTestCases] = useState<TestCaseDraft[]>([{ ...EMPTY_TEST_CASE }])
  const [ownStarters, setOwnStarters] = useState<SubmissionLanguage[]>([])
  const { state } = useLocation() as { state: { error?: string } | null }
  const [saveError, setSaveError] = useState<string | null>(state?.error ?? null)
  const [saving, setSaving] = useState(false)

  // Importing only creates; an existing challenge is edited by hand.
  const [mode, setMode] = useState<'manual' | 'json'>('manual')
  const [jsonText, setJsonText] = useState('')
  const [jsonError, setJsonError] = useState<string | null>(null)
  const [jsonPreview, setJsonPreview] = useState<JsonImportPreview | null>(null)

  useEffect(() => {
    let active = true
    listChallengeCollections()
      .then((data) => active && setCollections(data))
      .catch(() => {})
    if (!id) return
    Promise.all([getChallenge(id), listTestCases(id)])
      .then(([challenge, cases]) => {
        if (!active) return
        setDraft({
          slug: challenge.slug,
          title: challenge.title,
          description: challenge.description,
          difficulty: challenge.difficulty,
          time_limit_ms: String(challenge.time_limit_ms),
          memory_limit_mb: String(challenge.memory_limit_mb),
          starter_code: challenge.starter_code ?? '',
          language: challenge.language ?? '',
          sql_schema: challenge.sql_schema ?? '',
          collection_id: challenge.collection_id ?? '',
        })
        setOwnStarters(LANGUAGES.filter((l) => challenge.starter_code_by_language?.[l]))
        if (cases.length > 0) {
          setTestCases(cases.map(({ input, expected_output, is_sample, order_matters }) => ({ input, expected_output, is_sample, order_matters })))
        }
        setLoading(false)
      })
      .catch((err) => active && setLoadError(err instanceof Error ? err.message : 'Falha ao carregar o desafio'))
    return () => {
      active = false
    }
  }, [id])

  function updateTestCase(index: number, patch: Partial<TestCaseDraft>) {
    setTestCases((prev) => prev.map((tc, i) => (i === index ? { ...tc, ...patch } : tc)))
  }

  function addTestCase() {
    setTestCases((prev) => [...prev, { ...EMPTY_TEST_CASE }])
  }

  function removeTestCase(index: number) {
    setTestCases((prev) => prev.filter((_, i) => i !== index))
  }

  function handlePreviewJson() {
    setJsonError(null)
    try {
      const parsed: unknown = JSON.parse(jsonText)
      setJsonPreview(toImportPreview(parsed))
    } catch (err) {
      setJsonPreview(null)
      setJsonError(err instanceof Error ? err.message : 'JSON inválido')
    }
  }

  async function importJson() {
    let parsed: unknown
    try {
      parsed = JSON.parse(jsonText)
    } catch (err) {
      setJsonError(err instanceof Error ? err.message : 'JSON inválido')
      return
    }
    setJsonError(null)
    setSaving(true)
    try {
      await importChallenges(parsed as ImportChallengesInput)
      navigate('/desafios')
    } catch (err) {
      // Shown as it comes: it says which challenge, test and field failed.
      setSaveError(err instanceof Error ? err.message : 'Falha ao importar desafios')
      setSaving(false)
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaveError(null)
    if (mode === 'json') return importJson()

    // Blank rows are ignored; one with input and no output is a mistake.
    const suite = testCases.filter((tc) => tc.input.trim() !== '' || tc.expected_output.trim() !== '')
    const invalid = suite.findIndex((tc) => tc.expected_output.trim() === '')
    if (invalid !== -1) {
      setSaveError(`Caso de teste ${invalid + 1}: escreva a saída esperada.`)
      return
    }
    if (draft.language === 'sql' && draft.sql_schema.trim() === '') {
      setSaveError('Um desafio de SQL precisa do schema.')
      return
    }

    setSaving(true)
    const timeLimit = Number.parseInt(draft.time_limit_ms, 10)
    const memoryLimit = Number.parseInt(draft.memory_limit_mb, 10)
    const payload = {
      slug: draft.slug,
      title: draft.title,
      description: draft.description,
      difficulty: draft.difficulty,
      time_limit_ms: Number.isNaN(timeLimit) ? undefined : timeLimit,
      memory_limit_mb: Number.isNaN(memoryLimit) ? undefined : memoryLimit,
      starter_code: draft.starter_code.trim() === '' ? null : draft.starter_code,
      language: draft.language === '' ? null : draft.language,
      sql_schema: draft.language === 'sql' ? draft.sql_schema : null,
      collection_id: draft.collection_id === '' ? null : draft.collection_id,
    }
    let savedId = id
    try {
      if (id) await updateChallenge(id, payload)
      else savedId = (await createChallenge(payload)).id
      await replaceTestCases(savedId!, suite)
      navigate('/desafios')
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'tente de novo'
      if (!id && savedId) {
        // The challenge exists: saving again here would create another.
        navigate(`/desafios/${savedId}/editar`, { replace: true, state: { error: `O desafio foi criado, mas os testes não: ${reason}. Adicione os testes e salve.` } })
        return
      }
      setSaveError(reason)
      setSaving(false)
    }
  }

  if (loading || loadError) {
    return (
      <main className="page-shell studio">
        <BackLink to="/desafios">Desafios</BackLink>
        {loadError ? <ErrorState title="Não consegui abrir o desafio" message={loadError} /> : <p className="status-message" role="status">Carregando o desafio…</p>}
      </main>
    )
  }

  return (
    <main className="page-shell studio">
      <form onSubmit={(e) => void save(e)}>
        <header className="studio__header">
          <nav className="studio__breadcrumbs" aria-label="Breadcrumb">
            <Link to="/desafios">Desafios</Link>
            <span className="studio__breadcrumb-sep">/</span>
            <strong>{id ? 'Editar desafio' : 'Novo desafio'}</strong>
          </nav>
          <div className="studio__actions">
            <button
              type="button"
              className="btn-secondary btn-ghost"
              onClick={() => navigate('/desafios')}
              disabled={saving}
            >
              Cancelar
            </button>
            <button type="submit" className="challenge-submit" disabled={saving}>
              {saving
                ? 'Salvando…'
                : id
                  ? 'Salvar alterações'
                  : 'Publicar desafio'}
            </button>
          </div>
        </header>

        {saveError ? <p className="status-message status-error">{saveError}</p> : null}

        {!id ? (
          <div className="studio__mode-tabs" role="tablist" aria-label="Modo de criação">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'manual'}
              className={
                mode === 'manual' ? 'studio__mode-tab studio__mode-tab--active' : 'studio__mode-tab'
              }
              onClick={() => setMode('manual')}
              disabled={saving}
            >
              Preencher manualmente
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'json'}
              className={
                mode === 'json' ? 'studio__mode-tab studio__mode-tab--active' : 'studio__mode-tab'
              }
              onClick={() => setMode('json')}
              disabled={saving}
            >
              Importar JSON
            </button>
          </div>
        ) : null}

        {mode === 'json' ? (
          <section className="studio__panel">
            <h2 className="studio__panel-title">Importar JSON</h2>
            <p className="studio__panel-hint">
              Cole o JSON de um ou mais desafios (com suíte de testes completa) para criar tudo
              de uma vez. Um desafio inválido no array cancela a importação inteira — nada é
              salvo até que todos passem.
            </p>
            <label className="studio__field--full">
              JSON
              <textarea
                className="input-code input-code--tall"
                value={jsonText}
                onChange={(e) => {
                  setJsonText(e.target.value)
                  setJsonPreview(null)
                  setJsonError(null)
                }}
                placeholder='{"challenges": [{"slug": "...", "title": "...", "difficulty": "easy", "test_cases": [...]}]}'
                disabled={saving}
              />
            </label>
            {jsonError ? <p className="status-message status-error">{jsonError}</p> : null}
            <button
              type="button"
              className="btn-secondary"
              onClick={handlePreviewJson}
              disabled={saving || jsonText.trim() === ''}
            >
              Pré-visualizar
            </button>
            {jsonPreview ? (
              <div className="studio__json-preview">
                <p className="studio__panel-hint">
                  <strong>{jsonPreview.challenges.length}</strong> desafio(s)
                  {jsonPreview.collectionTitle ? (
                    <>
                      {' '}
                      — coleção: <strong>{jsonPreview.collectionTitle}</strong>
                    </>
                  ) : null}
                </p>
                <ul>
                  {jsonPreview.challenges.map((ch, i) => (
                    <li key={i}>
                      {ch.title || '(sem título)'} — {ch.difficulty || '(sem dificuldade)'} —{' '}
                      {ch.language} — {ch.testCaseCount} caso(s) de teste
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </section>
        ) : (
        <>
        <section className="studio__panel">
          <h2 className="studio__panel-title">Nome e limites</h2>
          <p className="studio__panel-hint">
            Como o desafio aparece na trilha e quanto tempo e memória a solução pode usar.
          </p>
          <div className="studio__grid">
            <label className="studio__field--3">
              Título
              <input
                value={draft.title}
                onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                placeholder="Soma de dois números"
                required
                disabled={saving}
              />
            </label>
            <label className="studio__field--3">
              Slug
              <input
                value={draft.slug}
                onChange={(e) => setDraft({ ...draft, slug: e.target.value })}
                placeholder="soma-de-dois"
                required
                disabled={saving}
              />
            </label>
            <label className="studio__field--2">
              Dificuldade
              <select
                value={draft.difficulty}
                onChange={(e) =>
                  setDraft({ ...draft, difficulty: e.target.value as ChallengeDifficulty })
                }
                disabled={saving}
              >
                <option value="easy">Fácil</option>
                <option value="medium">Médio</option>
                <option value="hard">Difícil</option>
              </select>
            </label>
            <label className="studio__field--2">
              Linguagem
              <select
                value={draft.language}
                onChange={(e) => setDraft({ ...draft, language: e.target.value as LanguageDraft })}
                disabled={saving}
              >
                <option value="">Qualquer linguagem</option>
                {LANGUAGES.map((l) => (
                  <option key={l} value={l}>
                    Só {LANGUAGE_LABELS[l]}
                  </option>
                ))}
              </select>
            </label>
            <label className="studio__field--2">
              Nível
              <select
                value={draft.collection_id}
                onChange={(e) => setDraft({ ...draft, collection_id: e.target.value })}
                disabled={saving}
              >
                <option value="">Sem nível</option>
                {collections.map((cc) => (
                  <option key={cc.id} value={cc.id}>
                    {cc.title}
                  </option>
                ))}
              </select>
            </label>
            <label className="studio__field--2">
              Limite de Tempo (ms)
              <input
                type="number"
                min={100}
                step={100}
                value={draft.time_limit_ms}
                onChange={(e) => setDraft({ ...draft, time_limit_ms: e.target.value })}
                disabled={saving}
              />
            </label>
            <label className="studio__field--2">
              Limite de Memória (MB)
              <input
                type="number"
                min={16}
                step={16}
                value={draft.memory_limit_mb}
                onChange={(e) => setDraft({ ...draft, memory_limit_mb: e.target.value })}
                disabled={saving}
              />
            </label>
            <div className="studio__field--full studio__telemetry-preview">
              <span className="studio__panel-hint">Assim vai aparecer para o aluno:</span>
              <TelemetryChip
                timeLimitMs={Number.parseInt(draft.time_limit_ms, 10) || 2000}
                memoryLimitMb={Number.parseInt(draft.memory_limit_mb, 10) || 256}
              />
            </div>
            <label className="studio__field--full">
              Descrição
              <textarea
                className="input-code"
                value={draft.description}
                onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                placeholder="Leia dois inteiros da entrada padrão e imprima a soma."
                disabled={saving}
              />
            </label>
          </div>
        </section>

        <section className="studio__panel">
          <h2 className="studio__panel-title">Casos de teste</h2>
          <p className="studio__panel-hint">
            Casos públicos aparecem como exemplos no enunciado. Os ocultos só o juiz vê.
          </p>

          <div className="tc-list">
            {testCases.map((tc, index) => (
              <div className="tc-card" key={index}>
                <div className="tc-card__head">
                  <span className="tc-card__label">Caso de Teste {index + 1}</span>
                  <label className="tc-visibility">
                    <input
                      type="checkbox"
                      checked={tc.is_sample}
                      onChange={(e) => updateTestCase(index, { is_sample: e.target.checked })}
                      disabled={saving}
                    />
                    <span className="tc-visibility__track" aria-hidden="true" />
                    <span className="tc-visibility__text">Público</span>
                  </label>
                  {draft.language === 'sql' ? (
                    <label className="tc-visibility">
                      <input
                        type="checkbox"
                        checked={tc.order_matters}
                        onChange={(e) =>
                          updateTestCase(index, { order_matters: e.target.checked })
                        }
                        disabled={saving}
                      />
                      <span className="tc-visibility__track" aria-hidden="true" />
                      <span className="tc-visibility__text">Ordem importa</span>
                    </label>
                  ) : null}
                  <button
                    type="button"
                    className="btn-remove"
                    onClick={() => removeTestCase(index)}
                    disabled={saving || testCases.length === 1}
                  >
                    Remover
                  </button>
                </div>
                <div className="tc-card__io">
                  <label>
                    {draft.language === 'sql' ? 'Dados de Seed (INSERTs)' : 'Entrada Padrão (stdin)'}
                    <textarea
                      className="input-code"
                      value={tc.input}
                      onChange={(e) => updateTestCase(index, { input: e.target.value })}
                      placeholder={
                        draft.language === 'sql'
                          ? "INSERT INTO students VALUES (1,'Ana',9.5);"
                          : '2 3'
                      }
                      disabled={saving}
                    />
                  </label>
                  <label>
                    {draft.language === 'sql'
                      ? 'Resultado Esperado (colunas separadas por |, uma linha por registro)'
                      : 'Saída Esperada (stdout)'}
                    <textarea
                      className="input-code"
                      value={tc.expected_output}
                      onChange={(e) =>
                        updateTestCase(index, { expected_output: e.target.value })
                      }
                      placeholder={draft.language === 'sql' ? 'Ana|9.5' : '5'}
                      disabled={saving}
                    />
                  </label>
                </div>
              </div>
            ))}
          </div>

          <button type="button" className="btn-add" onClick={addTestCase} disabled={saving}>
            Adicionar caso de teste
          </button>
        </section>

        {draft.language === 'sql' ? (
          <section className="studio__panel">
            <h2 className="studio__panel-title">Schema SQL</h2>
            <p className="studio__panel-hint">
              DDL e dados base compartilhados por todos os casos de teste (ex:{' '}
              <code>CREATE TABLE</code> + linhas comuns a todo caso). Os dados que variam entre
              casos vão no campo "Dados de Seed" de cada caso de teste, não aqui.
            </p>
            <textarea
              className="input-code input-code--tall"
              aria-label="Schema SQL"
              value={draft.sql_schema}
              onChange={(e) => setDraft({ ...draft, sql_schema: e.target.value })}
              placeholder={'CREATE TABLE students(id INTEGER, name TEXT, grade REAL);'}
              spellCheck={false}
              disabled={saving}
            />
          </section>
        ) : (
          <section className="studio__panel">
            <h2 className="studio__panel-title">Código inicial</h2>
            <p className="studio__panel-hint">
              O que fica <strong>acima</strong> da linha <code>[[ASCEND::RUNNER]]</code> é o stub
              visível que inicializa o editor do estudante; o que fica <strong>abaixo</strong> é
              o harness oculto de stdin/stdout que o judge concatena à solução na execução. Sem o
              marcador, o snippet inteiro é exibido e a solução roda como enviada. Deixe em
              branco para usar os templates padrão por linguagem.
            </p>
            {ownStarters.length > 0 ? (
              <p className="studio__panel-hint">
                Este desafio já tem código próprio para {ownStarters.map((l) => LANGUAGE_LABELS[l]).join(', ')}. Ele continua como está
                quando você salva; este campo vale para as outras linguagens.
              </p>
            ) : null}
            <textarea
              className="input-code input-code--tall"
              aria-label="Código inicial"
              value={draft.starter_code}
              onChange={(e) => setDraft({ ...draft, starter_code: e.target.value })}
              placeholder={STARTER_PLACEHOLDER}
              spellCheck={false}
              disabled={saving}
            />
          </section>
        )}
        </>
        )}
      </form>
    </main>
  )
}
