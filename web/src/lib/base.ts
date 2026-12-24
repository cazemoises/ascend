import { baseAt } from './baseAt'

// What the server wrote in index.html: the same build runs at any address and in
// both environments (docker/web/30-base-path.sh).
const meta = (name: string) => document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`)?.content

export const BASE = baseAt(meta('ascend-base') ?? '/ascend/', location.pathname)

export const IS_HOM = meta('ascend-env') === 'hom'

// Production never even asks the API who it could be.
export const CAN_SWITCH = IS_HOM || import.meta.env.DEV

// A file of the site (web/public), wherever it lives.
export const asset = (path: string) => BASE + path
