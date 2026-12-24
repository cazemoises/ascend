import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'

import { buyCourse, cancelPurchase, getPurchase, requestCourse, type CourseDetail, type Purchase } from '../api'
import { useAuth } from '../auth/useAuth'
import { brDay, coursePath, priceLabel } from '../lib/courses'
import { entryPath } from '../lib/entry'
import { ConfirmButton } from './ConfirmButton'
import { Markdown } from './Markdown'

interface OfferProps {
  course: CourseDetail
  onChange: () => void
}

// What someone without the course sees: buy it, or ask the teacher for it.
export function CourseOffer({ course, onChange }: OfferProps) {
  const { user } = useAuth()
  const price = course.price_cents
  return (
    <aside className="offer">
      {price !== null ? <p className="offer__price">{priceLabel(price, course.billing)}</p> : <h2>Como entrar</h2>}
      {course.offer ? <Markdown>{course.offer}</Markdown> : price === null ? <p>Peça acesso e o professor libera para você.</p> : null}
      {!user ? (
        <Link className="btn btn--primary" to={entryPath(coursePath(course.slug))}>
          {price !== null ? 'Entrar e comprar' : 'Entrar e pedir acesso'}
        </Link>
      ) : price !== null ? <Buy course={course} onPaid={onChange} /> : <Ask course={course} onRequested={onChange} />}
    </aside>
  )
}

const POLL_MS = 5000

// The invoice opens in another tab; meanwhile this one watches for the
// payment.
function Buy({ course, onPaid }: { course: CourseDetail; onPaid: () => void }) {
  const [purchase, setPurchase] = useState<Purchase | null | undefined>(undefined)
  const [name, setName] = useState('')
  const [cpf, setCpf] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const invoice = purchase && purchase.status !== 'canceled' ? purchase.invoice_url : ''
  const waiting = invoice !== ''

  useEffect(() => {
    let active = true
    getPurchase(course.slug)
      .then((p) => active && setPurchase(p))
      .catch(() => active && setPurchase(null))
    return () => {
      active = false
    }
  }, [course.slug])

  useEffect(() => {
    if (!waiting) return
    const timer = setInterval(() => {
      if (document.hidden) return
      getPurchase(course.slug)
        .then((p) => {
          const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })
          if (p?.paid && (p.paid_until === null || p.paid_until >= today)) onPaid()
        })
        .catch(() => {})
    }, POLL_MS)
    return () => clearInterval(timer)
  }, [waiting, course.slug, onPaid])

  async function buy(event: FormEvent) {
    event.preventDefault()
    setSending(true)
    setError(null)
    try {
      setPurchase(await buyCourse(course.slug, { name, cpf }))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não consegui abrir o pagamento.')
    } finally {
      setSending(false)
    }
  }

  if (purchase === undefined) return null
  if (purchase && waiting) {
    return (
      <>
        <p>{purchase.paid ? 'Seu acesso terminou. Pague a fatura em aberto para voltar.' : 'Sua fatura está pronta.'}</p>
        <a className="btn btn--primary" href={invoice} target="_blank" rel="noreferrer">
          Pagar com Pix, cartão ou boleto
        </a>
        <p className="field-hint" role="status">
          A página do Asaas abre em outra aba. Depois de pagar, volte: o curso abre aqui sozinho. Boleto pode levar até 3 dias úteis.
        </p>
        {purchase.billing === 'monthly' ? (
          <ConfirmButton confirm="Desistir da compra?" onConfirm={() => void cancelPurchase(course.slug).then(() => setPurchase(null))}>
            Desistir
          </ConfirmButton>
        ) : null}
      </>
    )
  }
  return (
    <form className="offer__form" onSubmit={(e) => void buy(e)}>
      <label>
        Nome completo
        <input required autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label>
        CPF
        <input required inputMode="numeric" value={cpf} placeholder="000.000.000-00" onChange={(e) => setCpf(e.target.value)} />
      </label>
      <p className="field-hint">Vão para o Asaas, que faz a cobrança. O Ascend não guarda.</p>
      <button type="submit" className="btn btn--primary" disabled={sending}>
        {sending ? 'Abrindo a fatura…' : course.billing === 'monthly' ? 'Assinar' : 'Comprar'}
      </button>
      {error ? <p className="status-error" role="alert">{error}</p> : null}
    </form>
  )
}

function Ask({ course, onRequested }: { course: CourseDetail; onRequested: () => void }) {
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function ask() {
    setSending(true)
    setError(null)
    try {
      await requestCourse(course.slug)
      onRequested()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não consegui enviar o pedido.')
    } finally {
      setSending(false)
    }
  }

  if (course.requested) {
    return (
      <p role="status">
        <strong className="tone--pass">Pedido enviado.</strong> O curso abre aqui assim que o professor confirmar.
      </p>
    )
  }
  return (
    <>
      <button type="button" className="btn btn--primary" disabled={sending} onClick={() => void ask()}>
        {sending ? 'Enviando…' : 'Pedir acesso'}
      </button>
      {error ? <p className="status-error" role="alert">{error}</p> : null}
    </>
  )
}

// For who already subscribes: the next charge and the way out.
export function SubscriptionNote({ slug }: { slug: string }) {
  const [purchase, setPurchase] = useState<Purchase | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    getPurchase(slug)
      .then((p) => active && setPurchase(p))
      .catch(() => {})
    return () => {
      active = false
    }
  }, [slug])

  if (!purchase || purchase.billing !== 'monthly' || purchase.status === 'pending') return null
  if (purchase.status === 'canceled') {
    return <p className="subscription">Assinatura cancelada. Você continua com o curso até o fim do período pago.</p>
  }

  async function cancel() {
    try {
      await cancelPurchase(slug)
      setPurchase((p) => p && { ...p, status: 'canceled', invoice_url: '' })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não consegui cancelar.')
    }
  }

  return (
    <div className="subscription">
      <span>Assinatura de {priceLabel(purchase.price_cents, 'monthly')}.</span>
      {purchase.invoice_url && purchase.invoice_due ? (
        <a href={purchase.invoice_url} target="_blank" rel="noreferrer">
          Fatura de {brDay(purchase.invoice_due)}
        </a>
      ) : null}
      <ConfirmButton confirm="Cancelar mesmo?" onConfirm={() => void cancel()}>
        Cancelar assinatura
      </ConfirmButton>
      {error ? <span className="status-error" role="alert">{error}</span> : null}
    </div>
  )
}
