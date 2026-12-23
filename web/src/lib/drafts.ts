import type { SubmissionLanguage } from '../api'

export interface Draft {
  language: SubmissionLanguage
  code: Partial<Record<SubmissionLanguage, string>>
  at: number
}

// What a student typed and didn't send, kept in this browser. Named after the
// person too: a shared computer must not show one student's code to another.
const keyOf = (userId: string | undefined, challengeId: string) => `ascend:rascunho:${userId ?? ''}:${challengeId}`

export function readDraft(userId: string | undefined, challengeId: string): Draft | null {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(keyOf(userId, challengeId)) ?? 'null')
    if (typeof saved !== 'object' || saved === null) return null
    const draft = saved as Partial<Draft>
    return draft.language && draft.code && typeof draft.at === 'number' ? (draft as Draft) : null
  } catch {
    return null
  }
}

export function writeDraft(userId: string | undefined, challengeId: string, draft: Omit<Draft, 'at'>) {
  try {
    localStorage.setItem(keyOf(userId, challengeId), JSON.stringify({ ...draft, at: Date.now() }))
  } catch {
    // Private mode or a full disk: the editor still works, it just forgets.
  }
}

export function clearDraft(userId: string | undefined, challengeId: string) {
  try {
    localStorage.removeItem(keyOf(userId, challengeId))
  } catch {
    // Same as above.
  }
}

// Sent from another computer after typing here: what was sent wins.
export function isNewer(draft: Draft, lastSubmission: string | undefined): boolean {
  return lastSubmission === undefined || draft.at > Date.parse(lastSubmission)
}
