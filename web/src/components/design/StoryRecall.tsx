import { parseStory } from '../../lib/design'

// The case's story, one click away while the student answers.
export function StoryRecall({ context }: { context: string }) {
  return (
    <details className="whys story-recall">
      <summary>Reler o caso</summary>
      {parseStory(context).map((segments, i) => (
        <p key={i}>{segments.map((s) => s.text).join('')}</p>
      ))}
    </details>
  )
}
