import { API_BASE_URL } from '../api'

// The sign-in page, knowing where to come back to.
export function entryPath(to: string): string {
  return `/entrar?ir=${encodeURIComponent(to)}`
}

// Only addresses inside the site; the API checks again.
export function wayBack(ir: string | null): string {
  return ir && /^\/(?![/\\])/.test(ir) ? ir : '/'
}

export const googleURL = (to: string) => `${API_BASE_URL}/api/v1/login/google?ir=${encodeURIComponent(to)}`
