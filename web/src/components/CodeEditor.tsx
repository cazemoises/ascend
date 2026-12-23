import Editor from '@monaco-editor/react'
import { useEffect, useRef } from 'react'

import '../lib/monaco'
import { registerAscendSnippets } from '../lib/monacoSnippets'
import { defineAscendMonacoTheme } from '../lib/monacoTheme'

// One configuration for every challenge. Monaco owns editing, search,
// undo/redo and completion keyboard shortcuts; Ctrl/Cmd + Enter submits.
export function CodeEditor({ language, value, onChange, onSubmit, readOnly }: {
  language: string; value: string; onChange: (value: string) => void; onSubmit: (value: string) => void; readOnly: boolean
}) {
  // Monaco keeps the command it was given at mount; the ref lets it reach
  // the current handler, with the text as it is on screen right now.
  const submit = useRef(onSubmit)
  useEffect(() => {
    submit.current = onSubmit
  })
  return <Editor height="100%" theme="ascend" loading="Carregando editor…" language={language} value={value}
    beforeMount={(monaco) => {
      defineAscendMonacoTheme(monaco)
      registerAscendSnippets(monaco)
    }}
    onMount={(editor, monaco) => {
      editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => submit.current(editor.getValue()))
      // Monaco mede a fonte ao montar; se ela chegou depois, mede de novo.
      void document.fonts.ready.then(() => monaco.editor.remeasureFonts())
    }}
    onChange={(value) => onChange(value ?? '')}
    options={{
      fontFamily: "'Atkinson Hyperlegible Mono Variable', Consolas, monospace", fontSize: 15, lineHeight: 24,
      minimap: { enabled: false }, automaticLayout: true, padding: { top: 12 }, readOnly,
      fixedOverflowWidgets: true, scrollBeyondLastLine: false, scrollbar: { alwaysConsumeMouseWheel: false },
      quickSuggestions: { other: true, comments: false, strings: false },
      wordBasedSuggestions: 'matchingDocuments', snippetSuggestions: 'inline',
    }} />
}
