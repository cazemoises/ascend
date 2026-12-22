import type { Monaco } from '@monaco-editor/react'
import type { editor, Position } from 'monaco-editor'

// Investigated before writing this: Monaco's own defaults already cover
// word-based suggestions (wordBasedSuggestions: 'matchingDocuments') and
// quick-suggest-as-you-type (quickSuggestions: {other:'on'}) for every
// language, no config needed — confirmed by reading
// node_modules/monaco-editor's own editorConfigurationSchema.js rather than
// assuming. What's actually missing is syntax snippets: grepping
// basic-languages/{python,go,csharp,cpp,javascript}/*.js for
// registerCompletionItemProvider turns up nothing — the basic-languages
// bundle only ships tokenizers (syntax highlighting) and language
// configuration (brackets/comments), never completion items. Even
// javascript, which does get real semantic completions from Monaco's
// bundled TypeScript language service, doesn't get typing "for" ->
// full-loop-skeleton the way a VS Code snippets extension would — that's a
// separate contribution VS Code ships, not part of the monaco-editor
// package. So every one of these languages needed an explicit snippet
// provider registered, not a config flag flipped.
type SnippetSpec = { label: string; insertText: string; detail: string }

const SNIPPETS: Partial<Record<string, SnippetSpec[]>> = {
  python: [
    { label: 'for', detail: 'for loop', insertText: 'for ${1:i} in range(${2:n}):\n\t$0' },
    { label: 'if', detail: 'if statement', insertText: 'if ${1:condition}:\n\t$0' },
    { label: 'while', detail: 'while loop', insertText: 'while ${1:condition}:\n\t$0' },
    { label: 'def', detail: 'function definition', insertText: 'def ${1:name}(${2:args}):\n\t$0' },
    { label: 'main', detail: '__main__ guard', insertText: "if __name__ == '__main__':\n\t$0" },
  ],
  go: [
    {
      label: 'for',
      detail: 'for loop',
      insertText: 'for ${1:i} := 0; ${1:i} < ${2:n}; ${1:i}++ {\n\t$0\n}',
    },
    { label: 'if', detail: 'if statement', insertText: 'if ${1:condition} {\n\t$0\n}' },
    {
      label: 'func',
      detail: 'function definition',
      insertText: 'func ${1:name}(${2:params}) ${3:returnType} {\n\t$0\n}',
    },
    { label: 'err', detail: 'error check', insertText: 'if err != nil {\n\t$0\n}' },
    { label: 'main', detail: 'main function', insertText: 'func main() {\n\t$0\n}' },
  ],
  javascript: [
    {
      label: 'for',
      detail: 'for loop',
      insertText: 'for (let ${1:i} = 0; ${1:i} < ${2:n}; ${1:i}++) {\n\t$0\n}',
    },
    { label: 'if', detail: 'if statement', insertText: 'if (${1:condition}) {\n\t$0\n}' },
    { label: 'while', detail: 'while loop', insertText: 'while (${1:condition}) {\n\t$0\n}' },
    {
      label: 'function',
      detail: 'function definition',
      insertText: 'function ${1:name}(${2:params}) {\n\t$0\n}',
    },
    { label: 'log', detail: 'console.log', insertText: 'console.log($0);' },
  ],
  csharp: [
    {
      label: 'for',
      detail: 'for loop',
      insertText: 'for (int ${1:i} = 0; ${1:i} < ${2:n}; ${1:i}++)\n{\n\t$0\n}',
    },
    { label: 'foreach', detail: 'foreach loop', insertText: 'foreach (var ${1:item} in ${2:lista})\n{\n\t$0\n}' },
    { label: 'if', detail: 'if statement', insertText: 'if (${1:condition})\n{\n\t$0\n}' },
    { label: 'while', detail: 'while loop', insertText: 'while (${1:condition})\n{\n\t$0\n}' },
    { label: 'main', detail: 'Main method', insertText: 'static void Main()\n{\n\t$0\n}' },
    { label: 'cw', detail: 'Console.WriteLine', insertText: 'Console.WriteLine($0);' },
  ],
  cpp: [
    {
      label: 'for',
      detail: 'for loop',
      insertText: 'for (int ${1:i} = 0; ${1:i} < ${2:n}; ${1:i}++) {\n\t$0\n}',
    },
    { label: 'if', detail: 'if statement', insertText: 'if (${1:condition}) {\n\t$0\n}' },
    { label: 'while', detail: 'while loop', insertText: 'while (${1:condition}) {\n\t$0\n}' },
    { label: 'main', detail: 'main function', insertText: 'int main() {\n\t$0\n\treturn 0;\n}' },
    { label: 'cout', detail: 'std::cout', insertText: 'std::cout << $0 << std::endl;' },
    { label: 'cin', detail: 'std::cin', insertText: 'std::cin >> $0;' },
  ],
}

