// Pages where the section tabs would only be in the way.
export function worksAlone(pathname: string): boolean {
  return /^\/(desafios|design)\/.+/.test(pathname) || /\/(editar|novo|nova)$/.test(pathname)
}
