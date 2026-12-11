import * as monaco from 'monaco-editor'
import EditorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker'
import TsWorker from 'monaco-editor/esm/vs/language/typescript/ts.worker?worker'
import { useEffect, useRef, useState } from 'react'
import { ApiError } from '../api/client'
import { aiApi } from '../api/ai.api'

// Monaco runs its language services in web workers, bundled by Vite (no CDN).
self.MonacoEnvironment = {
  getWorker(_workerId, label) {
    if (label === 'typescript' || label === 'javascript') return new TsWorker()
    return new EditorWorker()
  },
}

// Monaco's language id for a file, from its extension (US07).
function languageFor(path: string): string {
  const name = path.slice(path.lastIndexOf('/') + 1).toLowerCase()
  const extension = name.includes('.') ? name.slice(name.lastIndexOf('.') + 1) : ''
  switch (extension) {
    case 'py':
      return 'python'
    case 'js':
    case 'mjs':
    case 'cjs':
    case 'jsx':
      return 'javascript'
    case 'ts':
    case 'mts':
    case 'cts':
    case 'tsx':
      return 'typescript'
    case 'java':
      return 'java'
    case 'c':
    case 'h':
      return 'c'
    case 'cc':
    case 'cpp':
    case 'cxx':
    case 'hh':
    case 'hpp':
    case 'hxx':
      return 'cpp'
    case 'json':
      return 'json'
    case 'md':
      return 'markdown'
    case 'html':
    case 'htm':
      return 'html'
    case 'css':
      return 'css'
    case 'sh':
      return 'shell'
    case 'yml':
    case 'yaml':
      return 'yaml'
    default:
      return 'plaintext'
  }
}

export interface CursorPosition {
  line: number
  column: number
}

interface CodeEditorProps {
  projectId: string
  // The open file (its tab id); each one keeps its own text, cursor, scroll
  // and undo history. A tab closed and opened again starts fresh.
  docId: string
  // The file's path: picks the language and is passed back to onChange/onSave.
  path: string
  // What the editor starts with the first time the tab is shown.
  initialContent: string
  // Tabs still open; the models of the others are disposed.
  openDocIds: readonly string[]
  readOnly?: boolean
  onChange: (path: string, content: string) => void
  // Ctrl+S / Cmd+S.
  onSave: (path: string) => void
  onCursorChange?: (position: CursorPosition) => void
}

interface Doc {
  model: monaco.editor.ITextModel
  viewState: monaco.editor.ICodeEditorViewState | null
}

/**
 * The code editor: Monaco, the editor of VS Code (minimap, multi-cursor,
 * F1 command palette, find/replace, IntelliSense for JS/TS).
 */
