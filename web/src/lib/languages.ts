import type { SubmissionLanguage } from '../api'

export const LANGUAGE_LABELS: Record<SubmissionLanguage, string> = {
  python: 'Python',
  javascript: 'JavaScript',
  go: 'Go',
  sql: 'SQL',
  csharp: 'C#',
  cpp: 'C++',
}

// No longer accepted, but old submissions still show up in the history.
const RETIRED_LABELS: Record<string, string> = { java: 'Java', c: 'C' }

export function languageLabel(language: string): string {
  return LANGUAGE_LABELS[language as SubmissionLanguage] ?? RETIRED_LABELS[language] ?? language
}
