import { useEffect, useState } from 'react'

import { listTestPeople } from '../api'
import { useAuth } from '../auth/useAuth'
import { BASE, IS_HOM } from '../lib/base'

const COOKIE = 'ascend_as'
const OTHER = 'outra'
// Someone who hasn't signed in; the API knows this word.
const NOBODY = 'ninguem'

type Person = { email: string; role: string }

// The menu exists twice, beside the page and in the phone's drawer.
let asked: Promise<Person[]> | null = null

function become(email: string) {
  document.cookie = `${COOKIE}=${encodeURIComponent(email)}; path=${IS_HOM ? BASE : '/'}; max-age=2592000; samesite=strict`
  location.reload()
}

// Staging only: takes the place of the e-mail in the menu and switches who is
// using the site.
export function TestPerson() {
  const { user } = useAuth()
  const [people, setPeople] = useState<Person[]>([])
  const [typing, setTyping] = useState(false)

  useEffect(() => {
    let active = true
    asked ??= listTestPeople().catch(() => [])
    void asked.then((list) => active && setPeople(list))
    return () => {
      active = false
    }
  }, [])

  if (typing) {
    return (
      <form
        className="sidebar__person"
        onSubmit={(e) => {
          e.preventDefault()
          become(String(new FormData(e.currentTarget).get('email')).trim())
        }}
      >
        <input name="email" type="email" required autoFocus aria-label="E-mail" placeholder="outro@gmail.com" />
        <button type="submit" className="btn">Entrar</button>
      </form>
    )
  }
  return (
    <label className="sidebar__person">
      Testando como
      <select value={user?.email ?? NOBODY} onChange={(e) => (e.target.value === OTHER ? setTyping(true) : become(e.target.value))}>
        <option value={NOBODY}>Ninguém, sem entrar</option>
        {user && !people.some((p) => p.email === user.email) ? <option value={user.email}>{user.email}</option> : null}
        {people.map((p) => (
          <option key={p.email} value={p.email}>
            {p.email.replace('@example.com', '')}
          </option>
        ))}
        <option value={OTHER}>Outro e-mail…</option>
      </select>
    </label>
  )
}