export function CodeEditor({
  projectId,
  docId,
  path,
  initialContent,
  openDocIds,
  readOnly = false,
  onChange,
  onSave,
  onCursorChange,
}: CodeEditorProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null)
  const docsRef = useRef(new Map<string, Doc>())
  const docIdRef = useRef(docId)
  const pathRef = useRef(path)
  const completionBusyRef = useRef(false)
  const [completionStatus, setCompletionStatus] = useState<{ text: string; error: boolean } | null>(null)
  // The latest callbacks, without rebuilding the editor on every render.
  const callbacks = useRef({ onChange, onSave, onCursorChange })
  callbacks.current = { onChange, onSave, onCursorChange }

  const docFor = (id: string, filePath: string, content: string): Doc => {
    let doc = docsRef.current.get(id)
    if (!doc) {
      // The tab id in the URI keeps two openings of the same path apart.
      const uri = monaco.Uri.from({ scheme: 'file', path: `/${id}/${filePath}` })
      doc = { model: monaco.editor.createModel(content, languageFor(filePath), uri), viewState: null }
      docsRef.current.set(id, doc)
    }
    return doc
  }

  // One editor for every file: switching tabs swaps the model.
  useEffect(() => {
    const docs = docsRef.current
    const editor = monaco.editor.create(hostRef.current!, {
      model: docFor(docId, path, initialContent).model,
      theme: 'vs-dark',
      automaticLayout: true,
      fontSize: 14,
      fontFamily: "'JetBrains Mono', 'Fira Code', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
      fontLigatures: true,
      minimap: { enabled: true },
      smoothScrolling: true,
      cursorBlinking: 'smooth',
      renderLineHighlight: 'all',
      bracketPairColorization: { enabled: true },
      guides: { bracketPairs: true, indentation: true },
      scrollBeyondLastLine: false,
      tabSize: 4,
      readOnly,
      padding: { top: 8 },
    })
    editorRef.current = editor

    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
      callbacks.current.onSave(pathRef.current)
    })
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyI, () => {
      const model = editor.getModel()
      const selection = editor.getSelection()
      if (!model || !selection || editor.getOption(monaco.editor.EditorOption.readOnly) || completionBusyRef.current) {
        return
      }

      const startOffset = model.getOffsetAt(selection.getStartPosition())
      const endOffset = model.getOffsetAt(selection.getEndPosition())
      const version = model.getVersionId()
      const prefix = model.getValue().slice(Math.max(0, startOffset - 12_000), startOffset)
      const suffix = model.getValue().slice(endOffset, endOffset + 3_000)
      completionBusyRef.current = true
      setCompletionStatus({ text: 'Generating completion…', error: false })

      void aiApi
        .complete(projectId, { language: model.getLanguageId(), prefix, suffix })
        .then(({ completion }) => {
          if (editor.getModel() !== model || model.getVersionId() !== version) {
            setCompletionStatus({ text: 'The file changed; completion was discarded.', error: true })
            return
          }
          const range = new monaco.Range(
            model.getPositionAt(startOffset).lineNumber,
            model.getPositionAt(startOffset).column,
            model.getPositionAt(endOffset).lineNumber,
            model.getPositionAt(endOffset).column,
          )
          editor.executeEdits('openrouter-completion', [{ range, text: completion, forceMoveMarkers: true }])
          setCompletionStatus(null)
        })
        .catch((error: unknown) => {
          setCompletionStatus({
            text: error instanceof ApiError ? error.message : 'Could not generate a completion.',
            error: true,
          })
        })
        .finally(() => {
          completionBusyRef.current = false
        })
    })
    editor.onDidChangeModelContent(() => {
      callbacks.current.onChange(pathRef.current, editor.getValue())
    })
    editor.onDidChangeCursorPosition(({ position }) => {
      callbacks.current.onCursorChange?.({ line: position.lineNumber, column: position.column })
    })
    callbacks.current.onCursorChange?.({ line: 1, column: 1 })

    return () => {
      editor.dispose()
      editorRef.current = null
      for (const doc of docs.values()) doc.model.dispose()
      docs.clear()
    }
    // The editor is created once; file switches are handled below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const editor = editorRef.current
    if (!editor || docIdRef.current === docId) return
    const previous = docsRef.current.get(docIdRef.current)
    if (previous) previous.viewState = editor.saveViewState()
    docIdRef.current = docId
    pathRef.current = path
    const next = docFor(docId, path, initialContent)
    editor.setModel(next.model)
    if (next.viewState) editor.restoreViewState(next.viewState)
    const position = editor.getPosition()
    if (position) callbacks.current.onCursorChange?.({ line: position.lineNumber, column: position.column })
    // Focus moves into the editor only if it was already in the editor panel
    // (e.g. on a tab) or nowhere: never away from the tree or a text field.
    const focused = document.activeElement
    const panel = hostRef.current?.closest('.file-view')
    if (!focused || focused === document.body || panel?.contains(focused)) editor.focus()
    // `initialContent` only matters the first time a tab is shown.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docId])

  useEffect(() => {
    editorRef.current?.updateOptions({ readOnly })
  }, [readOnly])

  useEffect(() => {
    const open = new Set(openDocIds)
    for (const [key, doc] of [...docsRef.current]) {
      if (!open.has(key) && key !== docIdRef.current) {
        doc.model.dispose()
        docsRef.current.delete(key)
      }
    }
  }, [openDocIds])

  return (
    <div className="code-editor-container">
      <div ref={hostRef} className="code-editor" />
      {completionStatus && (
        <div
          className={`code-completion-status${completionStatus.error ? ' is-error' : ''}`}
          role={completionStatus.error ? 'alert' : 'status'}
        >
          {completionStatus.text}
        </div>
      )}
    </div>
  )
}
