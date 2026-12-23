import { useEffect, useState } from 'react'
import { NavLink } from 'react-router-dom'

import { listTestPeople } from '../api'
import { useAuth } from '../auth/useAuth'
import { BASE, IS_HOM } from '../lib/base'
import { useNavItems } from './useAscendShellNav'

const COOKIE = 'ascend_as'
const OTHER = 'outra'

// Production never even asks the API who it could be.
const enabled = IS_HOM || import.meta.env.DEV
// Inside the portal, its sidebar already has the navigation.
const embedded = window.parent !== window

function become(email: string) {
  document.cookie = `${COOKIE}=${encodeURIComponent(email)}; path=${IS_HOM ? BASE : '/'}; max-age=2592000; samesite=strict`
  location.reload()
}

// Shows this isn't the real site and switches who is using it.
export function StagingBar() {
  const { user } = useAuth()
  const items = useNavItems()
  const [people, setPeople] = useState<{ email: string; role: string }[] | null>(null)
  const [typing, setTyping] = useState(false)

  useEffect(() => {
    if (!enabled) return
    let active = true
    listTestPeople()
      .then((list) => active && setPeople(list))
      .catch(() => {})
    return () => {
      active = false
    }
  }, [])

  if (!people) return null
  return (
    <div className="staging-bar">
      <strong>Homologação</strong>
      {typing ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            become(String(new FormData(e.currentTarget).get('email')).trim())
          }}
        >
          <input name="email" type="email" required autoFocus aria-label="E-mail" placeholder="seu-outro-email@gmail.com" />
          <button type="submit" className="btn">Entrar</button>
        </form>
      ) : (
        <label>
          Você é
          <select
            value={user?.email ?? ''}
            onChange={(e) => (e.target.value === OTHER ? setTyping(true) : become(e.target.value))}
          >
            {!user ? <option value="">Escolha uma pessoa</option> : null}
            {people.map((p) => (
              <option key={p.email} value={p.email}>
                {p.email.replace('@example.com', '')}
                {p.role === 'teacher' ? ' (professor)' : ''}
              </option>
            ))}
            <option value={OTHER}>Outro e-mail…</option>
          </select>
        </label>
      )}
      {embedded ? null : <nav aria-label="Seções">
        {items.map((item) => (
          <NavLink key={item.id} to={item.path} end={item.path === '/'}>
            {item.label}
          </NavLink>
        ))}
      </nav>}
    </div>
  )
}
