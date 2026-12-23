// Where the site lives: "/ascend/", or "/ascend-hom/" in homologação. The
// server writes it in index.html, because both run the same build.
export const BASE: string = document.querySelector<HTMLMetaElement>('meta[name="ascend-base"]')?.content ?? '/ascend/'

export const IS_HOM = BASE === '/ascend-hom/'
