# Spec: Code Editor

## Purpose

TBD — Monaco Editor integration for the challenge submission form. Provides a rich, syntax-highlighted code editing experience in place of a plain textarea.

## Requirements

### Requirement: Monaco Editor renders on the challenge page
The challenge submission form SHALL render a Monaco Editor component (`@monaco-editor/react`) in place of the plain textarea. The editor SHALL display with a dark theme (`vs-dark`), a fixed height of `400px`, and a monospace font family.

#### Scenario: Editor renders with correct appearance
- **WHEN** a user navigates to `/challenges/:id`
- **THEN** a Monaco Editor is displayed (not a `<textarea>`) with a dark background, 400px height, and monospace font

#### Scenario: Editor shows a placeholder / loading state
- **WHEN** the Monaco workers have not yet finished loading
- **THEN** a loading indicator is shown in the editor area and no error is thrown

### Requirement: Editor value is synchronized with submission state
The editor SHALL be a controlled component. Its value SHALL be the `sourceCode` React state. Every change in the editor SHALL update `sourceCode` so the submission handler receives the current editor content without any additional step.

#### Scenario: Typing in the editor updates submission state
- **WHEN** a user types code into the Monaco Editor
- **THEN** the `sourceCode` state reflects the editor content at the time of form submission

#### Scenario: Submitting uses editor content
- **WHEN** a user clicks Submit after typing code
- **THEN** the POST body contains `source_code` equal to what was typed in the editor

### Requirement: Language mode updates with the language select
When the user changes the language `<select>`, the Monaco Editor's language mode SHALL update immediately to match: `python` → `python`, `go` → `go`, `javascript` → `javascript`.

#### Scenario: Switching language updates syntax highlighting
- **WHEN** a user selects "go" from the language dropdown
- **THEN** the Monaco Editor applies Go syntax highlighting without a page reload

#### Scenario: Default language on load
- **WHEN** a user navigates to the challenge page
- **THEN** the editor defaults to `python` language mode (matching the default select value)

### Requirement: Editor is disabled during submission
While a submission is in progress (`submitting === true`), the editor SHALL be set to `readOnly` mode so the user cannot modify the code being submitted.

#### Scenario: Editor locked during submit
- **WHEN** the user clicks Submit and the request is in flight
- **THEN** the Monaco Editor is in read-only mode and the language select is disabled

### Requirement: Editor pre-populates with a language-specific starter template
When the editor is empty and the user changes the language `<select>`, the Monaco Editor SHALL pre-populate with a minimal starter template for the selected language. The template SHALL provide the basic structure for reading from stdin and printing to stdout. If the editor already contains user-typed content, changing the language SHALL NOT overwrite the existing code.

#### Scenario: Template applied when editor is empty on language change
- **WHEN** the user has not typed anything (editor value is empty string) and selects a different language
- **THEN** the editor is populated with the starter template for that language

#### Scenario: Template not applied when editor has content
- **WHEN** the user has typed code into the editor and changes the language
- **THEN** the editor content is preserved unchanged

#### Scenario: Python template
- **WHEN** the editor is empty and the user selects "python"
- **THEN** the editor contains a Python starter snippet with `import sys` and `input()` usage

#### Scenario: Go template
- **WHEN** the editor is empty and the user selects "go"
- **THEN** the editor contains a Go starter snippet with `package main`, `import`, `func main()`, and `fmt.Scan` usage

#### Scenario: JavaScript template
- **WHEN** the editor is empty and the user selects "javascript"
- **THEN** the editor contains a JavaScript starter snippet reading from `process.stdin`

### Requirement: Unsent code survives a reload
The editor SHALL keep what the student typed and did not send, per person and challenge, in the browser. It SHALL be
discarded once sent, and ignored when the student sent something later from elsewhere.

#### Scenario: Page reloaded before sending
- **WHEN** a student types code and reloads the challenge
- **THEN** the editor shows the same code in the same language

#### Scenario: Shared computer
- **WHEN** another person opens the same challenge in the same browser
- **THEN** they do not see it

### Requirement: Editor served by the site
The editor and its workers SHALL be served by the application itself, without requests to third parties.

#### Scenario: Network that blocks CDNs
- **WHEN** a student opens a challenge on a network that only reaches the application
- **THEN** the editor works
