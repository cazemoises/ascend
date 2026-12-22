// Turns the commits of the site and of the API into what the corner shows.

export const SITE_VERSION: string = import.meta.env?.VITE_APP_VERSION || 'dev'

const short = (version: string) => version.slice(0, 7)

// api is null while it hasn't answered, and '' when it couldn't say.
export function versionLabel(site: string, api: string | null): string {
  if (api === null || api === site) return short(site)
  return `tela ${short(site)}, API ${api ? short(api) : 'sem resposta'}`
}

export function commitUrl(version: string): string | null {
  return /^[0-9a-f]{40}$/.test(version) ? `https://github.com/cazemoises/ascend/commit/${version}` : null
}
