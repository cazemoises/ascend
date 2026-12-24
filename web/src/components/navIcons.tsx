import type { ReactNode } from 'react'

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  )
}

export const NavHome = () => (
  <Icon>
    <circle cx="5" cy="6" r="2.5"/>
    <path d="M5 8.5v9"/>
    <circle cx="5" cy="20" r="2.5"/>
    <path d="M12 6h9M12 20h6"/>
  </Icon>
)

export const NavChallenges = () => (
  <Icon>
    <polyline points="16 18 22 12 16 6"/>
    <polyline points="8 6 2 12 8 18"/>
  </Icon>
)

export const NavDesign = () => (
  <Icon>
    <rect x="3" y="3" width="7" height="7" rx="1"/>
    <rect x="14" y="14" width="7" height="7" rx="1"/>
    <path d="M10 6.5h4a2 2 0 0 1 2 2V14"/>
  </Icon>
)

export const NavCourses = () => (
  <Icon>
    <path d="M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2z"/>
    <path d="M22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z"/>
  </Icon>
)

export const NavLessons = () => (
  <Icon>
    <rect x="2" y="5" width="15" height="14" rx="2"/>
    <polygon points="22 7 17 12 22 17 22 7"/>
  </Icon>
)

export const NavHistory = () => (
  <Icon>
    <circle cx="12" cy="12" r="10"/>
    <polyline points="12 6 12 12 16 14"/>
  </Icon>
)

export const NavStudents = () => (
  <Icon>
    <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/>
    <circle cx="9" cy="7" r="4"/>
    <path d="M23 21v-2a4 4 0 0 0-3-3.87"/>
    <path d="M16 3.13a4 4 0 0 1 0 7.75"/>
  </Icon>
)

export const NavAccess = () => (
  <Icon>
    <circle cx="7.5" cy="15.5" r="4.5"/>
    <path d="m10.7 12.3 9.3-9.3"/>
    <path d="m16 7 3 3"/>
  </Icon>
)

export const IconSidebar = () => (
  <Icon>
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <path d="M9 4v16" />
  </Icon>
)

export const IconMenu = () => (
  <Icon>
    <path d="M4 7h16M4 12h16M4 17h16" />
  </Icon>
)

export const IconClose = () => (
  <Icon>
    <path d="m6 6 12 12M18 6 6 18" />
  </Icon>
)

export const IconSun = () => (
  <Icon>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M6.3 17.7l-1.4 1.4M19.1 4.9l-1.4 1.4" />
  </Icon>
)

export const IconMoon = () => (
  <Icon>
    <path d="M20.4 15.4A9 9 0 0 1 8.6 3.6 9 9 0 1 0 20.4 15.4Z" />
  </Icon>
)

export const IconEye = () => (
  <Icon>
    <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
    <circle cx="12" cy="12" r="3" />
  </Icon>
)

export const IconLeave = () => (
  <Icon>
    <path d="M10 4H5v16h5M15 8l4 4-4 4M19 12H10" />
  </Icon>
)
