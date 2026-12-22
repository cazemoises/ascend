// Which levels of the challenge list are collapsed, remembered per browser.

const STORAGE_KEY = 'ascend.niveis-recolhidos'

export function readCollapsed(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]')
    return Array.isArray(saved) ? saved.filter((k): k is string => typeof k === 'string') : []
  } catch {
    return []
  }
}

export function saveCollapsed(keys: string[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(keys))
  } catch {
    // Private mode or full storage: the choice just lasts for this visit.
  }
}

export function toggle(collapsed: string[], key: string): string[] {
  return collapsed.includes(key) ? collapsed.filter((k) => k !== key) : [...collapsed, key]
}

// Collapses or expands the levels given, leaving other trilhas as they are.
export function setAll(collapsed: string[], levels: string[], collapse: boolean): string[] {
  const others = collapsed.filter((k) => !levels.includes(k))
  return collapse ? [...others, ...levels] : others
}
