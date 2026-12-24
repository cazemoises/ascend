import type { ComponentType } from 'react'

import { useAuth } from '../auth/useAuth'
import { NavAccess, NavChallenges, NavCourses, NavDesign, NavHistory, NavHome, NavLessons, NavStudents } from '../components/navIcons'

export interface NavItem {
  label: string
  path: string
  Icon: ComponentType
  // Its name in the phone's bottom bar, for the ones that are there.
  tab?: string
}

export interface NavGroup {
  // Only the teacher's group has a name; the first needs none.
  title?: string
  items: NavItem[]
}

// The sections this person has. "Cursos" shows up once there is one to see, and
// "Aulas" (the mentoring recordings) only for the classes that have them. The
// teacher's group follows the effective role, so "ver como aluno" hides it.
// The bottom bar holds five at most.
export function useNavigation(): NavGroup[] {
  const { isAuthenticated, isTeacher, user } = useAuth()
  const study: NavItem[] = [
    { label: 'Painel', path: '/', Icon: NavHome, tab: 'Painel' },
    { label: 'Desafios', path: '/desafios', Icon: NavChallenges, tab: 'Desafios' },
  ]
  if (!isAuthenticated) return [{ items: study }]
  if (user?.has_courses) study.push({ label: 'Cursos', path: '/cursos', Icon: NavCourses, tab: 'Cursos' })
  if (user?.sees_recordings ?? true) study.push({ label: 'Aulas gravadas', path: '/aulas', Icon: NavLessons })
  study.push({ label: 'Design de domínio', path: '/design', Icon: NavDesign, tab: isTeacher ? undefined : 'Design' }, { label: 'Histórico', path: '/historico', Icon: NavHistory, tab: isTeacher ? undefined : 'Histórico' })
  if (!isTeacher) return [{ items: study }]
  return [
    { items: study },
    {
      title: 'Professor',
      items: [
        { label: 'Turma', path: '/progresso', Icon: NavStudents, tab: 'Turma' },
        { label: 'Acessos', path: '/turmas', Icon: NavAccess, tab: 'Acessos' },
      ],
    },
  ]
}
