const COMMON = ['()', '""', '=', '_', ',', '.', '+', '-', '*', '/', '%', '<', '>', "''"]

// Symbols a phone keyboard hides, the most used first in each language.
export function keysFor(language: string): string[] {
  switch (language) {
    case 'python':
      return ['()', ':', '[]', '=', '""', '_', ',', '.', '+', '-', '*', '/', '%', '<', '>', '{}', '#', "''"]
    case 'sql':
      return ['()', "''", ',', '.', '=', '*', ';', '_', '<', '>', '%', '-', '+']
    default:
      return ['{}', '()', ';', '[]', ...COMMON.slice(1), ':', '!', '&', '|']
  }
}

// A finger is what this device is used with; a laptop with a touch screen
// still has a pointer.
export const TOUCH = typeof matchMedia === 'function' && matchMedia('(hover: none) and (pointer: coarse)').matches
