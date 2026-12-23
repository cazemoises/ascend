import { useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

import { useAuth } from '../auth/useAuth'

// Ponte com a sidebar do Portal — ver PORTAL_SHELL_PROTOCOL.md no repo do
// portal pro contrato completo. Substitui a navegação própria do Sidebar
// (removido): o Ascend não desenha mais sua sidebar/mobile-topbar, só
// informa o Portal do que navegar e reage quando o Portal manda navegar.
const NAV_CHANNEL = 'portal-shell'

// Origin confiável do bridge: SEMPRE a própria origin do documento — nunca
// uma allowlist de subdomínios standalone. Esses domínios nunca aparecem
// em event.origin quando o app está embutido no Portal: o Caddy serve
// Portal + apps sob a MESMA origin via path (/ascend/), nunca via
// subdomínio, nesse caso. Ver a seção "Validação de origin" do protocolo.
const TRUSTED_ORIGIN = window.location.origin

const ICON_CHALLENGES =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>'
const ICON_HISTORY =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>'
const ICON_STUDENTS =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>'
const ICON_DESIGN =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><path d="M10 6.5h4a2 2 0 0 1 2 2V14"/></svg>'
const ICON_START =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="5" cy="6" r="2.5"/><path d="M5 8.5v9"/><circle cx="5" cy="20" r="2.5"/><path d="M12 6h9M12 20h6"/></svg>'
const ICON_COURSES =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2z"/><path d="M22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z"/></svg>'
const ICON_ACCESS =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="7.5" cy="15.5" r="4.5"/><path d="m10.7 12.3 9.3-9.3"/><path d="m16 7 3 3"/></svg>'
const ICON_LESSONS =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="15" height="14" rx="2"/><polygon points="22 7 17 12 22 17 22 7"/></svg>'

interface NavItemDef {
  id: string
  label: string
  path: string
  icon: string
}

// Histórico e Aulas exigem sessão; Progresso exige papel de professor
// EFETIVO (respeita "Ver como aluno": usa isTeacher, não isRealTeacher).
// Cursos só aparece quando há algum publicado; Aulas (gravações da
// mentoria), só para quem as turmas deixam ver.
interface Sections {
  courses: boolean
  recordings: boolean
}

function buildNavItems(isAuthenticated: boolean, isTeacher: boolean, sections: Sections): NavItemDef[] {
  const items: NavItemDef[] = []
  items.push({ id: 'home', label: 'painel', path: '/', icon: ICON_START })
  items.push({ id: 'challenges', label: 'desafios', path: '/desafios', icon: ICON_CHALLENGES })
  if (isAuthenticated) items.push({ id: 'design', label: 'design de domínio', path: '/design', icon: ICON_DESIGN })
  if (isAuthenticated && sections.courses) items.push({ id: 'courses', label: 'cursos', path: '/cursos', icon: ICON_COURSES })
  if (isAuthenticated && sections.recordings) items.push({ id: 'lessons', label: 'aulas', path: '/aulas', icon: ICON_LESSONS })
  if (isAuthenticated) items.push({ id: 'history', label: 'histórico', path: '/submissions', icon: ICON_HISTORY })
  if (isTeacher) items.push({ id: 'progress', label: 'turma', path: '/progresso', icon: ICON_STUDENTS })
  if (isTeacher) items.push({ id: 'access', label: 'acessos', path: '/turmas', icon: ICON_ACCESS })
  return items
}

function activeIdForPath(pathname: string, items: NavItemDef[]): string | null {
  // Um desafio aberto (/challenges/…) continua sendo "desafios".
  const path = pathname.startsWith('/challenges/') ? '/desafios' : pathname
  const match = items.find((item) => (item.path === '/' ? path === '/' : path === item.path || path.startsWith(`${item.path}/`)))
  return match?.id ?? null
}

function useSections() {
  const { isAuthenticated, isTeacher, user } = useAuth()
  return { isAuthenticated, isTeacher, courses: user?.has_courses ?? false, recordings: user?.sees_recordings ?? true }
}

// The same items, for staging, where there's no portal to draw the sidebar.
export function useNavItems(): NavItemDef[] {
  const { isAuthenticated, isTeacher, courses, recordings } = useSections()
  return buildNavItems(isAuthenticated, isTeacher, { courses, recordings })
}

export function useAscendShellNav(): void {
  const { isAuthenticated, isTeacher, courses, recordings } = useSections()
  const location = useLocation()
  const navigate = useNavigate()

  useEffect(() => {
    if (window.parent === window) return // não está embutido, ninguém pra avisar

    const items = buildNavItems(isAuthenticated, isTeacher, { courses, recordings })
    window.parent.postMessage(
      {
        channel: NAV_CHANNEL,
        type: 'nav:update',
        items: items.map(({ id, label, icon }) => ({ id, label, icon })),
        activeId: activeIdForPath(location.pathname, items),
      },
      TRUSTED_ORIGIN,
    )
  }, [location.pathname, isAuthenticated, isTeacher, courses, recordings])

  useEffect(() => {
    function handleMessage(event: MessageEvent): void {
      if (event.origin !== TRUSTED_ORIGIN) return
      if (event.source !== window.parent) return
      const data = event.data as { channel?: string; type?: string; id?: string } | null
      if (!data || data.channel !== NAV_CHANNEL || data.type !== 'nav:go') return
      const item = buildNavItems(isAuthenticated, isTeacher, { courses, recordings }).find((navItem) => navItem.id === data.id)
      if (item) navigate(item.path)
    }

    window.addEventListener('message', handleMessage)
    return () => window.removeEventListener('message', handleMessage)
  }, [navigate, isAuthenticated, isTeacher, courses, recordings])
}
