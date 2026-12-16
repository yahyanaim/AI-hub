'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Editor, { loader, type BeforeMount, type OnMount } from '@monaco-editor/react'
import type { editor as MonacoEditor } from 'monaco-editor'
import {
  Bot,
  Check,
  Code2,
  Copy,
  Download,
  Eye,
  FilePlus2,
  Files,
  FolderOpen,
  Play,
  RotateCcw,
  Save,
  Search,
  Send,
  Settings,
  Sparkles,
  Sun,
  Moon,
  Terminal,
  Trash2,
  Upload,
  Wand2,
  WrapText,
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

// Self-host Monaco VS Code runtime from /kits-assets/monaco/vs (zero CDN, strict KITS_CSP compliant).
loader.config({ paths: { vs: '/kits-assets/monaco/vs' } })

const WORKSPACE_STORAGE_KEY = 'aihubtools-code-studio-workspace-v1'
const BYOK_STORAGE_KEY = 'aihubtools-code-studio-byok-v1'

type SidebarTab = 'explorer' | 'search' | 'settings'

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
  const fallback: ByokSettings = {
    enabled: false,
    provider: 'openrouter',
    apiKey: '',
    customModel: '',
  }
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
  return markdown.replace(/```[a-zA-Z0-9_+-]*\n[\s\S]*?```/g, '\n[Code block attached below]\n').trim()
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
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('explorer')
  const [previewOpen, setPreviewOpen] = useState(false)
  const [aiOpen, setAiOpen] = useState(true)
  const [consoleOpen, setConsoleOpen] = useState(true)
  const [darkTheme, setDarkTheme] = useState(true)
  const [wordWrap, setWordWrap] = useState(true)
  const [minimap, setMinimap] = useState(false)

  const [creatingFile, setCreatingFile] = useState(false)
  const [newFilePath, setNewFilePath] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [cursorPos, setCursorPos] = useState({ line: 1, col: 1 })
  const [runNonce, setRunNonce] = useState(1)
  const [consoleLogs, setConsoleLogs] = useState<ConsoleEntry[]>([
    {
      id: 'boot-1',
      level: 'system',
      text: 'VS Code Monaco engine loaded locally · Free DeepSeek / GLM Copilot ready.',
      time: formatClockNow(),
    },
  ])

  // AI Copilot state
  const [modelPref, setModelPref] = useState<ModelPreference>('deepseek')
  const [aiServerReady, setAiServerReady] = useState<boolean | null>(null)
  const [aiPrompt, setAiPrompt] = useState('')
  const [aiLoading, setAiLoading] = useState(false)
  const [aiError, setAiError] = useState<string | null>(null)
  const [aiMessages, setAiMessages] = useState<AiMessage[]>([])
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [byok, setByok] = useState<ByokSettings>(() => loadSavedByok())

  const editorRef = useRef<MonacoEditor.IStandaloneCodeEditor | null>(null)
  const fileUploadRef = useRef<HTMLInputElement | null>(null)
  const aiScrollRef = useRef<HTMLDivElement | null>(null)

  const activeFile = useMemo(
    () => files.find((f) => f.id === activeFileId) ?? files[0] ?? null,
    [files, activeFileId],
  )

  const previewHtml = useMemo(
    () => buildSandboxedPreviewHtml(files, runNonce),
    [files, runNonce],
  )

  useEffect(() => {
    onStatusChange(
      activeFile
        ? `${activeFile.path} · ${activeFile.language.toUpperCase()} · VS Code Monaco + AI Copilot`
        : 'AI Code Editor (VS Code) ready',
    )
  }, [activeFile, onStatusChange])

  // Persist workspace locally
  useEffect(() => {
    try {
      window.localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(files))
    } catch {
      // Ignore quota errors
    }
  }, [files])

  // Persist BYOK locally (never sent to AIHubTools server)
  useEffect(() => {
    try {
      window.localStorage.setItem(BYOK_STORAGE_KEY, JSON.stringify(byok))
    } catch {
      // Ignore storage errors
    }
  }, [byok])

  // Check if server AI key is configured
  useEffect(() => {
    let active = true
    fetch('/api/kits/code-ai', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { serverReady?: boolean } | null) => {
        if (active && data) setAiServerReady(Boolean(data.serverReady))
      })
      .catch(() => {
        if (active) setAiServerReady(false)
      })
    return () => {
      active = false
    }
  }, [])

  // Receive sandboxed preview console messages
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

  // Auto-scroll AI panel when messages arrive
  useEffect(() => {
    if (aiScrollRef.current) {
      aiScrollRef.current.scrollTop = aiScrollRef.current.scrollHeight
    }
  }, [aiMessages, aiLoading])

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

  const handleBeforeMount: BeforeMount = useCallback((monaco) => {
    monaco.editor.defineTheme('aihub-vs-dark', {
      base: 'vs-dark',
      inherit: true,
      rules: [
        { token: 'comment', foreground: '6b7280', fontStyle: 'italic' },
        { token: 'keyword', foreground: 'ff8533', fontStyle: 'bold' },
        { token: 'string', foreground: '86efac' },
        { token: 'number', foreground: 'fcd34d' },
        { token: 'type', foreground: '60a5fa' },
      ],
      colors: {
        'editor.background': '#111318',
        'editor.foreground': '#f3f4f6',
        'editor.lineHighlightBackground': '#1a1e28',
        'editorCursor.foreground': '#ff6b00',
        'editor.selectionBackground': '#ff6b0038',
        'editorLineNumber.foreground': '#4b5563',
        'editorLineNumber.activeForeground': '#ff6b00',
        'editorIndentGuide.background1': '#232836',
        'editorGutter.background': '#111318',
      },
    })
    monaco.editor.defineTheme('aihub-vs-light', {
      base: 'vs',
      inherit: true,
      rules: [
        { token: 'comment', foreground: '6b7280', fontStyle: 'italic' },
        { token: 'keyword', foreground: 'd95300', fontStyle: 'bold' },
        { token: 'string', foreground: '15803d' },
        { token: 'number', foreground: 'b45309' },
      ],
      colors: {
        'editor.background': '#ffffff',
        'editor.foreground': '#111827',
        'editor.lineHighlightBackground': '#fff7f2',
        'editorCursor.foreground': '#ff6b00',
        'editor.selectionBackground': '#ff6b002b',
        'editorLineNumber.foreground': '#9ca3af',
        'editorLineNumber.activeForeground': '#ff6b00',
      },
    })
  }, [])

  const handleEditorMount: OnMount = useCallback((editor) => {
    editorRef.current = editor
    editor.onDidChangeCursorPosition((e) => {
      setCursorPos({ line: e.position.lineNumber, col: e.position.column })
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
    appendLog('system', `Saved ${files.length} workspace file(s) locally in browser storage.`)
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
    setConsoleOpen(true)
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
      appendLog('info', `Created ${clean}`)
    },
    [appendLog, files, newFilePath, openFile],
  )

  const handleDeleteFile = useCallback(
    (id: string) => {
      if (files.length <= 1) return
      const target = files.find((f) => f.id === id)
      setFiles((prev) => prev.filter((f) => f.id !== id))
      setOpenTabs((prev) => prev.filter((item) => item !== id))
      if (activeFileId === id) {
        const next = files.find((f) => f.id !== id)
        if (next) setActiveFileId(next.id)
      }
      if (target) appendLog('warn', `Deleted ${target.path}`)
    },
    [activeFileId, appendLog, files],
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
        appendLog('info', `Imported ${added.length} local file(s) into workspace.`)
      }
    },
    [appendLog, openFile],
  )

  const handleTemplateSwitch = useCallback(
    (nextTemplate: StarterTemplateId) => {
      const nextFiles = createStarterWorkspace(nextTemplate)
      setTemplate(nextTemplate)
      setFiles(nextFiles)
      setOpenTabs(nextFiles.slice(0, 3).map((f) => f.id))
      setActiveFileId(nextFiles[0]?.id ?? '')
      setPreviewOpen(nextTemplate === 'web-app')
      setRunNonce((n) => n + 1)
      appendLog('system', `Loaded starter template: ${nextTemplate}`)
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
    appendLog('system', `Exported ${files.length} files to aihubtools-vscode-${template}.zip`)
  }, [appendLog, files, template])

  // Keyboard shortcuts (Ctrl/Cmd+S, Ctrl/Cmd+Enter)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        handleSave()
      } else if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        if (document.activeElement?.tagName !== 'TEXTAREA') {
          e.preventDefault()
          handleRun()
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [handleRun, handleSave])

  // Project-wide search matches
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

  const jumpToSearchHit = useCallback(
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

  // Apply or Insert AI code directly into Monaco (preserves Undo stack!)
  const applyCodeToFile = useCallback(
    (block: AiCodeBlock, mode: 'replace' | 'insert') => {
      if (!activeFile) return
      const editor = editorRef.current
      if (editor) {
        const model = editor.getModel()
        if (model) {
          if (mode === 'replace') {
            editor.executeEdits('ai-copilot', [
              { range: model.getFullModelRange(), text: block.code, forceMoveMarkers: true },
            ])
          } else {
            const sel = editor.getSelection()
            if (sel) {
              editor.executeEdits('ai-copilot', [
                { range: sel, text: block.code, forceMoveMarkers: true },
              ])
            }
          }
          editor.pushUndoStop()
          editor.focus()
          appendLog(
            'system',
            mode === 'replace'
              ? `Applied AI code to ${activeFile.path} (press Ctrl/Cmd+Z to undo).`
              : `Inserted AI snippet into ${activeFile.path}.`,
          )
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
        setAiError('Type a coding prompt or click one of the quick actions above.')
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
          : `${action.toUpperCase()} · ${file.path}${selection ? ' (selection)' : ''}${promptText ? ` — ${promptText}` : ''}`

      const userMsg: AiMessage = {
        id: `u-${Date.now()}`,
        role: 'user',
        content: userBubbleText,
        time: formatClockNow(),
      }
      setAiMessages((prev) => [...prev, userMsg])
      setAiPrompt('')
      setAiError(null)
      setAiLoading(true)
      setAiOpen(true)

      try {
        // Optional BYOK direct browser call to OpenRouter (user's own key stays local)
        if (byok.enabled && byok.apiKey.trim()) {
          const orModel =
            byok.customModel.trim() ||
            (modelPref === 'glm'
              ? 'z-ai/glm-4.5-air:free'
              : modelPref === 'auto'
                ? 'openrouter/free'
                : 'deepseek/deepseek-r1:free')

          const taskInstruction =
            promptText ||
            (action === 'explain'
              ? `Explain ${file.path} clearly.`
              : action === 'fix'
                ? `Fix bugs in ${file.path} and return the full fixed file in a single fenced code block.`
                : action === 'refactor'
                  ? `Refactor ${file.path} cleanly and return the full file in a single fenced code block.`
                  : `Write unit tests for ${file.path} in a single fenced code block.`)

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
                    'You are a concise VS Code AI coding assistant. Include complete updated code inside a single fenced markdown block when proposing edits.',
                },
                {
                  role: 'user',
                  content: `File: ${file.path} (${file.language})\n${selection ? `Selection:\n\`\`\`${file.language}\n${selection}\n\`\`\`\n` : ''}\nFull file:\n\`\`\`${file.language}\n${file.content.slice(0, 20000)}\n\`\`\`\n\nTask: ${taskInstruction}`,
                },
              ],
            }),
          })
          if (!res.ok) {
            const errTxt = (await res.text().catch(() => '')).slice(0, 180)
            throw new Error(`OpenRouter BYOK error (${res.status}): ${errTxt || 'Check your API key or model ID.'}`)
          }
          const data = (await res.json()) as {
            model?: string
            choices?: Array<{ message?: { content?: string } }>
          }
          const reply = (data.choices?.[0]?.message?.content ?? '')
            .replace(/<think>[\s\S]*?<\/think>\s*/gi, '')
            .trim()
          if (!reply) throw new Error('OpenRouter returned an empty response.')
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

        // Default: AIHubTools Free Server Copilot (DeepSeek V3.2 / R1 & GLM-4.7 via NVIDIA NIM)
        const historyPayload = aiMessages.slice(-4).map((m) => ({
          role: m.role,
          content: m.content.slice(0, 3000),
        }))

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
            history: historyPayload,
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
        const message = err instanceof Error ? err.message : 'Unable to reach AI Copilot.'
        setAiError(message)
        appendLog('error', `AI Copilot: ${message}`)
      } finally {
        setAiLoading(false)
      }
    },
    [activeFile, aiLoading, aiMessages, aiPrompt, appendLog, byok, modelPref],
  )

  const handleCopyBlock = useCallback((id: string, code: string) => {
    void navigator.clipboard?.writeText(code)
    setCopiedId(id)
    setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1600)
  }, [])

  const portalToolbar = toolbarTarget
    ? createPortal(
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleRun}
            className={`${styles.portalBtn} ${styles.portalBtnPrimary}`}
            title="Run preview & console (Ctrl/Cmd+Enter)"
          >
            <Play size={12} />
            <span>Run</span>
          </button>
          <button
            type="button"
            onClick={togglePreview}
            className={`${styles.portalBtn} ${previewOpen ? styles.portalBtnActive : ''}`}
            title="Toggle Live Preview"
          >
            <Eye size={12} />
            <span>Preview</span>
          </button>
          <button
            type="button"
            onClick={() => setAiOpen((v) => !v)}
            className={`${styles.portalBtn} ${aiOpen ? styles.portalBtnActive : ''}`}
            title="Toggle DeepSeek / GLM AI Copilot"
          >
            <Sparkles size={12} />
            <span>AI Copilot</span>
          </button>
          <button
            type="button"
            onClick={handleExportZip}
            className={styles.portalBtn}
            title="Download workspace as ZIP"
          >
            <Download size={12} />
            <span>ZIP</span>
          </button>
        </div>,
        toolbarTarget,
      )
    : null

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

      {/* Top IDE Command Bar */}
      <div className={styles.commandBar}>
        <div className={styles.commandLeft}>
          <span className={styles.brandPill}>
            <Code2 size={12} />
            VS Code Monaco
          </span>
          <select
            aria-label="Starter template"
            value={template}
            onChange={(e) => handleTemplateSwitch(e.target.value as StarterTemplateId)}
            className={styles.templateSelect}
          >
            <option value="web-app">Template: Web App (HTML/CSS/JS)</option>
            <option value="typescript-api">Template: TypeScript Service</option>
            <option value="python-ml">Template: Python Pipeline</option>
          </select>
          <button type="button" onClick={handleSave} className={styles.cmdBtn} title="Save workspace (Ctrl/Cmd+S)">
            <Save size={12} />
            <span>Save</span>
          </button>
          <button type="button" onClick={handleFormat} className={styles.cmdBtn} title="Format document">
            <Wand2 size={12} />
            <span>Format</span>
          </button>
        </div>

        <div className={styles.commandRight}>
          <button
            type="button"
            onClick={() => setWordWrap((v) => !v)}
            className={`${styles.cmdBtn} ${wordWrap ? styles.cmdBtnActive : ''}`}
            title="Toggle Word Wrap"
          >
            <WrapText size={12} />
            <span>Wrap</span>
          </button>
          <button
            type="button"
            onClick={() => setConsoleOpen((v) => !v)}
            className={`${styles.cmdBtn} ${consoleOpen ? styles.cmdBtnActive : ''}`}
            title="Toggle Console Panel"
          >
            <Terminal size={12} />
            <span>Console</span>
          </button>
          <button
            type="button"
            onClick={() => setDarkTheme((v) => !v)}
            className={styles.cmdBtn}
            title="Toggle VS Code Dark / Light theme"
          >
            {darkTheme ? <Sun size={12} /> : <Moon size={12} />}
            <span>{darkTheme ? 'Light' : 'Dark'}</span>
          </button>
        </div>
      </div>

      {/* Main VS Code 4-Column Layout */}
      <div className={styles.ideBody}>
        {/* 1. Activity Bar */}
        <aside className={styles.activityBar} aria-label="IDE Activity Bar">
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
              <Files size={18} />
            </button>
            <button
              type="button"
              title="Search across files"
              aria-label="Search across files"
              className={`${styles.activityBtn} ${sidebarOpen && sidebarTab === 'search' ? styles.activityBtnActive : ''}`}
              onClick={() => {
                if (sidebarOpen && sidebarTab === 'search') setSidebarOpen(false)
                else {
                  setSidebarTab('search')
                  setSidebarOpen(true)
                }
              }}
            >
              <Search size={18} />
            </button>
            <button
              type="button"
              title="AI Copilot (DeepSeek / GLM)"
              aria-label="Toggle AI Copilot"
              className={`${styles.activityBtn} ${aiOpen ? styles.activityBtnActive : ''}`}
              onClick={() => setAiOpen((v) => !v)}
            >
              <Bot size={18} />
            </button>
            <button
              type="button"
              title="Live Preview"
              aria-label="Toggle Live Preview"
              className={`${styles.activityBtn} ${previewOpen ? styles.activityBtnActive : ''}`}
              onClick={togglePreview}
            >
              <Eye size={18} />
            </button>
          </div>

          <div className={styles.activityGroup}>
            <button
              type="button"
              title="AI API Settings (Free NVIDIA NIM / OpenRouter BYOK)"
              aria-label="AI Settings"
              className={`${styles.activityBtn} ${sidebarOpen && sidebarTab === 'settings' ? styles.activityBtnActive : ''}`}
              onClick={() => {
                if (sidebarOpen && sidebarTab === 'settings') setSidebarOpen(false)
                else {
                  setSidebarTab('settings')
                  setSidebarOpen(true)
                }
              }}
            >
              <Settings size={18} />
            </button>
          </div>
        </aside>

        {/* 2. Collapsible Left Sidebar */}
        {sidebarOpen && (
          <aside className={styles.sidebar} aria-label="Workspace sidebar">
            {sidebarTab === 'explorer' && (
              <>
                <div className={styles.sidebarHeader}>
                  <span className="flex items-center gap-1.5">
                    <FolderOpen size={13} />
                    Explorer
                  </span>
                  <div className={styles.sidebarHeaderActions}>
                    <button
                      type="button"
                      className={styles.iconSmBtn}
                      title="New file"
                      aria-label="New file"
                      onClick={() => setCreatingFile((v) => !v)}
                    >
                      <FilePlus2 size={14} />
                    </button>
                    <button
                      type="button"
                      className={styles.iconSmBtn}
                      title="Upload local files"
                      aria-label="Upload local files"
                      onClick={() => fileUploadRef.current?.click()}
                    >
                      <Upload size={14} />
                    </button>
                    <button
                      type="button"
                      className={styles.iconSmBtn}
                      title="Reset workspace"
                      aria-label="Reset workspace"
                      onClick={() => handleTemplateSwitch(template)}
                    >
                      <RotateCcw size={13} />
                    </button>
                  </div>
                </div>
                <div className={styles.sidebarScroll}>
                  {creatingFile && (
                    <form onSubmit={handleCreateFile} className={styles.newFileForm}>
                      <input
                        autoFocus
                        type="text"
                        placeholder="src/component.tsx"
                        value={newFilePath}
                        onChange={(e) => setNewFilePath(e.target.value)}
                        className={styles.sidebarInput}
                      />
                      <button type="submit" className={`${styles.cmdBtn} ${styles.cmdBtnPrimary}`}>
                        Add
                      </button>
                    </form>
                  )}

                  {files.map((file) => {
                    const badge = fileBadgeText(file.path)
                    const isDirty = file.content !== file.savedContent
                    const isActive = activeFile?.id === file.id
                    return (
                      <div
                        key={file.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => openFile(file.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            openFile(file.id)
                          }
                        }}
                        className={`${styles.fileRow} ${isActive ? styles.fileRowActive : ''}`}
                      >
                        <span className={styles.fileBadge} style={{ background: badge.color }}>
                          {badge.text}
                        </span>
                        <span className={styles.fileName} title={file.path}>
                          {file.path}
                        </span>
                        {isDirty && <span className={styles.dirtyDot} title="Unsaved changes" />}
                        {files.length > 1 && (
                          <button
                            type="button"
                            className={styles.fileDeleteBtn}
                            title={`Delete ${file.path}`}
                            aria-label={`Delete ${file.path}`}
                            onClick={(e) => {
                              e.stopPropagation()
                              handleDeleteFile(file.id)
                            }}
                          >
                            <Trash2 size={12} />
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
                  <span>Search Workspace</span>
                </div>
                <div className={styles.sidebarScroll}>
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Find text across files…"
                    className={styles.sidebarInput}
                  />
                  <div className="mt-2 flex flex-col gap-1">
                    {searchQuery.trim().length < 2 ? (
                      <p className={styles.settingsHelp}>Type at least 2 characters to search all project files.</p>
                    ) : searchMatches.length === 0 ? (
                      <p className={styles.settingsHelp}>No matches found.</p>
                    ) : (
                      searchMatches.map((hit, idx) => (
                        <button
                          key={`${hit.fileId}-${hit.line}-${idx}`}
                          type="button"
                          className={styles.searchResultItem}
                          onClick={() => jumpToSearchHit(hit.fileId, hit.line)}
                        >
                          <span className={styles.searchResultMeta}>
                            {hit.path}:{hit.line}
                          </span>
                          <span className={styles.searchResultSnippet}>{hit.snippet}</span>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              </>
            )}

            {sidebarTab === 'settings' && (
              <>
                <div className={styles.sidebarHeader}>
                  <span>IDE &amp; AI Settings</span>
                </div>
                <div className={styles.sidebarScroll}>
                  <div className={styles.settingsCard}>
                    <label className="flex items-center justify-between gap-2 text-xs">
                      <span>Show Minimap</span>
                      <input
                        type="checkbox"
                        checked={minimap}
                        onChange={(e) => setMinimap(e.target.checked)}
                      />
                    </label>
                    <label className="flex items-center justify-between gap-2 text-xs">
                      <span>Word Wrap</span>
                      <input
                        type="checkbox"
                        checked={wordWrap}
                        onChange={(e) => setWordWrap(e.target.checked)}
                      />
                    </label>

                    <hr style={{ borderColor: 'var(--ide-border)' }} />

                    <div className="font-semibold text-xs">Free AI Provider</div>
                    <p className={styles.settingsHelp}>
                      Built-in Copilot uses <strong>NVIDIA NIM (Free DeepSeek V3.2 / R1 &amp; GLM-4.7)</strong> with
                      zero sign-up. Optionally use your own free OpenRouter API key below (stays in your browser).
                    </p>

                    <label className="flex items-center justify-between gap-2 text-xs">
                      <span>Use own OpenRouter Key (BYOK)</span>
                      <input
                        type="checkbox"
                        checked={byok.enabled}
                        onChange={(e) => setByok((prev) => ({ ...prev, enabled: e.target.checked }))}
                      />
                    </label>

                    {byok.enabled && (
                      <>
                        <label className={styles.settingsLabel}>
                          OpenRouter API Key
                          <input
                            type="password"
                            autoComplete="off"
                            placeholder="sk-or-v1-..."
                            value={byok.apiKey}
                            onChange={(e) => setByok((prev) => ({ ...prev, apiKey: e.target.value }))}
                            className={styles.sidebarInput}
                          />
                        </label>
                        <label className={styles.settingsLabel}>
                          Optional Model ID
                          <input
                            type="text"
                            placeholder="deepseek/deepseek-r1:free"
                            value={byok.customModel}
                            onChange={(e) => setByok((prev) => ({ ...prev, customModel: e.target.value }))}
                            className={styles.sidebarInput}
                          />
                        </label>
                        <p className={styles.settingsHelp}>
                          Stored only in your browser localStorage. Calls OpenRouter directly over HTTPS.
                        </p>
                      </>
                    )}
                  </div>
                </div>
              </>
            )}
          </aside>
        )}

        {/* 3. Center Editor + Live Preview + Bottom Console */}
        <div className={styles.centerColumn}>
          {/* Open Tabs */}
          <div className={styles.tabBar} role="tablist" aria-label="Open editor tabs">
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
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      setActiveFileId(file.id)
                    }
                  }}
                  className={`${styles.tab} ${isActive ? styles.tabActive : ''}`}
                >
                  <span className={styles.fileBadge} style={{ background: badge.color }}>
                    {badge.text}
                  </span>
                  <span>{file.path.split('/').pop()}</span>
                  {isDirty && <span className={styles.dirtyDot} />}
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

          {/* Breadcrumb Strip */}
          {activeFile && (
            <div className={styles.breadcrumbBar}>
              <span>{activeFile.path.replaceAll('/', ' › ')}</span>
              <span>Press F1 for VS Code Command Palette</span>
            </div>
          )}

          {/* Monaco + Optional Split Live Preview */}
          <div className={styles.editorSplit}>
            <div className={styles.monacoPane}>
              {activeFile && (
                <Editor
                  path={activeFile.path}
                  language={activeFile.language}
                  value={activeFile.content}
                  theme={darkTheme ? 'aihub-vs-dark' : 'aihub-vs-light'}
                  beforeMount={handleBeforeMount}
                  onMount={handleEditorMount}
                  onChange={updateActiveContent}
                  loading={
                    <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                      Loading VS Code Monaco Engine…
                    </div>
                  }
                  options={{
                    fontSize: 13.5,
                    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                    minimap: { enabled: minimap },
                    wordWrap: wordWrap ? 'on' : 'off',
                    smoothScrolling: true,
                    cursorBlinking: 'smooth',
                    cursorSmoothCaretAnimation: 'on',
                    bracketPairColorization: { enabled: true },
                    automaticLayout: true,
                    tabSize: 2,
                    padding: { top: 12, bottom: 12 },
                    scrollBeyondLastLine: false,
                  }}
                />
              )}
            </div>

            {previewOpen && (
              <div className={styles.previewPane}>
                <div className={styles.previewHeader}>
                  <span className="flex items-center gap-1.5">
                    <Eye size={12} />
                    Live Preview (Sandboxed)
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      className={styles.iconSmBtn}
                      title="Refresh Preview"
                      onClick={() => setRunNonce((n) => n + 1)}
                    >
                      <RotateCcw size={12} />
                    </button>
                    <button
                      type="button"
                      className={styles.iconSmBtn}
                      title="Hide Preview"
                      onClick={() => setPreviewOpen(false)}
                    >
                      <X size={12} />
                    </button>
                  </div>
                </div>
                <iframe
                  key={runNonce}
                  title="AIHubTools Live Code Preview"
                  sandbox="allow-scripts"
                  srcDoc={previewHtml}
                  className={styles.previewFrame}
                />
              </div>
            )}
          </div>

          {/* Bottom Output / Console Panel */}
          {consoleOpen && (
            <div className={styles.bottomPanel}>
              <div className={styles.bottomHeader}>
                <span className="flex items-center gap-1.5">
                  <Terminal size={12} />
                  Console &amp; Output ({consoleLogs.length})
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    className={styles.cmdBtn}
                    onClick={() => setConsoleLogs([])}
                  >
                    Clear
                  </button>
                  <button
                    type="button"
                    className={styles.iconSmBtn}
                    aria-label="Close Console"
                    onClick={() => setConsoleOpen(false)}
                  >
                    <X size={12} />
                  </button>
                </div>
              </div>
              <div className={styles.consoleBody}>
                {consoleLogs.length === 0 ? (
                  <div className={styles.consoleTime}>Console cleared. Press Run to execute preview scripts.</div>
                ) : (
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
                  })
                )}
              </div>
            </div>
          )}
        </div>

        {/* 4. Right AI Copilot Panel (DeepSeek / GLM) */}
        {aiOpen && (
          <aside className={styles.aiPanel} aria-label="AI Code Copilot">
            <div className={styles.aiHeader}>
              <div className={styles.aiTitleGroup}>
                <span
                  className={styles.aiDot}
                  style={{
                    background: byok.enabled && byok.apiKey ? '#38bdf8' : aiServerReady === false ? '#f59e0b' : '#22c55e',
                  }}
                />
                <span>AI Code Copilot</span>
              </div>
              <div className="flex items-center gap-1">
                {aiMessages.length > 0 && (
                  <button
                    type="button"
                    className={styles.iconSmBtn}
                    title="Clear chat"
                    onClick={() => {
                      setAiMessages([])
                      setAiError(null)
                    }}
                  >
                    <Trash2 size={13} />
                  </button>
                )}
                <button
                  type="button"
                  className={styles.iconSmBtn}
                  title="Close Copilot"
                  aria-label="Close AI Copilot"
                  onClick={() => setAiOpen(false)}
                >
                  <X size={14} />
                </button>
              </div>
            </div>

            {/* Free Model Preference Selector */}
            <div className={styles.modelPills} role="group" aria-label="Free AI Model">
              <button
                type="button"
                className={`${styles.modelPill} ${modelPref === 'deepseek' ? styles.modelPillActive : ''}`}
                onClick={() => setModelPref('deepseek')}
              >
                DeepSeek
              </button>
              <button
                type="button"
                className={`${styles.modelPill} ${modelPref === 'glm' ? styles.modelPillActive : ''}`}
                onClick={() => setModelPref('glm')}
              >
                GLM-4.7
              </button>
              <button
                type="button"
                className={`${styles.modelPill} ${modelPref === 'auto' ? styles.modelPillActive : ''}`}
                onClick={() => setModelPref('auto')}
              >
                Auto Free
              </button>
            </div>

            {/* 1-Click Coding Actions */}
            <div className={styles.quickActions}>
              <button
                type="button"
                disabled={aiLoading}
                className={styles.quickChip}
                onClick={() => void sendAiRequest('explain')}
              >
                <Sparkles size={11} />
                Explain
              </button>
              <button
                type="button"
                disabled={aiLoading}
                className={styles.quickChip}
                onClick={() => void sendAiRequest('fix')}
              >
                Fix Bugs
              </button>
              <button
                type="button"
                disabled={aiLoading}
                className={styles.quickChip}
                onClick={() => void sendAiRequest('refactor')}
              >
                Refactor
              </button>
              <button
                type="button"
                disabled={aiLoading}
                className={styles.quickChip}
                onClick={() => void sendAiRequest('tests')}
              >
                Write Tests
              </button>
            </div>

            {/* Messages Feed */}
            <div ref={aiScrollRef} className={styles.aiMessages}>
              {aiMessages.length === 0 && (
                <div className={styles.aiEmpty}>
                  <strong>Free DeepSeek &amp; GLM Copilot</strong>
                  <p className="mt-1 mb-0">
                    Powered by <strong>NVIDIA NIM</strong> (free serverless tier) with automatic DeepSeek V3.2 / R1
                    &amp; GLM-4.7 routing. Select code or ask a question — apply generated edits with 1 click.
                  </p>
                  <p className="mt-2 mb-0">
                    Need unlimited personal quota? Open <strong>Settings (⚙)</strong> to plug in your own free
                    OpenRouter API key.
                  </p>
                </div>
              )}

              {aiMessages.map((msg) => (
                <div
                  key={msg.id}
                  className={`${styles.msgBubble} ${msg.role === 'user' ? styles.msgUser : styles.msgAssistant}`}
                >
                  <div className={styles.msgMeta}>
                    <span>
                      {msg.role === 'user'
                        ? 'You'
                        : `${msg.modelLabel || 'Copilot'} · ${msg.provider || 'Free AI'}`}
                    </span>
                    <span>{msg.time}</span>
                  </div>
                  <p className={styles.msgText}>
                    {msg.role === 'assistant' && msg.codeBlock
                      ? stripFencedBlocksForSummary(msg.content)
                      : msg.content}
                  </p>

                  {msg.role === 'assistant' && msg.codeBlock && (
                    <div className={styles.codeActionCard}>
                      <div className={styles.codeActionBar}>
                        <span>{msg.codeBlock.language || activeFile?.language || 'code'}</span>
                        <div className={styles.codeActionBtns}>
                          <button
                            type="button"
                            className={styles.codeMiniBtn}
                            onClick={() => applyCodeToFile(msg.codeBlock!, 'replace')}
                          >
                            Apply File
                          </button>
                          <button
                            type="button"
                            className={styles.codeMiniBtnGhost}
                            onClick={() => applyCodeToFile(msg.codeBlock!, 'insert')}
                          >
                            Insert
                          </button>
                          <button
                            type="button"
                            className={styles.codeMiniBtnGhost}
                            onClick={() => handleCopyBlock(msg.id, msg.codeBlock!.code)}
                          >
                            {copiedId === msg.id ? <Check size={11} /> : <Copy size={11} />}
                          </button>
                        </div>
                      </div>
                      <pre className={styles.codePreviewPre}>{msg.codeBlock.code}</pre>
                    </div>
                  )}
                </div>
              ))}

              {aiLoading && (
                <div className={`${styles.msgBubble} ${styles.msgAssistant}`}>
                  <div className={styles.msgMeta}>
                    <span>{modelPref === 'glm' ? 'GLM-4.7' : 'DeepSeek'} thinking…</span>
                  </div>
                  <p className={styles.msgText}>Analyzing {activeFile?.path} and generating clean code…</p>
                </div>
              )}

              {aiError && (
                <div
                  className={styles.msgBubble}
                  style={{ borderColor: 'rgba(239, 68, 68, 0.45)', background: 'rgba(239, 68, 68, 0.1)' }}
                >
                  <p className={styles.msgText} style={{ color: '#fca5a5' }}>
                    {aiError}
                  </p>
                </div>
              )}
            </div>

            {/* Prompt Composer */}
            <form
              className={styles.aiComposer}
              onSubmit={(e) => {
                e.preventDefault()
                void sendAiRequest('chat')
              }}
            >
              <textarea
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                    e.preventDefault()
                    void sendAiRequest('chat')
                  }
                }}
                placeholder={`Ask ${modelPref === 'glm' ? 'GLM-4.7' : 'DeepSeek'} about ${activeFile?.path ?? 'your code'}…`}
                className={styles.aiTextarea}
                disabled={aiLoading}
              />
              <div className={styles.aiComposerFooter}>
                <span className={styles.aiHint}>
                  {byok.enabled && byok.apiKey ? 'OpenRouter BYOK' : 'Free NVIDIA NIM · Ctrl+Enter'}
                </span>
                <button
                  type="submit"
                  disabled={aiLoading || aiPrompt.trim().length < 2}
                  className={`${styles.cmdBtn} ${styles.cmdBtnPrimary}`}
                >
                  <Send size={12} />
                  <span>{aiLoading ? 'Working…' : 'Ask AI'}</span>
                </button>
              </div>
            </form>
          </aside>
        )}
      </div>

      {/* Bottom VS Code Status Bar */}
      <div className={styles.statusBar}>
        <div className={styles.statusGroup}>
          <span>AIHubTools VS Code</span>
          <span>
            Ln {cursorPos.line}, Col {cursorPos.col}
          </span>
          <span>UTF-8</span>
        </div>
        <div className={styles.statusGroup}>
          {activeFile && (
            <select
              aria-label="Editor language"
              value={activeFile.language}
              onChange={(e) => updateActiveLanguage(e.target.value)}
              className={styles.statusSelect}
            >
              {SUPPORTED_LANGUAGES.map((lang) => (
                <option key={lang.id} value={lang.id}>
                  {lang.label}
                </option>
              ))}
            </select>
          )}
          <span>{byok.enabled && byok.apiKey ? 'BYOK OpenRouter' : `AI: ${modelPref.toUpperCase()} Free`}</span>
        </div>
      </div>
    </div>
  )
}
