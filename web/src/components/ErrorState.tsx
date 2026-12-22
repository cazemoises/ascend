// A page that could not load: what happened, and a way to try again.
export function ErrorState({ title, message }: { title: string; message: string }) {
  return (
    <div className="error-state" role="alert">
      <h2>{title}</h2>
      <p>{message}</p>
      <button type="button" className="btn btn--primary" onClick={() => window.location.reload()}>
        Tentar de novo
      </button>
    </div>
  )
}
