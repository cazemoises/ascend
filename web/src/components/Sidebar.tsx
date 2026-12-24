import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'

import { getLoginOptions, signOut } from '../api'
import { useAuth } from '../auth/useAuth'
import { CAN_SWITCH, IS_HOM } from '../lib/base'
import { useNavigation } from '../lib/navigation'
import { useTheme } from '../lib/theme'
import { IconClose, IconEye, IconLeave, IconMenu, IconMoon, IconSidebar, IconSun } from './navIcons'
import { SoundToggle } from './SoundToggle'
import { TestPerson } from './TestPerson'
import { VersionTag } from './VersionTag'

const KEY = 'ascend.menu'

function savedCollapsed(): boolean {
  try {
    return localStorage.getItem(KEY) === 'recolhido'
  } catch {
    return false
  }
}

// Beside the page on a computer; behind a button on a phone.
export function Sidebar() {
  const [collapsed, setCollapsed] = useState(savedCollapsed)
  const drawer = useRef<HTMLDialogElement>(null)
  const { pathname } = useLocation()

  useEffect(() => {
    drawer.current?.close()
  }, [pathname])

  function toggle() {
    setCollapsed(!collapsed)
    try {
      localStorage.setItem(KEY, collapsed ? 'aberto' : 'recolhido')
    } catch {
      // It just won't be remembered.
    }
  }

  return (
    <>
      <aside className={`sidebar ${collapsed ? 'is-collapsed' : ''}`}>
        <Menu>
          <button type="button" className="icon-button" aria-expanded={!collapsed} aria-label={collapsed ? 'Abrir o menu' : 'Recolher o menu'} title={collapsed ? 'Abrir o menu' : 'Recolher o menu'} onClick={toggle}>
            <IconSidebar />
          </button>
        </Menu>
      </aside>

      <header className="topbar">
        <button type="button" className="icon-button" aria-label="Menu" onClick={() => drawer.current?.showModal()}>
          <IconMenu />
        </button>
        <Brand />
      </header>
      {/* A click on the backdrop lands on the dialog itself. */}
      <dialog ref={drawer} className="drawer" aria-label="Menu" onClick={(e) => e.target === e.currentTarget && drawer.current?.close()}>
        <div className="sidebar">
          <Menu>
            <button type="button" className="icon-button" aria-label="Fechar o menu" onClick={() => drawer.current?.close()}>
              <IconClose />
            </button>
          </Menu>
        </div>
      </dialog>
    </>
  )
}

export function Brand() {
  return (
    <Link to="/" className="brand" title="Painel">
      <span className="brand__mark" aria-hidden="true">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 20V14h6V9h5V4h5" />
        </svg>
      </span>
      <span className="brand__name">Ascend</span>
      {IS_HOM ? <span className="brand__env">hom</span> : null}
    </Link>
  )
}

function Menu({ children }: { children: ReactNode }) {
  const groups = useNavigation()
  const { user, isRealTeacher, viewingAsStudent, setViewingAsStudent } = useAuth()
  const [theme, toggleTheme] = useTheme()
  const [canLeave, setCanLeave] = useState(false)
  const view = viewingAsStudent ? 'Voltar a ser professor' : 'Ver como aluno'

  // Whoever came through Pangolin leaves through it.
  useEffect(() => {
    let active = true
    getLoginOptions()
      .then((o) => active && setCanLeave(o.google))
      .catch(() => {})
    return () => {
      active = false
    }
  }, [])

  return (
    <>
      <div className="sidebar__head">
        <Brand />
        {children}
      </div>
      <nav className="sidebar__nav" aria-label="Seções">
        {groups.map((group) => (
          <div key={group.title ?? 'estudo'}>
            {group.title ? <p className="sidebar__title">{group.title}</p> : null}
            <ul>
              {group.items.map(({ label, path, Icon }) => (
                <li key={path}>
                  <NavLink to={path} end={path === '/'} title={label}>
                    <Icon />
                    <span>{label}</span>
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
      <div className="sidebar__foot">
        {isRealTeacher ? (
          <button type="button" className="sidebar__view" aria-pressed={viewingAsStudent} title={view} onClick={() => setViewingAsStudent(!viewingAsStudent)}>
            <IconEye />
            <span>{view}</span>
          </button>
        ) : null}
        <div className="sidebar__tools">
          <button type="button" className="icon-button" aria-label={theme === 'light' ? 'Usar o tema escuro' : 'Usar o tema claro'} title={theme === 'light' ? 'Tema escuro' : 'Tema claro'} onClick={toggleTheme}>
            {theme === 'light' ? <IconMoon /> : <IconSun />}
          </button>
          <SoundToggle />
          {isRealTeacher ? <VersionTag /> : null}
        </div>
        {canLeave ? (
          <button type="button" className="sidebar__view" title="Sair" onClick={() => void signOut().then(() => location.reload())}>
            <IconLeave />
            <span>Sair</span>
          </button>
        ) : null}
        {CAN_SWITCH ? (
          <TestPerson />
        ) : user ? (
          <p className="sidebar__user" title={user.email}>
            {user.email}
          </p>
        ) : null}
      </div>
    </>
  )
}