// monaco.languages.registerCompletionItemProvider is a global registration
// against the shared monaco namespace, not scoped to one Editor instance —
// calling this more than once (e.g. ChallengePage re-mounting as a student
// navigates between challenges) would otherwise stack duplicate providers
// and show every snippet twice. Guarded the same shape defineAscendMonacoTheme
// doesn't need (monaco.editor.defineTheme overwrites by name, so it's
// naturally idempotent) but registerCompletionItemProvider isn't.
let registered = false

export function registerAscendSnippets(monaco: Monaco): void {
  if (registered) return
  registered = true

  for (const [language, snippets] of Object.entries(SNIPPETS)) {
    if (!snippets) continue
    monaco.languages.registerCompletionItemProvider(language, {
      provideCompletionItems(model: editor.ITextModel, position: Position) {
        const word = model.getWordUntilPosition(position)
        const range = {
          startLineNumber: position.lineNumber,
          endLineNumber: position.lineNumber,
          startColumn: word.startColumn,
          endColumn: word.endColumn,
        }
        return {
          suggestions: snippets.map((s) => ({
            label: s.label,
            kind: monaco.languages.CompletionItemKind.Snippet,
            detail: s.detail,
            insertText: s.insertText,
            insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            range,
          })),
        }
      },
    })
  }

  registerCSharpMemberCompletions(monaco)
}

// Cheaper alternative to a real language server (evaluated and rejected on
// cost for this VM): a curated map of the .NET types these exercises use to
// their common members, plus a source scan that guesses a variable's type.
// Not real type inference — it doesn't survive chained calls like
// `texto.Trim().` and knows nothing about classes the student defines.
const LINQ: SnippetSpec[] = [
  { label: 'Sum', detail: 'LINQ: soma', insertText: 'Sum()' },
  { label: 'Average', detail: 'LINQ: média', insertText: 'Average()' },
  { label: 'Min', detail: 'LINQ: menor valor', insertText: 'Min()' },
  { label: 'Max', detail: 'LINQ: maior valor', insertText: 'Max()' },
  { label: 'Where', detail: 'LINQ: filtra', insertText: 'Where(${1:x} => ${2:condicao})' },
  { label: 'Select', detail: 'LINQ: transforma', insertText: 'Select(${1:x} => ${2:valor})' },
  { label: 'OrderBy', detail: 'LINQ: ordena', insertText: 'OrderBy(${1:x} => ${2:x})' },
  { label: 'GroupBy', detail: 'LINQ: agrupa', insertText: 'GroupBy(${1:x} => ${2:x})' },
  { label: 'ToList', detail: 'LINQ: vira List', insertText: 'ToList()' },
]

