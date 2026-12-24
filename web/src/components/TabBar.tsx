import { NavLink, useLocation } from 'react-router-dom'

import { useNavigation } from '../lib/navigation'
import { worksAlone } from '../lib/tabs'

// The sections within reach of the thumb. Out of the way where the whole
// screen is for the work: solving, modelling, editing.
export function TabBar() {
  const { pathname } = useLocation()
  const tabs = useNavigation().flatMap((g) => g.items).filter((i) => i.tab)
  if (worksAlone(pathname)) return null
  return (
    <nav className="tab-bar" aria-label="Principais">
      {tabs.map(({ path, tab, Icon }) => (
        <NavLink key={path} to={path} end={path === '/'}>
          <Icon />
          {tab}
        </NavLink>
      ))}
    </nav>
  )
}
