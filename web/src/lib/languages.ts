import type { SubmissionLanguage } from '../api'

export const LANGUAGE_LABELS: Record<SubmissionLanguage, string> = {
  python: 'Python',
  javascript: 'JavaScript',
  go: 'Go',
  sql: 'SQL',
  java: 'Java',
  c: 'C',
  cpp: 'C++',
}

export function languageLabel(language: string): string {
  return LANGUAGE_LABELS[language as SubmissionLanguage] ?? language
}
