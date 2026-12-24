// What the server wrote in index.html: the same build runs at any address and in
// both environments (docker/web/30-base-path.sh).
const meta = (name: string) => document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`)?.content

// Where the site lives: "/ascend/", "/ascend-hom/", or "/" on its own domain.
export const BASE: string = meta('ascend-base') ?? '/ascend/'

export const IS_HOM = meta('ascend-env') === 'hom'
