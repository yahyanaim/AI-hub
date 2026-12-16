'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Editor, { loader, type BeforeMount, type OnMount } from '@monaco-editor/react'
import type { editor as MonacoEditor } from 'monaco-editor'
import {
  AlertCircle,
  AlertTriangle,
  ArrowUp,
  Blocks,
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Columns2,
  Copy,
  Download,
  FilePlus2,
  Files,
  GitBranch,
  Moon,
  PanelBottom,
  PanelLeft,
  PanelRight,
  Play,
  Plus,
  RotateCcw,
  Search,
  Settings,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react'
import {
  SUPPORTED_LANGUAGES,
  buildSandboxedPreviewHtml,
  createStarterWorkspace,
  detectLanguageFromPath,
  exportWorkspaceZip,
  extractCodeBlockClient,
  fileBadgeText,
  formatClockNow,
  type AiCodeBlock,
  type AiMessage,
  type ByokSettings,
  type CodeAiAction,
  type ConsoleEntry,
  type IdeFile,
  type ModelPreference,
  type StarterTemplateId,
} from '@/lib/kits/code-editor/workspace'
import styles from './code-editor.module.css'

// Self-host Microsoft Monaco VS Code core locally (zero CDN, 100% KITS_CSP compliant).
loader.config({ paths: { vs: '/kits-assets/monaco/vs' } })

const WORKSPACE_STORAGE_KEY = 'aihubtools-code-studio-workspace-v1'
const BYOK_STORAGE_KEY = 'aihubtools-code-studio-byok-v1'

type SidebarTab = 'explorer' | 'search' | 'scm' | 'templates' | 'settings'
type BottomTab = 'problems' | 'console' | 'terminal'
type MenuName = 'file' | 'edit' | 'view' | 'run' | null

interface DiagnosticItem {
  file: string
  line: number
  col: number
  severity: 'error' | 'warning'
  message: string
}

interface Props {
  toolbarTarget: HTMLDivElement | null
  onStatusChange: (status: string) => void
}

function loadSavedWorkspace(): IdeFile[] | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(WORKSPACE_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed) || parsed.length === 0) return null
    const valid = parsed.filter(
      (f): f is IdeFile =>
        Boolean(f) &&
        typeof f === 'object' &&
        typeof (f as IdeFile).id === 'string' &&
        typeof (f as IdeFile).path === 'string' &&
        typeof (f as IdeFile).content === 'string',
    )
    return valid.length > 0 ? valid : null
  } catch {
    return null
  }
}

function loadSavedByok(): ByokSettings {
  const fallback: ByokSettings = { enabled: false, provider: 'openrouter', apiKey: '', customModel: '' }
  if (typeof window === 'undefined') return fallback
  try {
    const raw = window.localStorage.getItem(BYOK_STORAGE_KEY)
    if (!raw) return fallback
    const parsed = JSON.parse(raw) as Partial<ByokSettings>
    return {
      enabled: Boolean(parsed.enabled),
      provider: 'openrouter',
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : '',
      customModel: typeof parsed.customModel === 'string' ? parsed.customModel : '',
    }
  } catch {
    return fallback
  }
}

function stripFencedBlocksForSummary(markdown: string): string {
  return markdown.replace(/```[a-zA-Z0-9_+-]*\n[\s\S]*?```/g, '').trim()
}

