import type { ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'

import { CAN_SWITCH } from '../lib/base'
import { entryPath } from '../lib/entry'
import { useTheme } from '../lib/theme'
import { IconMoon, IconSun } from './navIcons'
import { Brand } from './Sidebar'
import { TestPerson } from './TestPerson'

// Around the pages someone sees before signing in.
export function PublicLayout({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  const [theme, toggleTheme] = useTheme()
  const label = theme === 'light' ? 'Usar o tema escuro' : 'Usar o tema claro'

  return (
    <div className="public">
      <header className="public__bar">
        <Brand />
        <button type="button" className="icon-button" aria-label={label} title={label} onClick={toggleTheme}>
          {theme === 'light' ? <IconMoon /> : <IconSun />}
        </button>
        {pathname !== '/entrar' ? (
          <Link className="btn" to={entryPath(pathname)}>
            Entrar
          </Link>
        ) : null}
      </header>
      {children}
      {CAN_SWITCH ? (
        <footer className="public__foot">
          <TestPerson />
        </footer>
      ) : null}
    </div>
  )
}
