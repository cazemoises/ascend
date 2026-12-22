import { useEffect } from 'react'

// Each page names its own browser tab. Pass null while the name is still
// loading: the tab keeps the app name until there is something to show.
export function usePageTitle(title: string | null | undefined) {
  useEffect(() => {
    document.title = title ? `${title} | Ascend` : 'Ascend'
  }, [title])
}