const CSHARP_MEMBERS: Record<string, SnippetSpec[]> = {
  List: [
    { label: 'Add', detail: 'void Add(T item)', insertText: 'Add(${1:item})' },
    { label: 'Count', detail: 'int Count', insertText: 'Count' },
    { label: 'Contains', detail: 'bool Contains(T item)', insertText: 'Contains(${1:item})' },
    { label: 'Remove', detail: 'bool Remove(T item)', insertText: 'Remove(${1:item})' },
    { label: 'RemoveAt', detail: 'void RemoveAt(int index)', insertText: 'RemoveAt(${1:index})' },
    { label: 'Insert', detail: 'void Insert(int index, T item)', insertText: 'Insert(${1:index}, ${2:item})' },
    { label: 'IndexOf', detail: 'int IndexOf(T item)', insertText: 'IndexOf(${1:item})' },
    { label: 'Sort', detail: 'void Sort()', insertText: 'Sort()' },
    { label: 'Reverse', detail: 'void Reverse()', insertText: 'Reverse()' },
    { label: 'Clear', detail: 'void Clear()', insertText: 'Clear()' },
    ...LINQ,
  ],
  Dictionary: [
    { label: 'ContainsKey', detail: 'bool ContainsKey(TKey key)', insertText: 'ContainsKey(${1:key})' },
    { label: 'TryGetValue', detail: 'bool TryGetValue(TKey key, out TValue value)', insertText: 'TryGetValue(${1:key}, out var ${2:valor})' },
    { label: 'GetValueOrDefault', detail: 'TValue GetValueOrDefault(TKey key)', insertText: 'GetValueOrDefault(${1:key})' },
    { label: 'Add', detail: 'void Add(TKey key, TValue value)', insertText: 'Add(${1:key}, ${2:value})' },
    { label: 'Remove', detail: 'bool Remove(TKey key)', insertText: 'Remove(${1:key})' },
    { label: 'Keys', detail: 'KeyCollection Keys', insertText: 'Keys' },
    { label: 'Values', detail: 'ValueCollection Values', insertText: 'Values' },
    { label: 'Count', detail: 'int Count', insertText: 'Count' },
  ],
  HashSet: [
    { label: 'Add', detail: 'bool Add(T item)', insertText: 'Add(${1:item})' },
    { label: 'Count', detail: 'int Count', insertText: 'Count' },
    { label: 'Contains', detail: 'bool Contains(T item)', insertText: 'Contains(${1:item})' },
    { label: 'Remove', detail: 'bool Remove(T item)', insertText: 'Remove(${1:item})' },
  ],
  Queue: [
    { label: 'Enqueue', detail: 'void Enqueue(T item)', insertText: 'Enqueue(${1:item})' },
    { label: 'Dequeue', detail: 'T Dequeue()', insertText: 'Dequeue()' },
    { label: 'Peek', detail: 'T Peek()', insertText: 'Peek()' },
    { label: 'Count', detail: 'int Count', insertText: 'Count' },
    { label: 'Contains', detail: 'bool Contains(T item)', insertText: 'Contains(${1:item})' },
  ],
  Stack: [
    { label: 'Push', detail: 'void Push(T item)', insertText: 'Push(${1:item})' },
    { label: 'Pop', detail: 'T Pop()', insertText: 'Pop()' },
    { label: 'Peek', detail: 'T Peek()', insertText: 'Peek()' },
    { label: 'Count', detail: 'int Count', insertText: 'Count' },
    { label: 'Contains', detail: 'bool Contains(T item)', insertText: 'Contains(${1:item})' },
  ],
  string: [
    { label: 'Length', detail: 'int Length', insertText: 'Length' },
    { label: 'ToUpper', detail: 'string ToUpper()', insertText: 'ToUpper()' },
    { label: 'ToLower', detail: 'string ToLower()', insertText: 'ToLower()' },
    { label: 'Trim', detail: 'string Trim()', insertText: 'Trim()' },
    { label: 'Split', detail: 'string[] Split(char separator)', insertText: 'Split(${1:\' \'})' },
    { label: 'Substring', detail: 'string Substring(int start, int length)', insertText: 'Substring(${1:start}, ${2:length})' },
    { label: 'IndexOf', detail: 'int IndexOf(string value)', insertText: 'IndexOf(${1:value})' },
    { label: 'Contains', detail: 'bool Contains(string value)', insertText: 'Contains(${1:value})' },
    { label: 'StartsWith', detail: 'bool StartsWith(string value)', insertText: 'StartsWith(${1:value})' },
    { label: 'EndsWith', detail: 'bool EndsWith(string value)', insertText: 'EndsWith(${1:value})' },
    { label: 'Replace', detail: 'string Replace(string old, string new)', insertText: 'Replace(${1:old}, ${2:new})' },
    { label: 'ToCharArray', detail: 'char[] ToCharArray()', insertText: 'ToCharArray()' },
  ],
  StringBuilder: [
    { label: 'Append', detail: 'StringBuilder Append(object value)', insertText: 'Append(${1:value})' },
    { label: 'AppendLine', detail: 'StringBuilder AppendLine(string value)', insertText: 'AppendLine(${1:value})' },
    { label: 'Insert', detail: 'StringBuilder Insert(int index, string value)', insertText: 'Insert(${1:index}, ${2:value})' },
    { label: 'Length', detail: 'int Length', insertText: 'Length' },
    { label: 'ToString', detail: 'string ToString()', insertText: 'ToString()' },
  ],
}

