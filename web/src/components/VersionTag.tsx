import { useEffect, useState } from 'react'

import { getApiVersion } from '../api'
import { commitUrl, SITE_VERSION, versionLabel } from '../lib/version'

// Which commit is live, for the teacher to check a deploy at a glance. Asks
// again when the tab comes back, since that's when a deploy gets checked.
export function VersionTag() {
  const [api, setApi] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    function check() {
      if (document.hidden) return
      getApiVersion()
        .then(({ version }) => active && setApi(version))
        .catch(() => active && setApi(''))
    }
    check()
    document.addEventListener('visibilitychange', check)
    return () => {
      active = false
      document.removeEventListener('visibilitychange', check)
    }
  }, [])

  const label = versionLabel(SITE_VERSION, api)
  const outdated = Boolean(api) && api !== SITE_VERSION
  const url = commitUrl(SITE_VERSION)
  const title = outdated ? 'A tela e a API são de commits diferentes. Recarregue a página.' : 'Commit que está no ar'
  const className = `version-tag ${outdated ? 'is-outdated' : ''}`

  return url ? (
    <a className={className} href={url} target="_blank" rel="noreferrer" title={title}>
      {label}
    </a>
  ) : (
    <span className={className} title={title}>
      {label}
    </span>
  )
}
