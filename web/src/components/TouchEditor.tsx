import { cpp } from '@codemirror/lang-cpp'
import { go } from '@codemirror/lang-go'
import { javascript } from '@codemirror/lang-javascript'
import { python } from '@codemirror/lang-python'
import { sql } from '@codemirror/lang-sql'
import { indentLess, indentMore, insertNewlineAndIndent, redo, undo } from '@codemirror/commands'
import { HighlightStyle, indentUnit, StreamLanguage, syntaxHighlighting } from '@codemirror/language'
import { csharp } from '@codemirror/legacy-modes/mode/clike'
import { Compartment, EditorState, type Extension } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { tags as t } from '@lezer/highlight'
import { minimalSetup } from 'codemirror'
import { useEffect, useRef } from 'react'

import { keysFor } from '../lib/touchKeys'
import { IconRedo, IconTab, IconUndo } from './icons'

const LANGUAGES: Record<string, () => Extension> = {
  python,
  javascript,
  sql,
  cpp,
  go,
  csharp: () => StreamLanguage.define(csharp),
}

const theme = EditorView.theme(
  {
    '&': { height: '100%', color: 'var(--code-ink)', backgroundColor: 'transparent', fontSize: '16px' },
    '&.cm-focused': { outline: 'none' },
    '.cm-scroller': { fontFamily: 'var(--font-mono)', lineHeight: '1.6' },
    '.cm-content': { padding: '12px 0', caretColor: '#fff' },
    '.cm-line': { padding: '0 14px' },
    '.cm-cursor': { borderLeftColor: '#fff', borderLeftWidth: '2px' },
  },
  { dark: true },
)

// The same colors as on a computer (lib/monacoTheme.ts).
const colors = syntaxHighlighting(
  HighlightStyle.define([
    { tag: [t.keyword, t.operatorKeyword, t.modifier, t.bool, t.null], color: '#b3b2f0' },
    { tag: [t.string, t.special(t.string)], color: '#a5d6a0' },
    { tag: t.number, color: '#e8b57d' },
    { tag: t.comment, color: '#7f8598', fontStyle: 'italic' },
    { tag: [t.standard(t.variableName), t.typeName, t.className], color: '#9cc7f0' },
  ]),
)

// The editor for a finger: the phone's own selection and keyboard, and above
// it the symbols that keyboard hides two taps away. On a computer, CodeEditor.
export function TouchEditor({ language, value, onChange, readOnly }: {
  language: string; value: string; onChange: (value: string) => void; readOnly: boolean
}) {
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  const changed = useRef(onChange)
  const first = useRef({ value, language, readOnly })
  const parts = useRef({ language: new Compartment(), readOnly: new Compartment() })

  useEffect(() => {
    changed.current = onChange
  })

  useEffect(() => {
    const start = first.current
    const editor = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: start.value,
        extensions: [
          minimalSetup,
          theme,
          colors,
          indentUnit.of('    '),
          EditorView.lineWrapping,
          EditorView.contentAttributes.of({ 'aria-label': 'Seu código', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false' }),
          parts.current.language.of(LANGUAGES[start.language]?.() ?? []),
          parts.current.readOnly.of(EditorState.readOnly.of(start.readOnly)),
          EditorView.updateListener.of((u) => {
            if (u.docChanged) changed.current(u.state.doc.toString())
          }),
        ],
      }),
    })
    view.current = editor
    return () => {
      editor.destroy()
      view.current = null
    }
  }, [])

  useEffect(() => {
    view.current?.dispatch({ effects: parts.current.language.reconfigure(LANGUAGES[language]?.() ?? []) })
  }, [language])

  useEffect(() => {
    view.current?.dispatch({ effects: parts.current.readOnly.reconfigure(EditorState.readOnly.of(readOnly)) })
  }, [readOnly])

  // Another language or "Recomeçar": not what was typed here.
  useEffect(() => {
    const editor = view.current
    if (editor && editor.state.doc.toString() !== value) {
      editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: value } })
    }
  }, [value])

  function press(action: (editor: EditorView) => void) {
    const editor = view.current
    if (!editor || readOnly) return
    action(editor)
    editor.focus()
  }

  // A pair goes around the selection, or leaves the cursor in the middle.
  function insert(text: string) {
    press((editor) => {
      const { from, to } = editor.state.selection.main
      const [open, close] = text.length === 2 && '([{"\''.includes(text[0]) ? [text[0], text[1]] : [text, '']
      const inside = close ? editor.state.sliceDoc(from, to) : ''
      const caret = from + open.length + inside.length
      editor.dispatch({ changes: { from, to, insert: open + inside + close }, selection: { anchor: caret }, scrollIntoView: true, userEvent: 'input.type' })
      if (text === ':' && language === 'python' && caret === editor.state.doc.lineAt(caret).to) insertNewlineAndIndent(editor)
    })
  }

  // The keyboard stays open: a press never takes the focus from the code.
  const hold = (e: React.PointerEvent) => e.preventDefault()

  return (
    <div className="touch-editor">
      <div className="touch-keys" role="toolbar" aria-label="Símbolos">
        <button type="button" aria-label="Desfazer" onPointerDown={hold} onClick={() => press(undo)}><IconUndo /></button>
        <button type="button" aria-label="Refazer" onPointerDown={hold} onClick={() => press(redo)}><IconRedo /></button>
        <button type="button" aria-label="Recuar para a direita" onPointerDown={hold} onClick={() => press(indentMore)}><IconTab /></button>
        <button type="button" aria-label="Recuar para a esquerda" className="is-back" onPointerDown={hold} onClick={() => press(indentLess)}><IconTab /></button>
        {keysFor(language).map((k) => (
          <button key={k} type="button" onPointerDown={hold} onClick={() => insert(k)}>{k}</button>
        ))}
      </div>
      <div className="touch-editor__code" ref={host} />
    </div>
  )
}