// Members called on the type itself, like `int.Parse(s)`: the identifier
// before the dot is the whole match, no variable to look up.
const CSHARP_STATIC_MEMBERS: Record<string, SnippetSpec[]> = {
  Console: [
    { label: 'WriteLine', detail: 'void WriteLine(object value)', insertText: 'WriteLine(${1:value})' },
    { label: 'Write', detail: 'void Write(object value)', insertText: 'Write(${1:value})' },
    { label: 'ReadLine', detail: 'string ReadLine()', insertText: 'ReadLine()' },
  ],
  Math: [
    { label: 'Max', detail: 'Max(a, b)', insertText: 'Max(${1:a}, ${2:b})' },
    { label: 'Min', detail: 'Min(a, b)', insertText: 'Min(${1:a}, ${2:b})' },
    { label: 'Abs', detail: 'Abs(value)', insertText: 'Abs(${1:value})' },
    { label: 'Pow', detail: 'double Pow(double x, double y)', insertText: 'Pow(${1:x}, ${2:y})' },
    { label: 'Sqrt', detail: 'double Sqrt(double d)', insertText: 'Sqrt(${1:d})' },
    { label: 'Round', detail: 'double Round(double value, int digits)', insertText: 'Round(${1:value}, ${2:digits})' },
    { label: 'PI', detail: 'const double PI', insertText: 'PI' },
  ],
  int: [
    { label: 'Parse', detail: 'static int Parse(string s)', insertText: 'Parse(${1:s})' },
    { label: 'TryParse', detail: 'static bool TryParse(string s, out int result)', insertText: 'TryParse(${1:s}, out var ${2:valor})' },
  ],
  double: [
    { label: 'Parse', detail: 'static double Parse(string s)', insertText: 'Parse(${1:s})' },
    { label: 'TryParse', detail: 'static bool TryParse(string s, out double result)', insertText: 'TryParse(${1:s}, out var ${2:valor})' },
  ],
  string: [
    { label: 'Join', detail: 'static string Join(string separator, IEnumerable values)', insertText: 'Join(${1:separator}, ${2:values})' },
    { label: 'IsNullOrEmpty', detail: 'static bool IsNullOrEmpty(string value)', insertText: 'IsNullOrEmpty(${1:value})' },
  ],
  char: [
    { label: 'IsUpper', detail: 'static bool IsUpper(char c)', insertText: 'IsUpper(${1:c})' },
    { label: 'IsLower', detail: 'static bool IsLower(char c)', insertText: 'IsLower(${1:c})' },
    { label: 'IsDigit', detail: 'static bool IsDigit(char c)', insertText: 'IsDigit(${1:c})' },
    { label: 'IsLetter', detail: 'static bool IsLetter(char c)', insertText: 'IsLetter(${1:c})' },
    { label: 'ToUpper', detail: 'static char ToUpper(char c)', insertText: 'ToUpper(${1:c})' },
    { label: 'ToLower', detail: 'static char ToLower(char c)', insertText: 'ToLower(${1:c})' },
  ],
}

const CSHARP_ARRAY_MEMBERS: SnippetSpec[] = [{ label: 'Length', detail: 'int Length', insertText: 'Length' }, ...LINQ]

// Finds the members of a variable declared before the cursor, either with
// its type (`List<int> notas`, `string texto`, `int[] valores`) or with
// `var x = new List<int>()`.
export function csharpMembersOf(source: string, name: string): SnippetSpec[] | undefined {
  const types = Object.keys(CSHARP_MEMBERS).join('|')
  if (new RegExp(`\\b\\w+(?:<[^;=()]*>)?(?:\\[\\])+\\s+${name}\\s*(?:[=;,)]|\\bin\\b)`).test(source)) return CSHARP_ARRAY_MEMBERS
  const typed = new RegExp(`\\b(${types})(?:<[^;=()]*>)?\\s+${name}\\s*(?:[=;,)]|\\bin\\b)`).exec(source)
  const inferred = new RegExp(`\\bvar\\s+${name}\\s*=\\s*new\\s+(${types})\\b`).exec(source)
  const type = typed?.[1] ?? inferred?.[1]
  return type ? CSHARP_MEMBERS[type] : undefined
}

function toSuggestions(
  monaco: Monaco,
  members: SnippetSpec[],
  kind: (typeof monaco.languages.CompletionItemKind)[keyof typeof monaco.languages.CompletionItemKind],
  range: { startLineNumber: number; endLineNumber: number; startColumn: number; endColumn: number },
) {
  return members.map((m) => ({
    label: m.label,
    kind,
    detail: m.detail,
    insertText: m.insertText,
    insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
    range,
  }))
}

function registerCSharpMemberCompletions(monaco: Monaco): void {
  monaco.languages.registerCompletionItemProvider('csharp', {
    triggerCharacters: ['.'],
    provideCompletionItems(model: editor.ITextModel, position: Position) {
      const before = model.getValueInRange({
        startLineNumber: 1,
        startColumn: 1,
        endLineNumber: position.lineNumber,
        endColumn: position.column,
      })
      const target = /([A-Za-z_]\w*)\.$/.exec(before)?.[1]
      if (!target) return { suggestions: [] }
      const members = CSHARP_STATIC_MEMBERS[target] ?? csharpMembersOf(before, target)
      if (!members) return { suggestions: [] }
      const range = {
        startLineNumber: position.lineNumber,
        endLineNumber: position.lineNumber,
        startColumn: position.column,
        endColumn: position.column,
      }
      return { suggestions: toSuggestions(monaco, members, monaco.languages.CompletionItemKind.Method, range) }
    },
  })
}
