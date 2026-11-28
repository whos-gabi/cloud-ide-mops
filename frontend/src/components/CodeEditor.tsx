import { cpp } from '@codemirror/lang-cpp'
import { java } from '@codemirror/lang-java'
import { javascript } from '@codemirror/lang-javascript'
import { python } from '@codemirror/lang-python'
import { EditorState, type Extension } from '@codemirror/state'
import { oneDark } from '@codemirror/theme-one-dark'
import { EditorView, keymap } from '@codemirror/view'
import { basicSetup } from 'codemirror'
import { useEffect, useRef } from 'react'

// Evidențierea sintaxei după extensia fișierului (US07).
function languageFor(path: string): Extension {
  const extension = path.slice(path.lastIndexOf('.') + 1).toLowerCase()
  switch (extension) {
    case 'py':
      return python()
    case 'js':
    case 'mjs':
    case 'cjs':
      return javascript()
    case 'jsx':
      return javascript({ jsx: true })
    case 'ts':
    case 'mts':
    case 'cts':
      return javascript({ typescript: true })
    case 'tsx':
      return javascript({ jsx: true, typescript: true })
    case 'java':
      return java()
    case 'c':
    case 'h':
    case 'cc':
    case 'cpp':
    case 'cxx':
    case 'hh':
    case 'hpp':
    case 'hxx':
      return cpp()
    default:
      return []
  }
}

const editorTheme = EditorView.theme({
  '&': { height: '100%', fontSize: '0.875rem' },
  '.cm-scroller': {
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
    lineHeight: '1.55',
  },
})

interface CodeEditorProps {
  // Deschiderea fișierului (id-ul filei); fiecare își păstrează textul, cursorul
  // și istoricul de undo. O filă închisă și redeschisă pornește de la zero.
  docId: string
  // Calea fișierului: alege limbajul și e trimisă înapoi la onChange/onSave.
  path: string
  // Conținutul cu care pornește editorul când fila e afișată prima dată.
  initialContent: string
  // Filele încă deschise; stările celorlalte sunt uitate.
  openDocIds: readonly string[]
  readOnly?: boolean
  onChange: (path: string, content: string) => void
  // Ctrl+S / Cmd+S.
  onSave: (path: string) => void
}

/**
 * Editorul de cod (CodeMirror 6): numere de linie, evidențierea sintaxei,
 * indentare automată, căutare (Ctrl+F) și undo/redo.
 */
export function CodeEditor({
  docId,
  path,
  initialContent,
  openDocIds,
  readOnly = false,
  onChange,
  onSave,
}: CodeEditorProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<EditorView | null>(null)
  const statesRef = useRef(new Map<string, EditorState>())
  const docIdRef = useRef(docId)
  const pathRef = useRef(path)
  // Ultimele callback-uri, fără să reconstruim editorul la fiecare randare.
  const callbacks = useRef({ onChange, onSave })
  callbacks.current = { onChange, onSave }

  const createState = (filePath: string, content: string) =>
    EditorState.create({
      doc: content,
      extensions: [
        basicSetup,
        keymap.of([
          {
            key: 'Mod-s',
            preventDefault: true,
            run: () => {
              callbacks.current.onSave(pathRef.current)
              return true
            },
          },
        ]),
        languageFor(filePath),
        oneDark,
        editorTheme,
        EditorState.readOnly.of(readOnly),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) callbacks.current.onChange(pathRef.current, update.state.doc.toString())
        }),
      ],
    })

  // Un singur EditorView pentru toate fișierele: schimbăm doar starea.
  useEffect(() => {
    const view = new EditorView({
      state: createState(path, initialContent),
      parent: hostRef.current!,
    })
    viewRef.current = view
    return () => {
      view.destroy()
      viewRef.current = null
    }
    // Editorul se creează o singură dată; schimbările de fișier sunt tratate mai jos.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const view = viewRef.current
    if (!view || docIdRef.current === docId) return
    statesRef.current.set(docIdRef.current, view.state)
    docIdRef.current = docId
    pathRef.current = path
    view.setState(statesRef.current.get(docId) ?? createState(path, initialContent))
    // Focusul trece în editor doar dacă era deja în panoul editorului (ex. pe o
    // filă) sau nicăieri: nu îl luăm din arbore sau dintr-un câmp în care scrii.
    const focused = document.activeElement
    const panel = hostRef.current?.closest('.file-view')
    if (!focused || focused === document.body || panel?.contains(focused)) view.focus()
    // `initialContent` contează doar prima dată când fila e afișată.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docId])

  useEffect(() => {
    const open = new Set(openDocIds)
    for (const key of [...statesRef.current.keys()]) {
      if (!open.has(key)) statesRef.current.delete(key)
    }
  }, [openDocIds])

  return <div ref={hostRef} className="code-editor" />
}
