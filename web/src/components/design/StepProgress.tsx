// How far along a step is: "3 de 13", plus a bar.
export function StepProgress({ done, total, noun }: { done: number; total: number; noun: string }) {
  return (
    <div className="step-progress">
      <span>
        {noun} {Math.min(done + 1, total)} de {total}
      </span>
      <progress max={total} value={done} aria-label={`${done} de ${total} respondidas`} />
    </div>
  )
}