export function CodeEditorWorkbench({ toolbarTarget, onStatusChange }: Props) {
  const [files, setFiles] = useState<IdeFile[]>(() => loadSavedWorkspace() ?? createStarterWorkspace('web-app'))
  const [openTabs, setOpenTabs] = useState<string[]>(() => {
    const initial = loadSavedWorkspace() ?? createStarterWorkspace('web-app')
    return initial.slice(0, 3).map((f) => f.id)
  })
  const [activeFileId, setActiveFileId] = useState<string>(() => {
    const initial = loadSavedWorkspace() ?? createStarterWorkspace('web-app')
    return initial[0]?.id ?? ''
  })
  const [template, setTemplate] = useState<StarterTemplateId>('web-app')

  // Layout visibility (VS Code / Antigravity defaults)
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('explorer')
  const [bottomOpen, setBottomOpen] = useState(true)
  const [bottomTab, setBottomTab] = useState<BottomTab>('terminal')
  const [previewOpen, setPreviewOpen] = useState(false)
  const [aiOpen, setAiOpen] = useState(true)
  const [darkTheme, setDarkTheme] = useState(true)
  const [wordWrap, setWordWrap] = useState(false)
  const [minimap, setMinimap] = useState(false)
  const [srcFolderOpen, setSrcFolderOpen] = useState(true)
  const [openMenu, setOpenMenu] = useState<MenuName>(null)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [paletteQuery, setPaletteQuery] = useState('')

  const [creatingFile, setCreatingFile] = useState(false)
  const [newFilePath, setNewFilePath] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [cursorPos, setCursorPos] = useState({ line: 1, col: 1 })
  const [runNonce, setRunNonce] = useState(1)
  const [diagnostics, setDiagnostics] = useState<DiagnosticItem[]>([])
  const [consoleLogs, setConsoleLogs] = useState<ConsoleEntry[]>([
    {
      id: 'boot-1',
      level: 'system',
      text: 'VS Code Monaco runtime ready · Press ⌘P for Quick Open or F1 for Command Palette.',
      time: formatClockNow(),
    },
  ])
  const [termLines, setTermLines] = useState<string[]>([
    'AIHubTools Workspace Terminal (browser sandbox). Type "help" to list commands.',
  ])
  const [termCmd, setTermCmd] = useState('')

  // AI Agent state
  const [modelPref, setModelPref] = useState<ModelPreference>('deepseek')
  const [aiServerReady, setAiServerReady] = useState<boolean | null>(null)
  const [aiPrompt, setAiPrompt] = useState('')
  const [aiLoading, setAiLoading] = useState(false)
  const [aiError, setAiError] = useState<string | null>(null)
  const [aiMessages, setAiMessages] = useState<AiMessage[]>([])
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [byok, setByok] = useState<ByokSettings>(() => loadSavedByok())

  const editorRef = useRef<MonacoEditor.IStandaloneCodeEditor | null>(null)
  const monacoRef = useRef<Parameters<BeforeMount>[0] | null>(null)
  const fileUploadRef = useRef<HTMLInputElement | null>(null)
  const aiScrollRef = useRef<HTMLDivElement | null>(null)

  const activeFile = useMemo(
    () => files.find((f) => f.id === activeFileId) ?? files[0] ?? null,
    [files, activeFileId],
  )

  const modifiedFiles = useMemo(
    () => files.filter((f) => f.content !== f.savedContent),
    [files],
  )

  const previewHtml = useMemo(
    () => buildSandboxedPreviewHtml(files, runNonce),
    [files, runNonce],
  )

  const errorCount = useMemo(() => diagnostics.filter((d) => d.severity === 'error').length, [diagnostics])
  const warningCount = useMemo(() => diagnostics.filter((d) => d.severity === 'warning').length, [diagnostics])

  useEffect(() => {
    onStatusChange(
      activeFile
        ? `${activeFile.path} · ${activeFile.language.toUpperCase()} · VS Code Monaco + AI Agent`
        : 'AI Code Editor (VS Code) ready',
    )
  }, [activeFile, onStatusChange])

  useEffect(() => {
    try {
      window.localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(files))
    } catch {}
  }, [files])

  useEffect(() => {
    try {
      window.localStorage.setItem(BYOK_STORAGE_KEY, JSON.stringify(byok))
    } catch {}
  }, [byok])

  useEffect(() => {
    let alive = true
    fetch('/api/kits/code-ai', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { serverReady?: boolean } | null) => {
        if (alive && data) setAiServerReady(Boolean(data.serverReady))
      })
      .catch(() => {
        if (alive) setAiServerReady(false)
      })
    return () => {
      alive = false
    }
  }, [])

  // Receive sandboxed preview console logs
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const data = event.data as {
        source?: string
        nonce?: string
        level?: ConsoleEntry['level']
        text?: string
      } | null
      if (!data || data.source !== 'aihub-code-preview') return
      if (data.nonce !== String(runNonce)) return
      const level = data.level && ['log', 'info', 'warn', 'error'].includes(data.level) ? data.level : 'log'
      setConsoleLogs((prev) => [
        ...prev.slice(-120),
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          level,
          text: String(data.text ?? ''),
          time: formatClockNow(),
        },
      ])
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [runNonce])

  useEffect(() => {
    if (aiScrollRef.current) {
      aiScrollRef.current.scrollTop = aiScrollRef.current.scrollHeight
    }
  }, [aiMessages, aiLoading])

  // Close menus on outside click
  useEffect(() => {
    if (!openMenu) return
    const close = () => setOpenMenu(null)
    window.addEventListener('click', close)
    return () => window.removeEventListener('click', close)
  }, [openMenu])

  const appendLog = useCallback((level: ConsoleEntry['level'], text: string) => {
    setConsoleLogs((prev) => [
      ...prev.slice(-120),
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        level,
        text,
        time: formatClockNow(),
      },
    ])
  }, [])

  // Authentic VS Code Dark Modern & Light Modern Monaco themes
  const handleBeforeMount: BeforeMount = useCallback((monaco) => {
    monacoRef.current = monaco
    monaco.editor.defineTheme('vscode-dark-modern', {
      base: 'vs-dark',
      inherit: true,
      rules: [
        { token: 'comment', foreground: '6a9955' },
        { token: 'keyword', foreground: '569cd6' },
        { token: 'keyword.control', foreground: 'c586c0' },
        { token: 'string', foreground: 'ce9178' },
        { token: 'number', foreground: 'b5cea8' },
        { token: 'type', foreground: '4ec9b0' },
        { token: 'identifier', foreground: '9cdcfe' },
        { token: 'function', foreground: 'dcdcaa' },
      ],
      colors: {
        'editor.background': '#1f1f1f',
        'editor.foreground': '#cccccc',
        'editor.lineHighlightBackground': '#282828',
        'editorCursor.foreground': '#aeafad',
        'editor.selectionBackground': '#264f78',
        'editorLineNumber.foreground': '#6e7681',
        'editorLineNumber.activeForeground': '#cccccc',
        'editorIndentGuide.background1': '#2d2d2d',
        'editorGutter.background': '#1f1f1f',
      },
    })
    monaco.editor.defineTheme('vscode-light-modern', {
      base: 'vs',
      inherit: true,
      rules: [
        { token: 'comment', foreground: '008000' },
        { token: 'keyword', foreground: '0000ff' },
        { token: 'string', foreground: 'a31515' },
        { token: 'number', foreground: '098658' },
        { token: 'type', foreground: '267f99' },
      ],
      colors: {
        'editor.background': '#ffffff',
        'editor.foreground': '#3b3b3b',
        'editor.lineHighlightBackground': '#f5f5f5',
        'editorCursor.foreground': '#000000',
        'editor.selectionBackground': '#add6ff',
        'editorLineNumber.foreground': '#6e7681',
        'editorLineNumber.activeForeground': '#171184',
      },
    })
  }, [])

  const handleEditorMount: OnMount = useCallback((editor, monaco) => {
    editorRef.current = editor
    monacoRef.current = monaco
    editor.onDidChangeCursorPosition((e) => {
      setCursorPos({ line: e.position.lineNumber, col: e.position.column })
    })
    monaco.editor.onDidChangeMarkers(() => {
      const all = monaco.editor.getModelMarkers({})
      setDiagnostics(
        all.slice(0, 40).map((m: MonacoEditor.IMarker) => ({
          file: m.resource.path.replace(/^\/+/, ''),
          line: m.startLineNumber,
          col: m.startColumn,
          severity: m.severity >= 8 ? 'error' : 'warning',
          message: m.message,
        })),
      )
    })
  }, [])

  const openFile = useCallback((id: string) => {
    setActiveFileId(id)
    setOpenTabs((prev) => (prev.includes(id) ? prev : [...prev, id]))
  }, [])

  const closeTab = useCallback(
    (id: string) => {
      setOpenTabs((prev) => {
        const next = prev.filter((item) => item !== id)
        if (activeFileId === id) {
          const fallback = next[next.length - 1] ?? files.find((f) => f.id !== id)?.id ?? ''
          setActiveFileId(fallback)
        }
        return next
      })
    },
    [activeFileId, files],
  )

  const updateActiveContent = useCallback(
    (nextValue: string | undefined) => {
      if (!activeFile || nextValue === undefined) return
      setFiles((prev) => prev.map((f) => (f.id === activeFile.id ? { ...f, content: nextValue } : f)))
    },
    [activeFile],
  )

  const updateActiveLanguage = useCallback(
    (language: string) => {
      if (!activeFile) return
      setFiles((prev) => prev.map((f) => (f.id === activeFile.id ? { ...f, language } : f)))
    },
    [activeFile],
  )

  const handleSave = useCallback(() => {
    setFiles((prev) => prev.map((f) => ({ ...f, savedContent: f.content })))
    appendLog('system', `Saved ${files.length} workspace file(s).`)
  }, [appendLog, files.length])

  const togglePreview = useCallback(() => {
    setPreviewOpen((prev) => {
      const next = !prev
      if (next && typeof window !== 'undefined' && window.innerWidth < 1520) {
        setSidebarOpen(false)
      }
      return next
    })
  }, [])

  const handleRun = useCallback(() => {
    setPreviewOpen(true)
    if (typeof window !== 'undefined' && window.innerWidth < 1520) {
      setSidebarOpen(false)
    }
    setBottomOpen(true)
    setBottomTab('console')
    setRunNonce((n) => n + 1)
    appendLog('system', `Running preview & JS runtime (${activeFile?.path ?? 'workspace'})…`)
  }, [activeFile?.path, appendLog])

  const handleFormat = useCallback(() => {
    const action = editorRef.current?.getAction('editor.action.formatDocument')
    if (action) {
      void action.run()
      appendLog('info', `Formatted ${activeFile?.path ?? 'active file'}.`)
    }
  }, [activeFile?.path, appendLog])

  const handleCreateFile = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault()
      const clean = newFilePath.trim().replace(/^\/+/, '')
      if (!clean) return
      const existing = files.find((f) => f.path.toLowerCase() === clean.toLowerCase())
      if (existing) {
        openFile(existing.id)
        setCreatingFile(false)
        setNewFilePath('')
        return
      }
      const created: IdeFile = {
        id: `file-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        path: clean,
        language: detectLanguageFromPath(clean),
        content: '',
        savedContent: '',
      }
      setFiles((prev) => [...prev, created])
      openFile(created.id)
      setCreatingFile(false)
      setNewFilePath('')
    },
    [files, newFilePath, openFile],
  )

  const handleDeleteFile = useCallback(
    (id: string) => {
      if (files.length <= 1) return
      setFiles((prev) => prev.filter((f) => f.id !== id))
      setOpenTabs((prev) => prev.filter((item) => item !== id))
      if (activeFileId === id) {
        const next = files.find((f) => f.id !== id)
        if (next) setActiveFileId(next.id)
      }
    },
    [activeFileId, files],
  )

  const handleUploadFiles = useCallback(
    async (fileList: FileList | null) => {
      if (!fileList || fileList.length === 0) return
      const added: IdeFile[] = []
      for (const file of Array.from(fileList).slice(0, 15)) {
        const text = await file.text()
        added.push({
          id: `upload-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          path: file.name,
          language: detectLanguageFromPath(file.name),
          content: text.slice(0, 200_000),
          savedContent: text.slice(0, 200_000),
        })
      }
      if (added.length > 0) {
        setFiles((prev) => [...prev, ...added])
        const first = added[0]
        if (first) openFile(first.id)
      }
    },
    [openFile],
  )

  const handleTemplateSwitch = useCallback(
    (nextTemplate: StarterTemplateId) => {
      const nextFiles = createStarterWorkspace(nextTemplate)
      setTemplate(nextTemplate)
      setFiles(nextFiles)
      setOpenTabs(nextFiles.slice(0, 3).map((f) => f.id))
      setActiveFileId(nextFiles[0]?.id ?? '')
      setPreviewOpen(false)
      setRunNonce((n) => n + 1)
      appendLog('system', `Switched workspace template → ${nextTemplate}`)
    },
    [appendLog],
  )

  const handleExportZip = useCallback(() => {
    const blob = exportWorkspaceZip(files)
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `aihubtools-vscode-${template}.zip`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }, [files, template])

  // Keyboard shortcuts (⌘S, ⌘P, ⌘B, ⌘J, ⌘Enter)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        handleSave()
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'p') {
        e.preventDefault()
        setPaletteOpen((v) => !v)
        setPaletteQuery('')
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault()
        setSidebarOpen((v) => !v)
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'j') {
        e.preventDefault()
        setBottomOpen((v) => !v)
      } else if (e.key === 'Escape' && paletteOpen) {
        setPaletteOpen(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [handleSave, paletteOpen])

  // Interactive browser terminal command handler
  const runTerminalCommand = (raw: string) => {
    const cmd = raw.trim()
    if (!cmd) return
    const [head, ...rest] = cmd.split(/\s+/)
    const arg = rest.join(' ')
    const pushOut = (...lines: string[]) =>
      setTermLines((prev) => [...prev.slice(-120), `$ ${cmd}`, ...lines])

    if (head === 'clear') {
      setTermLines([])
    } else if (head === 'help') {
      pushOut(
        'Available commands: ls, cat <file>, touch <file>, rm <file>, run, save, zip, theme, clear',
      )
    } else if (head === 'ls') {
      pushOut(files.map((f) => f.path).join('   '))
    } else if (head === 'cat') {
      const target = files.find((f) => f.path === arg || f.path.endsWith(`/${arg}`))
      pushOut(target ? target.content.slice(0, 600) : `cat: ${arg || '(missing file)'}: No such file`)
    } else if (head === 'touch') {
      if (!arg) {
        pushOut('Usage: touch src/example.ts')
      } else {
        const created: IdeFile = {
          id: `term-${Date.now()}`,
          path: arg.replace(/^\/+/, ''),
          language: detectLanguageFromPath(arg),
          content: '',
          savedContent: '',
        }
        setFiles((prev) => [...prev, created])
        openFile(created.id)
        pushOut(`Created ${created.path}`)
      }
    } else if (head === 'rm') {
      const target = files.find((f) => f.path === arg)
      if (!target) pushOut(`rm: ${arg}: No such file`)
      else if (files.length <= 1) pushOut('Cannot remove the last file in workspace.')
      else {
        handleDeleteFile(target.id)
        pushOut(`Removed ${target.path}`)
      }
    } else if (head === 'run') {
      handleRun()
      pushOut('Launched sandboxed live preview & JS runtime.')
    } else if (head === 'save') {
      handleSave()
      pushOut('Workspace saved locally.')
    } else if (head === 'zip') {
      handleExportZip()
      pushOut('Exported project ZIP archive.')
    } else if (head === 'theme') {
      setDarkTheme((v) => !v)
      pushOut(`Switched to ${darkTheme ? 'Light' : 'Dark'} Modern theme.`)
    } else {
      pushOut(`bash: ${head}: command not found (type "help")`)
    }
    setTermCmd('')
  }

  // Group files into src/ folder + root files for realistic VS Code Explorer tree
  const { srcFiles, rootFiles } = useMemo(() => {
    const src: IdeFile[] = []
    const root: IdeFile[] = []
    for (const f of files) {
      if (f.path.startsWith('src/')) src.push(f)
      else root.push(f)
    }
    return { srcFiles: src, rootFiles: root }
  }, [files])

  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (q.length < 2) return []
    const hits: Array<{ fileId: string; path: string; line: number; snippet: string }> = []
    for (const f of files) {
      const lines = f.content.split('\n')
      for (let i = 0; i < lines.length; i++) {
        const lineText = lines[i] ?? ''
        if (lineText.toLowerCase().includes(q)) {
          hits.push({ fileId: f.id, path: f.path, line: i + 1, snippet: lineText.trim() })
          if (hits.length >= 60) return hits
        }
      }
    }
    return hits
  }, [files, searchQuery])

  const jumpToLine = useCallback(
    (fileId: string, line: number) => {
      openFile(fileId)
      setTimeout(() => {
        editorRef.current?.revealLineInCenter(line)
        editorRef.current?.setPosition({ lineNumber: line, column: 1 })
        editorRef.current?.focus()
      }, 60)
    },
    [openFile],
  )

  const applyCodeToFile = useCallback(
    (block: AiCodeBlock, mode: 'replace' | 'insert') => {
      if (!activeFile) return
      const editor = editorRef.current
      if (editor) {
        const model = editor.getModel()
        if (model) {
          if (mode === 'replace') {
            editor.executeEdits('ai-agent', [
              { range: model.getFullModelRange(), text: block.code, forceMoveMarkers: true },
            ])
          } else {
            const sel = editor.getSelection()
            if (sel) {
              editor.executeEdits('ai-agent', [
                { range: sel, text: block.code, forceMoveMarkers: true },
              ])
            }
          }
          editor.pushUndoStop()
          editor.focus()
          appendLog('system', `Applied AI code to ${activeFile.path} (⌘Z to undo).`)
          return
        }
      }
      updateActiveContent(mode === 'replace' ? block.code : `${activeFile.content}\n\n${block.code}`)
    },
    [activeFile, appendLog, updateActiveContent],
  )

  const sendAiRequest = useCallback(
    async (action: CodeAiAction, overridePrompt?: string) => {
      if (aiLoading) return
      const file = activeFile
      if (!file) return

      const promptText = (overridePrompt ?? aiPrompt).trim()
      if ((action === 'chat' || action === 'generate') && promptText.length < 2) {
        setAiError('Type an instruction or click a quick action.')
        return
      }

      const selection = editorRef.current
        ? (() => {
            const sel = editorRef.current?.getSelection()
            const model = editorRef.current?.getModel()
            return sel && model && !sel.isEmpty() ? model.getValueInRange(sel) : ''
          })()
        : ''

      const userBubbleText =
        action === 'chat'
          ? promptText
          : `${action[0]?.toUpperCase()}${action.slice(1)} ${file.path}${selection ? ' (selection)' : ''}${promptText ? ` — ${promptText}` : ''}`

      setAiMessages((prev) => [
        ...prev,
        { id: `u-${Date.now()}`, role: 'user', content: userBubbleText, time: formatClockNow() },
      ])
      setAiPrompt('')
      setAiError(null)
      setAiLoading(true)
      setAiOpen(true)

      try {
        if (byok.enabled && byok.apiKey.trim()) {
          const orModel =
            byok.customModel.trim() ||
            (modelPref === 'glm'
              ? 'z-ai/glm-4.5-air:free'
              : modelPref === 'auto'
                ? 'openrouter/free'
                : 'deepseek/deepseek-r1:free')
          const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${byok.apiKey.trim()}`,
              'HTTP-Referer': window.location.origin,
              'X-Title': 'AIHubTools VS Code Studio',
            },
            body: JSON.stringify({
              model: orModel,
              temperature: 0.2,
              max_tokens: 2048,
              messages: [
                {
                  role: 'system',
                  content:
                    'You are a concise VS Code AI coding agent. Include complete updated code inside a single fenced markdown block when proposing edits.',
                },
                {
                  role: 'user',
                  content: `File: ${file.path} (${file.language})\n${selection ? `Selection:\n\`\`\`${file.language}\n${selection}\n\`\`\`\n` : ''}\nFull file:\n\`\`\`${file.language}\n${file.content.slice(0, 20000)}\n\`\`\`\n\nTask: ${promptText || action}`,
                },
              ],
            }),
          })
          if (!res.ok) {
            const errTxt = (await res.text().catch(() => '')).slice(0, 180)
            throw new Error(`OpenRouter BYOK error (${res.status}): ${errTxt || 'Check API key'}`)
          }
          const data = (await res.json()) as { model?: string; choices?: Array<{ message?: { content?: string } }> }
          const reply = (data.choices?.[0]?.message?.content ?? '').replace(/<think>[\s\S]*?<\/think>\s*/gi, '').trim()
          if (!reply) throw new Error('Empty response from OpenRouter.')
          setAiMessages((prev) => [
            ...prev,
            {
              id: `a-${Date.now()}`,
              role: 'assistant',
              content: reply,
              codeBlock: extractCodeBlockClient(reply),
              modelLabel: (data.model || orModel).split('/').pop() || orModel,
              provider: 'OpenRouter BYOK',
              time: formatClockNow(),
            },
          ])
          return
        }

        const res = await fetch('/api/kits/code-ai', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action,
            modelPreference: modelPref,
            prompt: promptText,
            filename: file.path,
            language: file.language,
            code: file.content,
            selection,
            history: aiMessages.slice(-4).map((m) => ({ role: m.role, content: m.content.slice(0, 3000) })),
          }),
        })
        const data = (await res.json().catch(() => ({}))) as {
          reply?: string
          codeBlock?: AiCodeBlock | null
          modelLabel?: string
          provider?: string
          error?: string
        }
        if (!res.ok || !data.reply) {
          throw new Error(data.error || `Code AI request failed (${res.status}).`)
        }
        setAiMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            content: data.reply ?? '',
            codeBlock: data.codeBlock ?? extractCodeBlockClient(data.reply ?? ''),
            modelLabel: data.modelLabel || modelPref.toUpperCase(),
            provider: data.provider || 'NVIDIA NIM (Free)',
            time: formatClockNow(),
          },
        ])
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unable to reach AI Agent.'
        setAiError(message)
      } finally {
        setAiLoading(false)
      }
    },
    [activeFile, aiLoading, aiMessages, aiPrompt, byok, modelPref],
  )

  const handleCopyBlock = useCallback((id: string, code: string) => {
    void navigator.clipboard?.writeText(code)
    setCopiedId(id)
    setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1500)
  }, [])

  // Minimal unobtrusive header portal controls
  const portalToolbar = toolbarTarget
    ? createPortal(
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleRun}
            className={`${styles.portalBtn} ${styles.portalBtnPrimary}`}
            title="Run Live Preview"
          >
            <Play size={12} />
            <span>Run</span>
          </button>
          <button
            type="button"
            onClick={handleExportZip}
            className={styles.portalBtn}
            title="Download workspace ZIP"
          >
            <Download size={12} />
            <span>Export ZIP</span>
          </button>
        </div>,
        toolbarTarget,
      )
    : null

  const paletteItems = useMemo(() => {
    const q = paletteQuery.trim().toLowerCase()
    const fileItems = files.map((f) => ({
      id: `open-${f.id}`,
      label: f.path,
      meta: f.language,
      run: () => openFile(f.id),
    }))
    const commands = [
      { id: 'cmd-run', label: '> Run Live Preview & Console', meta: 'Command', run: handleRun },
      { id: 'cmd-format', label: '> Format Active Document', meta: 'Command', run: handleFormat },
      { id: 'cmd-theme', label: `> Switch to ${darkTheme ? 'Light' : 'Dark'} Modern Theme`, meta: 'Theme', run: () => setDarkTheme((v) => !v) },
      { id: 'cmd-zip', label: '> Export Workspace as ZIP', meta: 'Export', run: handleExportZip },
      { id: 'tpl-web', label: '> Load Template: Web App (HTML/CSS/JS)', meta: 'Template', run: () => handleTemplateSwitch('web-app') },
      { id: 'tpl-ts', label: '> Load Template: TypeScript Service', meta: 'Template', run: () => handleTemplateSwitch('typescript-api') },
      { id: 'tpl-py', label: '> Load Template: Python Pipeline', meta: 'Template', run: () => handleTemplateSwitch('python-ml') },
    ]
    return [...fileItems, ...commands].filter((item) => !q || item.label.toLowerCase().includes(q))
  }, [darkTheme, files, handleExportZip, handleFormat, handleRun, handleTemplateSwitch, openFile, paletteQuery])

  return (
    <div className={`${styles.shell} ${darkTheme ? '' : styles.shellLight}`}>
      {portalToolbar}
      <input
        ref={fileUploadRef}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          void handleUploadFiles(e.target.files)
          e.target.value = ''
        }}
      />

      {/* 1. Authentic VS Code / Antigravity Title Bar */}
      <div className={styles.titleBar}>
        <div className={styles.titleLeft} onClick={(e) => e.stopPropagation()}>
          <span className={styles.vscMark} title="AIHubTools VS Code">
            <Code2 size={16} />
          </span>

          {/* File Menu */}
          <div className={styles.menuWrap}>
            <button
              type="button"
              className={`${styles.menuBtn} ${openMenu === 'file' ? styles.menuBtnOpen : ''}`}
              onClick={() => setOpenMenu((m) => (m === 'file' ? null : 'file'))}
            >
              File
            </button>
            {openMenu === 'file' && (
              <div className={styles.menuDropdown}>
                <button
                  type="button"
                  className={styles.menuItem}
                  onClick={() => {
                    setSidebarTab('explorer')
                    setSidebarOpen(true)
                    setCreatingFile(true)
                    setOpenMenu(null)
                  }}
                >
                  <span>New File…</span>
                  <span className={styles.menuShortcut}>⌥N</span>
                </button>
                <button
                  type="button"
                  className={styles.menuItem}
                  onClick={() => {
                    fileUploadRef.current?.click()
                    setOpenMenu(null)
                  }}
                >
                  <span>Open Local File…</span>
                </button>
                <div className={styles.menuSep} />
                <button
                  type="button"
                  className={styles.menuItem}
                  onClick={() => {
                    handleSave()
                    setOpenMenu(null)
                  }}
                >
                  <span>Save All</span>
                  <span className={styles.menuShortcut}>⌘S</span>
                </button>
                <button
                  type="button"
                  className={styles.menuItem}
                  onClick={() => {
                    handleExportZip()
                    setOpenMenu(null)
                  }}
                >
                  <span>Export Project (.zip)</span>
                </button>
              </div>
            )}
          </div>

          {/* Edit Menu */}
          <div className={styles.menuWrap}>
            <button
              type="button"
              className={`${styles.menuBtn} ${openMenu === 'edit' ? styles.menuBtnOpen : ''}`}
              onClick={() => setOpenMenu((m) => (m === 'edit' ? null : 'edit'))}
            >
              Edit
            </button>
            {openMenu === 'edit' && (
              <div className={styles.menuDropdown}>
                <button
                  type="button"
                  className={styles.menuItem}
                  onClick={() => {
                    handleFormat()
                    setOpenMenu(null)
                  }}
                >
                  <span>Format Document</span>
                  <span className={styles.menuShortcut}>⇧⌥F</span>
                </button>
                <button
                  type="button"
                  className={styles.menuItem}
                  onClick={() => {
                    editorRef.current?.trigger('menu', 'actions.find', null)
                    setOpenMenu(null)
                  }}
                >
                  <span>Find in File</span>
                  <span className={styles.menuShortcut}>⌘F</span>
                </button>
                <button
                  type="button"
                  className={styles.menuItem}
                  onClick={() => {
                    setSidebarTab('search')
                    setSidebarOpen(true)
                    setOpenMenu(null)
                  }}
                >
                  <span>Find in Files</span>
                  <span className={styles.menuShortcut}>⇧⌘F</span>
                </button>
              </div>
            )}
          </div>

          {/* View Menu */}
          <div className={styles.menuWrap}>
            <button
              type="button"
              className={`${styles.menuBtn} ${openMenu === 'view' ? styles.menuBtnOpen : ''}`}
              onClick={() => setOpenMenu((m) => (m === 'view' ? null : 'view'))}
            >
              View
            </button>
            {openMenu === 'view' && (
              <div className={styles.menuDropdown}>
                <button
                  type="button"
                  className={styles.menuItem}
                  onClick={() => {
                    setPaletteOpen(true)
                    setOpenMenu(null)
                  }}
                >
                  <span>Command Palette…</span>
                  <span className={styles.menuShortcut}>⌘P</span>
                </button>
                <div className={styles.menuSep} />
                <button
                  type="button"
                  className={styles.menuItem}
                  onClick={() => {
                    setWordWrap((v) => !v)
                    setOpenMenu(null)
                  }}
                >
                  <span>{wordWrap ? '✓ ' : ''}Word Wrap</span>
                </button>
                <button
                  type="button"
                  className={styles.menuItem}
                  onClick={() => {
                    setMinimap((v) => !v)
                    setOpenMenu(null)
                  }}
                >
                  <span>{minimap ? '✓ ' : ''}Minimap</span>
                </button>
                <button
                  type="button"
                  className={styles.menuItem}
                  onClick={() => {
                    setDarkTheme((v) => !v)
                    setOpenMenu(null)
                  }}
                >
                  <span>Theme: {darkTheme ? 'Light Modern' : 'Dark Modern'}</span>
                </button>
              </div>
            )}
          </div>

          {/* Run Menu */}
          <div className={styles.menuWrap}>
            <button
              type="button"
              className={`${styles.menuBtn} ${openMenu === 'run' ? styles.menuBtnOpen : ''}`}
              onClick={() => setOpenMenu((m) => (m === 'run' ? null : 'run'))}
            >
              Run
            </button>
            {openMenu === 'run' && (
              <div className={styles.menuDropdown}>
                <button
                  type="button"
                  className={styles.menuItem}
                  onClick={() => {
                    handleRun()
                    setOpenMenu(null)
                  }}
                >
                  <span>Run Live Preview</span>
                  <span className={styles.menuShortcut}>F5</span>
                </button>
                <button
                  type="button"
                  className={styles.menuItem}
                  onClick={() => {
                    setBottomOpen(true)
                    setBottomTab('terminal')
                    setOpenMenu(null)
                  }}
                >
                  <span>Open Terminal</span>
                  <span className={styles.menuShortcut}>⌘J</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Center Command Search Pill (⌘P) */}
        <button
          type="button"
          className={styles.commandCenter}
          onClick={() => {
            setPaletteOpen(true)
            setPaletteQuery('')
          }}
        >
          <Search size={12} />
          <span>aihubtools-workspace</span>
          <span className={styles.commandKbd}>⌘P</span>
        </button>

        {/* Right Window Layout Controls */}
        <div className={styles.titleRight}>
          <button
            type="button"
            className={`${styles.layoutToggleBtn} ${sidebarOpen ? styles.layoutToggleBtnActive : ''}`}
            title="Toggle Primary Side Bar (⌘B)"
            aria-label="Toggle Primary Side Bar"
            onClick={() => setSidebarOpen((v) => !v)}
          >
            <PanelLeft size={15} />
          </button>
          <button
            type="button"
            className={`${styles.layoutToggleBtn} ${bottomOpen ? styles.layoutToggleBtnActive : ''}`}
            title="Toggle Panel (⌘J)"
            aria-label="Toggle Bottom Panel"
            onClick={() => setBottomOpen((v) => !v)}
          >
            <PanelBottom size={15} />
          </button>
          <button
            type="button"
            className={`${styles.layoutToggleBtn} ${previewOpen ? styles.layoutToggleBtnActive : ''}`}
            title="Toggle Live Split Preview"
            aria-label="Toggle Split Preview"
            onClick={togglePreview}
          >
            <Columns2 size={15} />
          </button>
          <button
            type="button"
            className={`${styles.layoutToggleBtn} ${aiOpen ? styles.layoutToggleBtnActive : ''}`}
            title="Toggle AI Agent Sidebar"
            aria-label="Toggle AI Agent Sidebar"
            onClick={() => setAiOpen((v) => !v)}
          >
            <PanelRight size={15} />
          </button>
          <button
            type="button"
            className={styles.layoutToggleBtn}
            title="Switch Dark / Light Modern Theme"
            aria-label="Switch Theme"
            onClick={() => setDarkTheme((v) => !v)}
          >
            {darkTheme ? <Sun size={14} /> : <Moon size={14} />}
          </button>
        </div>
      </div>

      {/* Quick Open Command Palette Overlay (⌘P) */}
      {paletteOpen && (
        <div className={styles.paletteOverlay} onClick={() => setPaletteOpen(false)}>
          <div className={styles.paletteModal} onClick={(e) => e.stopPropagation()}>
            <input
              autoFocus
              type="text"
              value={paletteQuery}
              onChange={(e) => setPaletteQuery(e.target.value)}
              placeholder="Search files by name or run a command…"
              className={styles.paletteInput}
            />
            <div className={styles.paletteList}>
              {paletteItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={styles.paletteRow}
                  onClick={() => {
                    item.run()
                    setPaletteOpen(false)
                  }}
                >
                  <span>{item.label}</span>
                  <span style={{ opacity: 0.65, fontSize: 11 }}>{item.meta}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 2. Main IDE Body */}
      <div className={styles.ideBody}>
        {/* Activity Bar */}
        <aside className={styles.activityBar} aria-label="Activity Bar">
          <div className={styles.activityGroup}>
            <button
              type="button"
              title="Explorer"
              aria-label="Explorer"
              className={`${styles.activityBtn} ${sidebarOpen && sidebarTab === 'explorer' ? styles.activityBtnActive : ''}`}
              onClick={() => {
                if (sidebarOpen && sidebarTab === 'explorer') setSidebarOpen(false)
                else {
                  setSidebarTab('explorer')
                  setSidebarOpen(true)
                }
              }}
            >
              <Files size={20} strokeWidth={1.6} />
            </button>
            <button
              type="button"
              title="Search"
              aria-label="Search"
              className={`${styles.activityBtn} ${sidebarOpen && sidebarTab === 'search' ? styles.activityBtnActive : ''}`}
              onClick={() => {
                if (sidebarOpen && sidebarTab === 'search') setSidebarOpen(false)
                else {
                  setSidebarTab('search')
                  setSidebarOpen(true)
                }
              }}
            >
              <Search size={20} strokeWidth={1.6} />
            </button>
            <button
              type="button"
              title="Source Control"
              aria-label="Source Control"
              className={`${styles.activityBtn} ${sidebarOpen && sidebarTab === 'scm' ? styles.activityBtnActive : ''}`}
              onClick={() => {
                if (sidebarOpen && sidebarTab === 'scm') setSidebarOpen(false)
                else {
                  setSidebarTab('scm')
                  setSidebarOpen(true)
                }
              }}
            >
              <GitBranch size={20} strokeWidth={1.6} />
              {modifiedFiles.length > 0 && <span className={styles.activityBadge}>{modifiedFiles.length}</span>}
            </button>
            <button
              type="button"
              title="Starter Templates"
              aria-label="Templates"
              className={`${styles.activityBtn} ${sidebarOpen && sidebarTab === 'templates' ? styles.activityBtnActive : ''}`}
              onClick={() => {
                if (sidebarOpen && sidebarTab === 'templates') setSidebarOpen(false)
                else {
                  setSidebarTab('templates')
                  setSidebarOpen(true)
                }
              }}
            >
              <Blocks size={20} strokeWidth={1.6} />
            </button>
          </div>

          <div className={styles.activityGroup}>
            <button
              type="button"
              title="Settings & API Key"
              aria-label="Settings"
              className={`${styles.activityBtn} ${sidebarOpen && sidebarTab === 'settings' ? styles.activityBtnActive : ''}`}
              onClick={() => {
                if (sidebarOpen && sidebarTab === 'settings') setSidebarOpen(false)
                else {
                  setSidebarTab('settings')
                  setSidebarOpen(true)
                }
              }}
            >
              <Settings size={20} strokeWidth={1.6} />
            </button>
          </div>
        </aside>

        {/* Primary Left Sidebar */}
        {sidebarOpen && (
          <aside className={styles.sidebar} aria-label="Primary Sidebar">
            {sidebarTab === 'explorer' && (
              <>
                <div className={styles.sidebarHeader}>
                  <span>Explorer</span>
                </div>
                <div className={styles.sectionBar}>
                  <span className="flex items-center gap-1 truncate">
                    <ChevronDown size={13} />
                    AIHUBTOOLS-WORKSPACE
                  </span>
                  <div className={styles.sectionActions}>
                    <button
                      type="button"
                      className={styles.iconSmBtn}
                      title="New File"
                      aria-label="New File"
                      onClick={() => setCreatingFile((v) => !v)}
                    >
                      <FilePlus2 size={13} />
                    </button>
                    <button
                      type="button"
                      className={styles.iconSmBtn}
                      title="Import Local Files"
                      aria-label="Import Local Files"
                      onClick={() => fileUploadRef.current?.click()}
                    >
                      <Upload size={13} />
                    </button>
                    <button
                      type="button"
                      className={styles.iconSmBtn}
                      title="Reset Workspace"
                      aria-label="Reset Workspace"
                      onClick={() => handleTemplateSwitch(template)}
                    >
                      <RotateCcw size={12} />
                    </button>
                  </div>
                </div>
                <div className={styles.sidebarScroll}>
                  {creatingFile && (
                    <form onSubmit={handleCreateFile} className="flex gap-1 px-2 py-1.5">
                      <input
                        autoFocus
                        type="text"
                        placeholder="src/module.ts"
                        value={newFilePath}
                        onChange={(e) => setNewFilePath(e.target.value)}
                        className={styles.sidebarInput}
                      />
                    </form>
                  )}

                  {srcFiles.length > 0 && (
                    <>
                      <button
                        type="button"
                        className={styles.folderRow}
                        onClick={() => setSrcFolderOpen((v) => !v)}
                      >
                        {srcFolderOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                        <span>src</span>
                      </button>
                      {srcFolderOpen &&
                        srcFiles.map((file) => {
                          const badge = fileBadgeText(file.path)
                          const isDirty = file.content !== file.savedContent
                          const isActive = activeFile?.id === file.id
                          return (
                            <div
                              key={file.id}
                              role="button"
                              tabIndex={0}
                              onClick={() => openFile(file.id)}
                              onKeyDown={(e) => e.key === 'Enter' && openFile(file.id)}
                              className={`${styles.fileRow} ${styles.fileRowNested} ${isActive ? styles.fileRowActive : ''}`}
                            >
                              <span className={styles.fileExtGlyph} style={{ color: badge.color }}>
                                {badge.text}
                              </span>
                              <span className={styles.fileName}>{file.path.replace(/^src\//, '')}</span>
                              {isDirty && <span className={styles.gitM}>M</span>}
                              {files.length > 1 && (
                                <button
                                  type="button"
                                  className={styles.fileDeleteBtn}
                                  aria-label={`Delete ${file.path}`}
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    handleDeleteFile(file.id)
                                  }}
                                >
                                  <Trash2 size={11} />
                                </button>
                              )}
                            </div>
                          )
                        })}
                    </>
                  )}

                  {rootFiles.map((file) => {
                    const badge = fileBadgeText(file.path)
                    const isDirty = file.content !== file.savedContent
                    const isActive = activeFile?.id === file.id
                    return (
                      <div
                        key={file.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => openFile(file.id)}
                        onKeyDown={(e) => e.key === 'Enter' && openFile(file.id)}
                        className={`${styles.fileRow} ${isActive ? styles.fileRowActive : ''}`}
                      >
                        <span className={styles.fileExtGlyph} style={{ color: badge.color }}>
                          {badge.text}
                        </span>
                        <span className={styles.fileName}>{file.path}</span>
                        {isDirty && <span className={styles.gitM}>M</span>}
                        {files.length > 1 && (
                          <button
                            type="button"
                            className={styles.fileDeleteBtn}
                            aria-label={`Delete ${file.path}`}
                            onClick={(e) => {
                              e.stopPropagation()
                              handleDeleteFile(file.id)
                            }}
                          >
                            <Trash2 size={11} />
                          </button>
                        )}
                      </div>
                    )
                  })}
                </div>
              </>
            )}

            {sidebarTab === 'search' && (
              <>
                <div className={styles.sidebarHeader}>
                  <span>Search</span>
                </div>
                <div className={styles.sidebarPad}>
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search across files…"
                    className={styles.sidebarInput}
                  />
                  {searchMatches.map((hit, idx) => (
                    <button
                      key={`${hit.fileId}-${hit.line}-${idx}`}
                      type="button"
                      className="flex flex-col rounded px-2 py-1 text-left hover:bg-white/5"
                      onClick={() => jumpToLine(hit.fileId, hit.line)}
                    >
                      <span style={{ fontSize: 11, color: '#3794ff', fontWeight: 600 }}>
                        {hit.path}:{hit.line}
                      </span>
                      <span className="truncate font-mono text-[11px] opacity-75">{hit.snippet}</span>
                    </button>
                  ))}
                </div>
              </>
            )}

            {sidebarTab === 'scm' && (
              <>
                <div className={styles.sidebarHeader}>
                  <span>Source Control</span>
                </div>
                <div className={styles.sidebarPad}>
                  <p className="text-[11.5px] opacity-75">
                    {modifiedFiles.length === 0
                      ? 'Working tree clean (all files saved locally).'
                      : `${modifiedFiles.length} unsaved file(s):`}
                  </p>
                  {modifiedFiles.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      className={styles.fileRow}
                      onClick={() => openFile(f.id)}
                    >
                      <span className={styles.fileName}>{f.path}</span>
                      <span className={styles.gitM}>M</span>
                    </button>
                  ))}
                  {modifiedFiles.length > 0 && (
                    <button type="button" className={styles.applyBtn} onClick={handleSave}>
                      Save Checkpoint (⌘S)
                    </button>
                  )}
                </div>
              </>
            )}

            {sidebarTab === 'templates' && (
              <>
                <div className={styles.sidebarHeader}>
                  <span>Starter Templates</span>
                </div>
                <div className={styles.sidebarPad}>
                  {(
                    [
                      ['web-app', 'Web App Starter', 'HTML · CSS · Interactive JS + Live Preview'],
                      ['typescript-api', 'TypeScript Service', 'Typed registry, unit tests & package.json'],
                      ['python-ml', 'Python Pipeline', 'Dataclasses, ranking pipeline & README'],
                    ] as [StarterTemplateId, string, string][]
                  ).map(([id, title, desc]) => (
                    <button
                      key={id}
                      type="button"
                      className={`${styles.templateCard} ${template === id ? styles.templateCardActive : ''}`}
                      onClick={() => handleTemplateSwitch(id)}
                    >
                      <strong className="text-xs">{title}</strong>
                      <span className="text-[11px] opacity-70">{desc}</span>
                    </button>
                  ))}
                </div>
              </>
            )}

            {sidebarTab === 'settings' && (
              <>
                <div className={styles.sidebarHeader}>
                  <span>Settings</span>
                </div>
                <div className={styles.sidebarPad}>
                  <label className="flex items-center justify-between text-xs">
                    <span>Word Wrap</span>
                    <input type="checkbox" checked={wordWrap} onChange={(e) => setWordWrap(e.target.checked)} />
                  </label>
                  <label className="flex items-center justify-between text-xs">
                    <span>Minimap</span>
                    <input type="checkbox" checked={minimap} onChange={(e) => setMinimap(e.target.checked)} />
                  </label>
                  <div className={styles.menuSep} />
                  <div className="text-xs font-semibold">AI Agent Provider</div>
                  <p className="text-[11px] opacity-70">
                    Uses AIHubTools free <strong>NVIDIA NIM</strong> gateway (DeepSeek / GLM) by default. Optionally
                    connect your own OpenRouter key below:
                  </p>
                  <label className="flex items-center justify-between text-xs">
                    <span>Use OpenRouter BYOK</span>
                    <input
                      type="checkbox"
                      checked={byok.enabled}
                      onChange={(e) => setByok((p) => ({ ...p, enabled: e.target.checked }))}
                    />
                  </label>
                  {byok.enabled && (
                    <>
                      <input
                        type="password"
                        autoComplete="off"
                        placeholder="sk-or-v1-..."
                        value={byok.apiKey}
                        onChange={(e) => setByok((p) => ({ ...p, apiKey: e.target.value }))}
                        className={styles.sidebarInput}
                      />
                      <input
                        type="text"
                        placeholder="deepseek/deepseek-r1:free"
                        value={byok.customModel}
                        onChange={(e) => setByok((p) => ({ ...p, customModel: e.target.value }))}
                        className={styles.sidebarInput}
                      />
                    </>
                  )}
                </div>
              </>
            )}
          </aside>
        )}

        {/* 3. Center Editor + Preview + Bottom Panel */}
        <div className={styles.centerColumn}>
          <div className={styles.tabBarRow}>
            <div className={styles.tabStrip} role="tablist" aria-label="Editor tabs">
              {openTabs.map((tabId) => {
                const file = files.find((f) => f.id === tabId)
                if (!file) return null
                const badge = fileBadgeText(file.path)
                const isActive = activeFile?.id === file.id
                const isDirty = file.content !== file.savedContent
                return (
                  <div
                    key={file.id}
                    role="tab"
                    aria-selected={isActive}
                    tabIndex={0}
                    onClick={() => setActiveFileId(file.id)}
                    onKeyDown={(e) => e.key === 'Enter' && setActiveFileId(file.id)}
                    className={`${styles.tab} ${isActive ? styles.tabActive : ''}`}
                  >
                    <span className={styles.fileExtGlyph} style={{ color: badge.color }}>
                      {badge.text}
                    </span>
                    <span>{file.path.split('/').pop()}</span>
                    {isDirty && <span className={styles.tabDirtyDot} />}
                    {openTabs.length > 1 && (
                      <button
                        type="button"
                        className={styles.tabClose}
                        aria-label={`Close ${file.path}`}
                        onClick={(e) => {
                          e.stopPropagation()
                          closeTab(file.id)
                        }}
                      >
                        <X size={12} />
                      </button>
                    )}
                  </div>
                )
              })}
            </div>

            <div className={styles.editorTabActions}>
              <button type="button" className={styles.iconSmBtn} title="Run Preview" onClick={handleRun}>
                <Play size={13} />
              </button>
              <button type="button" className={styles.iconSmBtn} title="Format Document" onClick={handleFormat}>
                <Wand2 size={13} />
              </button>
              <button type="button" className={styles.iconSmBtn} title="Split Live Preview" onClick={togglePreview}>
                <Columns2 size={13} />
              </button>
            </div>
          </div>

          {activeFile && (
            <div className={styles.breadcrumbBar}>
              <span>{activeFile.path.replaceAll('/', '  ›  ')}</span>
              <span style={{ opacity: 0.65 }}>F1 Command Palette · ⌘P Quick Open</span>
            </div>
          )}

          <div className={styles.editorSplit}>
            <div className={styles.monacoPane}>
              {activeFile && (
                <Editor
                  path={activeFile.path}
                  language={activeFile.language}
                  value={activeFile.content}
                  theme={darkTheme ? 'vscode-dark-modern' : 'vscode-light-modern'}
                  beforeMount={handleBeforeMount}
                  onMount={handleEditorMount}
                  onChange={updateActiveContent}
                  loading={
                    <div className="flex h-full items-center justify-center text-xs opacity-65">
                      Loading VS Code Monaco Engine…
                    </div>
                  }
                  options={{
                    fontSize: 13.5,
                    lineHeight: 21,
                    fontFamily: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
                    minimap: { enabled: minimap },
                    wordWrap: wordWrap ? 'on' : 'off',
                    smoothScrolling: true,
                    cursorBlinking: 'smooth',
                    bracketPairColorization: { enabled: true },
                    automaticLayout: true,
                    tabSize: 2,
                    padding: { top: 8, bottom: 8 },
                    scrollBeyondLastLine: false,
                  }}
                />
              )}
            </div>

            {previewOpen && (
              <div className={styles.previewPane}>
                <div className={styles.previewHeader}>
                  <span>Simple Browser — Live Preview</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      className={styles.iconSmBtn}
                      title="Reload"
                      onClick={() => setRunNonce((n) => n + 1)}
                    >
                      <RotateCcw size={12} />
                    </button>
                    <button
                      type="button"
                      className={styles.iconSmBtn}
                      title="Close Preview"
                      onClick={() => setPreviewOpen(false)}
                    >
                      <X size={12} />
                    </button>
                  </div>
                </div>
                <iframe
                  key={runNonce}
                  title="VS Code Live Preview"
                  sandbox="allow-scripts"
                  srcDoc={previewHtml}
                  className={styles.previewFrame}
                />
              </div>
            )}
          </div>

          {/* 4. Bottom Panel (PROBLEMS | CONSOLE | TERMINAL) */}
          {bottomOpen && (
            <div className={styles.bottomPanel}>
              <div className={styles.bottomHeader}>
                <div className={styles.panelTabs}>
                  <button
                    type="button"
                    className={`${styles.panelTab} ${bottomTab === 'problems' ? styles.panelTabActive : ''}`}
                    onClick={() => setBottomTab('problems')}
                  >
                    Problems
                    <span className={styles.countPill}>{diagnostics.length}</span>
                  </button>
                  <button
                    type="button"
                    className={`${styles.panelTab} ${bottomTab === 'console' ? styles.panelTabActive : ''}`}
                    onClick={() => setBottomTab('console')}
                  >
                    Output &amp; Console
                    <span className={styles.countPill}>{consoleLogs.length}</span>
                  </button>
                  <button
                    type="button"
                    className={`${styles.panelTab} ${bottomTab === 'terminal' ? styles.panelTabActive : ''}`}
                    onClick={() => setBottomTab('terminal')}
                  >
                    Terminal
                  </button>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    className={styles.iconSmBtn}
                    title="Clear"
                    onClick={() => {
                      if (bottomTab === 'terminal') setTermLines([])
                      else if (bottomTab === 'console') setConsoleLogs([])
                    }}
                  >
                    <Trash2 size={12} />
                  </button>
                  <button
                    type="button"
                    className={styles.iconSmBtn}
                    aria-label="Close Panel"
                    onClick={() => setBottomOpen(false)}
                  >
                    <X size={13} />
                  </button>
                </div>
              </div>

              <div className={styles.consoleBody}>
                {bottomTab === 'problems' &&
                  (diagnostics.length === 0 ? (
                    <div className={styles.consoleTime}>No problems have been detected in the workspace.</div>
                  ) : (
                    diagnostics.map((d, idx) => (
                      <div key={idx} className={styles.consoleRow}>
                        <span className={d.severity === 'error' ? styles.consoleError : styles.consoleWarn}>
                          {d.severity === 'error' ? '✕' : '⚠'}
                        </span>
                        <span className={styles.consoleLog}>{d.message}</span>
                        <span className={styles.consoleTime}>
                          {d.file} [{d.line}, {d.col}]
                        </span>
                      </div>
                    ))
                  ))}

                {bottomTab === 'console' &&
                  consoleLogs.map((entry) => {
                    const cls =
                      entry.level === 'error'
                        ? styles.consoleError
                        : entry.level === 'warn'
                          ? styles.consoleWarn
                          : entry.level === 'info'
                            ? styles.consoleInfo
                            : entry.level === 'system'
                              ? styles.consoleSystem
                              : styles.consoleLog
                    return (
                      <div key={entry.id} className={styles.consoleRow}>
                        <span className={styles.consoleTime}>[{entry.time}]</span>
                        <span className={cls}>{entry.text}</span>
                      </div>
                    )
                  })}

                {bottomTab === 'terminal' && (
                  <>
                    {termLines.map((line, i) => (
                      <div key={i} className={line.startsWith('$ ') ? styles.consoleInfo : styles.consoleLog}>
                        {line}
                      </div>
                    ))}
                    <form
                      className={styles.termPromptRow}
                      onSubmit={(e) => {
                        e.preventDefault()
                        runTerminalCommand(termCmd)
                      }}
                    >
                      <span className={styles.termPrompt}>aihub@vscode:~/workspace $</span>
                      <input
                        type="text"
                        value={termCmd}
                        onChange={(e) => setTermCmd(e.target.value)}
                        placeholder="help, ls, run, cat index.html…"
                        className={styles.termInput}
                      />
                    </form>
                  </>
                )}
              </div>
            </div>
          )}
        </div>

        {/* 5. Antigravity / VS Code Secondary AI Agent Sidebar */}
        {aiOpen && (
          <aside className={styles.aiPanel} aria-label="AI Coding Agent">
            <div className={styles.aiHeader}>
              <div className={styles.aiHeaderTitle}>
                <Sparkles size={13} style={{ color: '#3794ff' }} />
                <span>Agent</span>
                <span
                  className={styles.statusDot}
                  style={{
                    background: byok.enabled && byok.apiKey ? '#3794ff' : aiServerReady === false ? '#cca700' : '#3fb950',
                  }}
                />
              </div>
              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  className={styles.iconSmBtn}
                  title="New Thread"
                  onClick={() => {
                    setAiMessages([])
                    setAiError(null)
                  }}
                >
                  <Plus size={14} />
                </button>
                <button
                  type="button"
                  className={styles.iconSmBtn}
                  title="Close Agent Panel"
                  aria-label="Close Agent Panel"
                  onClick={() => setAiOpen(false)}
                >
                  <X size={14} />
                </button>
              </div>
            </div>

            <div ref={aiScrollRef} className={styles.aiMessages}>
              {aiMessages.length === 0 && (
                <div className={styles.aiWelcome}>
                  <div className={styles.aiWelcomeTitle}>Build with DeepSeek &amp; GLM</div>
                  <p className={styles.aiWelcomeSub}>
                    Ask about <code>{activeFile?.path}</code>, debug errors, refactor, or generate code — apply changes
                    directly to Monaco with 1 click.
                  </p>
                  <div className={styles.suggestionGrid}>
                    <button
                      type="button"
                      disabled={aiLoading}
                      className={styles.suggestionBtn}
                      onClick={() => void sendAiRequest('explain')}
                    >
                      <Sparkles size={12} style={{ color: '#3794ff' }} />
                      Explain file
                    </button>
                    <button
                      type="button"
                      disabled={aiLoading}
                      className={styles.suggestionBtn}
                      onClick={() => void sendAiRequest('fix')}
                    >
                      <AlertCircle size={12} style={{ color: '#f48771' }} />
                      Fix bugs
                    </button>
                    <button
                      type="button"
                      disabled={aiLoading}
                      className={styles.suggestionBtn}
                      onClick={() => void sendAiRequest('refactor')}
                    >
                      <Wand2 size={12} style={{ color: '#4ec9b0' }} />
                      Refactor
                    </button>
                    <button
                      type="button"
                      disabled={aiLoading}
                      className={styles.suggestionBtn}
                      onClick={() => void sendAiRequest('tests')}
                    >
                      <Check size={12} style={{ color: '#dcdcaa' }} />
                      Write tests
                    </button>
                  </div>
                </div>
              )}

              {aiMessages.map((msg) =>
                msg.role === 'user' ? (
                  <div key={msg.id} className={styles.msgUserCard}>
                    {msg.content}
                  </div>
                ) : (
                  <div key={msg.id} className={styles.msgAssistantWrap}>
                    <div className={styles.msgMetaRow}>
                      <span>
                        {msg.modelLabel || 'Agent'} · {msg.provider || 'Free'}
                      </span>
                      <span>{msg.time}</span>
                    </div>
                    {(!msg.codeBlock || stripFencedBlocksForSummary(msg.content)) && (
                      <p className={styles.msgBodyText}>
                        {msg.codeBlock ? stripFencedBlocksForSummary(msg.content) : msg.content}
                      </p>
                    )}
                    {msg.codeBlock && (
                      <div className={styles.codeBlockCard}>
                        <div className={styles.codeBlockHead}>
                          <span>{msg.codeBlock.language || activeFile?.language || 'code'}</span>
                          <div className={styles.codeBlockActions}>
                            <button
                              type="button"
                              className={styles.applyBtn}
                              onClick={() => applyCodeToFile(msg.codeBlock!, 'replace')}
                            >
                              Apply
                            </button>
                            <button
                              type="button"
                              className={styles.ghostMiniBtn}
                              onClick={() => applyCodeToFile(msg.codeBlock!, 'insert')}
                            >
                              Insert
                            </button>
                            <button
                              type="button"
                              className={styles.ghostMiniBtn}
                              onClick={() => handleCopyBlock(msg.id, msg.codeBlock!.code)}
                            >
                              {copiedId === msg.id ? <Check size={11} /> : <Copy size={11} />}
                            </button>
                          </div>
                        </div>
                        <pre className={styles.codeBlockPre}>{msg.codeBlock.code}</pre>
                      </div>
                    )}
                  </div>
                ),
              )}

              {aiLoading && (
                <div className={styles.msgAssistantWrap}>
                  <div className={styles.msgMetaRow}>
                    <span>Thinking with {modelPref === 'glm' ? 'GLM-4.7' : 'DeepSeek'}…</span>
                  </div>
                </div>
              )}

              {aiError && (
                <div className={styles.msgUserCard} style={{ borderColor: '#f48771', color: '#f48771' }}>
                  {aiError}
                </div>
              )}
            </div>

            {/* Antigravity-style Bottom Composer */}
            <form
              className={styles.composerOuter}
              onSubmit={(e) => {
                e.preventDefault()
                void sendAiRequest('chat')
              }}
            >
              <div className={styles.composerCard}>
                <div className={styles.contextChips}>
                  {activeFile && <span className={styles.fileContextPill}>@ {activeFile.path}</span>}
                  <button
                    type="button"
                    disabled={aiLoading}
                    className={styles.miniActionPill}
                    onClick={() => void sendAiRequest('explain')}
                  >
                    Explain
                  </button>
                  <button
                    type="button"
                    disabled={aiLoading}
                    className={styles.miniActionPill}
                    onClick={() => void sendAiRequest('fix')}
                  >
                    Fix
                  </button>
                  <button
                    type="button"
                    disabled={aiLoading}
                    className={styles.miniActionPill}
                    onClick={() => void sendAiRequest('refactor')}
                  >
                    Refactor
                  </button>
                </div>

                <textarea
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault()
                      void sendAiRequest('chat')
                    }
                  }}
                  placeholder="Ask anything, Enter to send…"
                  className={styles.composerTextarea}
                  disabled={aiLoading}
                />

                <div className={styles.composerFooter}>
                  <select
                    aria-label="AI Model"
                    value={modelPref}
                    onChange={(e) => setModelPref(e.target.value as ModelPreference)}
                    className={styles.modelSelect}
                  >
                    <option value="deepseek">DeepSeek V3.2 / R1 (Free)</option>
                    <option value="glm">GLM-4.7 (Free)</option>
                    <option value="auto">Auto Best (Free)</option>
                  </select>
                  <button
                    type="submit"
                    disabled={aiLoading || aiPrompt.trim().length < 2}
                    className={styles.sendCircleBtn}
                    title="Send to AI Agent"
                    aria-label="Send to AI Agent"
                  >
                    <ArrowUp size={14} />
                  </button>
                </div>
              </div>
            </form>
          </aside>
        )}
      </div>

      {/* 6. Authentic 22px VS Code Dark Modern Status Bar */}
      <div className={styles.statusBar}>
        <div className={styles.statusLeft}>
          <span className={styles.statusRemote} title="Local Browser Workspace">
            &gt;&lt;
          </span>
          <button
            type="button"
            className={styles.statusBtn}
            onClick={() => {
              setSidebarTab('scm')
              setSidebarOpen(true)
            }}
          >
            <GitBranch size={11} />
            <span>main{modifiedFiles.length > 0 ? '*' : ''}</span>
          </button>
          <button
            type="button"
            className={styles.statusBtn}
            onClick={() => {
              setBottomOpen(true)
              setBottomTab('problems')
            }}
          >
            <AlertCircle size={11} />
            <span>{errorCount}</span>
            <AlertTriangle size={11} />
            <span>{warningCount}</span>
          </button>
        </div>

        <div className={styles.statusRight}>
          <span className={styles.statusBtn}>
            Ln {cursorPos.line}, Col {cursorPos.col}
          </span>
          <span className={styles.statusBtn}>Spaces: 2</span>
          <span className={styles.statusBtn}>UTF-8</span>
          <span className={styles.statusBtn}>LF</span>
          {activeFile && (
            <select
              aria-label="Select Language Mode"
              value={activeFile.language}
              onChange={(e) => updateActiveLanguage(e.target.value)}
              className={styles.statusLangSelect}
            >
              {SUPPORTED_LANGUAGES.map((lang) => (
                <option key={lang.id} value={lang.id}>
                  {lang.label}
                </option>
              ))}
            </select>
          )}
          <button type="button" className={styles.statusBtn} onClick={() => setAiOpen((v) => !v)}>
            <Sparkles size={11} />
            <span>{byok.enabled && byok.apiKey ? 'BYOK' : 'Copilot'}</span>
          </button>
        </div>
      </div>
    </div>
  )
}
