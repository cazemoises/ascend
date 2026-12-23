import type { Challenge, SubmissionLanguage } from '../api'

// SQL challenges have no starter template or tab — the student writes the
// whole query from scratch, so its entries here are unused placeholders that
// exist only to satisfy Record<SubmissionLanguage, string>.
const CODE_TEMPLATES: Record<SubmissionLanguage, string> = {
  sql: '',
  python: `import sys

def main():
    data = input().split()
    # TODO
    print()

if __name__ == '__main__':
    main()
`,
  go: `package main

import (
\t"bufio"
\t"fmt"
\t"os"
)

func main() {
\treader := bufio.NewReader(os.Stdin)
\tvar a, b int
\tfmt.Fscan(reader, &a, &b)
\t// TODO
\tfmt.Println()
}
`,
  javascript: `const lines = [];
process.stdin.on('data', d => lines.push(...d.toString().split('\\n')));
process.stdin.on('end', () => {
  // TODO
  console.log();
});
`,
  // Plain and complete, without the [[ASCEND::RUNNER]] split: that belongs
  // to a challenge's own starter code (see templateFor below).
  csharp: `class Program
{
    static void Main()
    {
        int a = int.Parse(Console.ReadLine());
        int b = int.Parse(Console.ReadLine());
        // TODO
        Console.WriteLine();
    }
}
`,
  cpp: `#include <iostream>

int main() {
    int a, b;
    std::cin >> a >> b;
    // TODO
    std::cout << std::endl;
    return 0;
}
`,
}

// Mirrors the judge worker's split-marker convention: in starter_code, the
// stub above the marker line is what the student sees and edits; everything
// below it is the hidden stdin/stdout harness the backend concatenates under
// the submission at execution time. The student never sees the harness.
const RUNNER_MARKER = '[[ASCEND::RUNNER]]'

function visibleTemplate(starter: string): string {
  const idx = starter.indexOf(RUNNER_MARKER)
  if (idx === -1) {
    return starter
  }
  // Cut back to the start of the marker line so its comment prefix
  // (# / //) never leaks into the editor.
  const head = starter.slice(0, idx)
  const lineStart = head.lastIndexOf('\n')
  const stub = (lineStart === -1 ? '' : head.slice(0, lineStart)).replace(/\s+$/, '')
  return stub === '' ? '' : `${stub}\n`
}

// SQL is deliberately excluded: it has no tab of its own (see the editor
// toolbar below), so it never needs a template swap or a tab label.
export const LANGUAGES: SubmissionLanguage[] = ['python', 'go', 'javascript', 'csharp', 'cpp']

export const FILE_NAMES: Record<SubmissionLanguage, string> = {
  sql: 'query.sql',
  python: 'solution.py',
  go: 'main.go',
  javascript: 'solution.js',
  csharp: 'solution.cs',
  cpp: 'solution.cpp',
}

// Template shown for a language: starter_code_by_language owns it when the
// teacher wrote one for that language; the legacy single starter_code is
// Python's when there's no per-language map; the rest use the plain stub.
export function templateFor(
  challenge: Pick<Challenge, 'starter_code' | 'starter_code_by_language'>,
  language: SubmissionLanguage,
): string {
  const own = challenge.starter_code_by_language?.[language]
  if (own) return visibleTemplate(own)
  if (language === 'python' && !challenge.starter_code_by_language && challenge.starter_code) {
    return visibleTemplate(challenge.starter_code)
  }
  return CODE_TEMPLATES[language]
}
