// Where the site lives: the configured path ("/ascend/"), or the root when it
// was opened by a domain of its own, where that path isn't in the address.
export function baseAt(configured: string, pathname: string): string {
  return `${pathname}/`.startsWith(configured) ? configured : '/'
}
