import CodeMirror from '@uiw/react-codemirror'
import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { oneDark } from '@codemirror/theme-one-dark'
import { EditorView } from '@codemirror/view'

// Make CodeMirror's chrome transparent so our panel colour shows through
// (oneDark still drives the Markdown syntax highlighting).
const chrome = EditorView.theme({
  '&': { backgroundColor: 'transparent', height: '100%' },
  '.cm-gutters': { backgroundColor: 'transparent', border: 'none' },
  '.cm-activeLine': { backgroundColor: 'rgba(255,255,255,0.025)' },
  '.cm-activeLineGutter': { backgroundColor: 'transparent' },
  '&.cm-focused': { outline: 'none' },
  '.cm-content': { caretColor: '#5b8cf0' },
})

export function NoteEditor({
  value,
  onChange,
  onSelectionChange,
}: {
  value: string
  onChange: (v: string) => void
  /** Current editor selection (trimmed), for select-to-tag. '' when nothing is selected. */
  onSelectionChange?: (text: string) => void
}) {
  return (
    <CodeMirror
      value={value}
      onChange={onChange}
      onUpdate={(vu) => {
        if (!onSelectionChange || !(vu.selectionSet || vu.docChanged)) return
        const sel = vu.state.selection.main
        onSelectionChange(sel.empty ? '' : vu.state.sliceDoc(sel.from, sel.to).trim())
      }}
      theme={oneDark}
      extensions={[markdown({ base: markdownLanguage, codeLanguages: [] }), chrome, EditorView.lineWrapping]}
      height="100%"
      style={{ height: '100%', fontSize: '0.875rem' }}
      basicSetup={{ lineNumbers: false, foldGutter: false, highlightActiveLineGutter: false }}
    />
  )
}
