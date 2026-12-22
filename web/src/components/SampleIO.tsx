// One example of a challenge: what goes in, what comes out.
export function SampleIO({ input, output, sql = false }: { input: string; output: string; sql?: boolean }) {
  return (
    <div className="sample-io">
      <div>
        <span>{sql ? 'Dados' : 'Entra'}</span>
        <pre>{input || '(vazio)'}</pre>
      </div>
      <div>
        <span>{sql ? 'Resultado' : 'Sai'}</span>
        <pre>{output}</pre>
      </div>
    </div>
  )
}
