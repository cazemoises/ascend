// Monaco ships types only for its full entry point; this is the same API
// without the 80 languages.
declare module 'monaco-editor/esm/vs/editor/edcore.main.js' {
  export * from 'monaco-editor'
}
