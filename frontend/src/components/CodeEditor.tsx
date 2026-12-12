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

// An AI answer for one cursor position in one version of a file, shown as ghost text.
interface Suggestion {
  model: monaco.editor.ITextModel
  version: number
  position: monaco.Position
  text: string
}

const suggestionFits = (s: Suggestion | null, model: monaco.editor.ITextModel, position: monaco.IPosition) =>
  s !== null && s.model === model && s.version === model.getVersionId() && s.position.equals(position)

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
  const suggestionRef = useRef<Suggestion | null>(null)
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
    // The AI answer appears as grey ghost text: Tab accepts it, Esc or typing something else dismisses it.
    // The provider only returns the answer Ctrl+I fetched, so typing never calls Groq.
    const suggestions = monaco.languages.registerInlineCompletionsProvider('*', {
      provideInlineCompletions(model, position) {
        const suggestion = suggestionRef.current
        if (!suggestion || !suggestionFits(suggestion, model, position)) return { items: [] }
        return { items: [{ insertText: suggestion.text, range: monaco.Range.fromPositions(position) }] }
      },
      freeInlineCompletions() {},
    })
    const showSuggestion = () => editor.trigger('ai-completion', 'editor.action.inlineSuggest.trigger', {})

    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyI, () => {
      const model = editor.getModel()
      const position = editor.getPosition()
      if (!model || !position || editor.getOption(monaco.editor.EditorOption.readOnly) || completionBusyRef.current) {
        return
      }
      // Only the cursor counts: a selection is dropped, so nothing gets replaced.
      editor.setPosition(position)
      // Dismissed with Esc, nothing changed since: show the same answer again.
      if (suggestionFits(suggestionRef.current, model, position)) {
        showSuggestion()
        return
      }

      const offset = model.getOffsetAt(position)
      const version = model.getVersionId()
      const prefix = model.getValue().slice(Math.max(0, offset - 12_000), offset)
      const suffix = model.getValue().slice(offset, offset + 3_000)
      completionBusyRef.current = true
      setCompletionStatus({ text: 'Generating suggestion…', error: false })

      void aiApi
        .complete(projectId, { language: model.getLanguageId(), prefix, suffix })
        .then(({ completion }) => {
          setCompletionStatus(null)
          // Typed or moved meanwhile: the answer no longer fits, so it's dropped.
          const current = editor.getPosition()
          if (editor.getModel() !== model || model.getVersionId() !== version || !current?.equals(position)) return
          suggestionRef.current = { model, version, position, text: completion }
          showSuggestion()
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
      suggestionRef.current = null
      callbacks.current.onChange(pathRef.current, editor.getValue())
    })
    editor.onDidChangeCursorPosition(({ position }) => {
      callbacks.current.onCursorChange?.({ line: position.lineNumber, column: position.column })
    })
    callbacks.current.onCursorChange?.({ line: 1, column: 1 })

    return () => {
      suggestions.dispose()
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
    if (readOnly) {
      suggestionRef.current = null
      setCompletionStatus(null)
    }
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
