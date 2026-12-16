import { strToU8, zipSync } from 'fflate'

export type ModelPreference = 'deepseek' | 'glm' | 'auto'
export type CodeAiAction = 'chat' | 'explain' | 'fix' | 'refactor' | 'tests' | 'generate'
export type StarterTemplateId = 'web-app' | 'typescript-api' | 'python-ml'

export interface IdeFile {
  id: string
  path: string
  language: string
  content: string
  savedContent: string
}

export interface ConsoleEntry {
  id: string
  level: 'log' | 'info' | 'warn' | 'error' | 'system'
  text: string
  time: string
}

export interface AiCodeBlock {
  language: string
  code: string
}

export interface AiMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  codeBlock?: AiCodeBlock | null
  modelLabel?: string
  provider?: string
  time: string
}

export interface ByokSettings {
  enabled: boolean
  provider: 'openrouter'
  apiKey: string
  customModel: string
}

export const SUPPORTED_LANGUAGES: Array<{ id: string; label: string; ext: string }> = [
  { id: 'typescript', label: 'TypeScript', ext: '.ts' },
  { id: 'javascript', label: 'JavaScript', ext: '.js' },
  { id: 'html', label: 'HTML', ext: '.html' },
  { id: 'css', label: 'CSS', ext: '.css' },
  { id: 'json', label: 'JSON', ext: '.json' },
  { id: 'python', label: 'Python', ext: '.py' },
  { id: 'markdown', label: 'Markdown', ext: '.md' },
  { id: 'sql', label: 'SQL', ext: '.sql' },
  { id: 'rust', label: 'Rust', ext: '.rs' },
  { id: 'go', label: 'Go', ext: '.go' },
  { id: 'java', label: 'Java', ext: '.java' },
  { id: 'cpp', label: 'C++', ext: '.cpp' },
  { id: 'csharp', label: 'C#', ext: '.cs' },
  { id: 'php', label: 'PHP', ext: '.php' },
  { id: 'yaml', label: 'YAML', ext: '.yaml' },
  { id: 'xml', label: 'XML', ext: '.xml' },
  { id: 'shell', label: 'Shell / Bash', ext: '.sh' },
  { id: 'plaintext', label: 'Plain Text', ext: '.txt' },
]

const EXT_TO_LANG: Record<string, string> = {
  ts: 'typescript',
  tsx: 'typescript',
  mts: 'typescript',
  js: 'javascript',
  jsx: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  html: 'html',
  htm: 'html',
  css: 'css',
  scss: 'scss',
  less: 'less',
  json: 'json',
  py: 'python',
  md: 'markdown',
  mdx: 'markdown',
  sql: 'sql',
  rs: 'rust',
  go: 'go',
  java: 'java',
  cpp: 'cpp',
  cc: 'cpp',
  cxx: 'cpp',
  c: 'c',
  h: 'cpp',
  cs: 'csharp',
  php: 'php',
  rb: 'ruby',
  yaml: 'yaml',
  yml: 'yaml',
  xml: 'xml',
  svg: 'xml',
  sh: 'shell',
  bash: 'shell',
  zsh: 'shell',
  dockerfile: 'dockerfile',
  txt: 'plaintext',
}

export function detectLanguageFromPath(filePath: string): string {
  const base = filePath.split('/').pop()?.toLowerCase() ?? ''
  if (base === 'dockerfile') return 'dockerfile'
  const ext = base.includes('.') ? base.split('.').pop() ?? '' : ''
  return EXT_TO_LANG[ext] ?? 'plaintext'
}

export function fileBadgeText(filePath: string): { text: string; color: string } {
  const lang = detectLanguageFromPath(filePath)
  switch (lang) {
    case 'typescript':
      return { text: 'TS', color: '#3b82f6' }
    case 'javascript':
      return { text: 'JS', color: '#eab308' }
    case 'html':
      return { text: 'HT', color: '#f97316' }
    case 'css':
    case 'scss':
      return { text: 'CS', color: '#38bdf8' }
    case 'json':
      return { text: '{}', color: '#f59e0b' }
    case 'python':
      return { text: 'PY', color: '#22c55e' }
    case 'markdown':
      return { text: 'MD', color: '#a855f7' }
    case 'rust':
      return { text: 'RS', color: '#fb923c' }
    case 'go':
      return { text: 'GO', color: '#06b6d4' }
    case 'sql':
      return { text: 'DB', color: '#ec4899' }
    default:
      return { text: 'TX', color: '#94a3b8' }
  }
}

export function formatClockNow(): string {
  const d = new Date()
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`
}

export function createStarterWorkspace(template: StarterTemplateId = 'web-app'): IdeFile[] {
  if (template === 'typescript-api') {
    const files: Array<{ path: string; content: string }> = [
      {
        path: 'src/router.ts',
        content: `export interface ToolRecord {
  id: string
  name: string
  category: 'ai' | 'dev' | 'kits'
  free: boolean
}

export class ToolRegistry {
  private readonly items = new Map<string, ToolRecord>()

  register(item: ToolRecord): void {
    this.items.set(item.id, item)
  }

  search(query: string, onlyFree = false): ToolRecord[] {
    const needle = query.trim().toLowerCase()
    return Array.from(this.items.values()).filter((item) => {
      if (onlyFree && !item.free) return false
      return !needle || item.name.toLowerCase().includes(needle) || item.category.includes(needle)
    })
  }
}

const registry = new ToolRegistry()
registry.register({ id: 'code-editor', name: 'AI Code Editor (VS Code)', category: 'kits', free: true })
registry.register({ id: 'archify', name: 'Archify Conception Studio', category: 'kits', free: true })
console.log('Free kits:', registry.search('studio', true))
`,
      },
      {
        path: 'src/tests.ts',
        content: `import { ToolRegistry } from './router'

export function runSuite() {
  const reg = new ToolRegistry()
  reg.register({ id: '1', name: 'OCR Studio', category: 'kits', free: true })
  reg.register({ id: '2', name: 'Pro Suite', category: 'ai', free: false })

  const freeOnly = reg.search('', true)
  if (freeOnly.length !== 1) {
    throw new Error(\`Expected 1 free item, got \${freeOnly.length}\`)
  }
  console.log('All registry checks passed:', freeOnly[0]?.name)
}
`,
      },
      {
        path: 'package.json',
        content: `{
  "name": "aihub-ts-starter",
  "version": "1.0.0",
  "type": "module",
  "scripts": {
    "dev": "tsx src/router.ts",
    "test": "tsx src/tests.ts"
  }
}
`,
      },
    ]
    return files.map((f, idx) => ({
      id: `tpl-ts-${idx + 1}`,
      path: f.path,
      language: detectLanguageFromPath(f.path),
      content: f.content,
      savedContent: f.content,
    }))
  }

  if (template === 'python-ml') {
    const files: Array<{ path: string; content: string }> = [
      {
        path: 'pipeline.py',
        content: `from dataclasses import dataclass
from typing import List


@dataclass
class Sample:
    text: str
    score: float


def rank_samples(samples: List[Sample], threshold: float = 0.75) -> List[Sample]:
    """Filter and sort model predictions by descending confidence."""
    filtered = [s for s in samples if s.score >= threshold]
    return sorted(filtered, key=lambda s: s.score, reverse=True)


if __name__ == "__main__":
    batch = [
        Sample("DeepSeek V3.2 coding", 0.96),
        Sample("GLM-4.7 refactoring", 0.91),
        Sample("Low confidence noise", 0.42),
    ]
    for item in rank_samples(batch):
        print(f"{item.score:.2f} -> {item.text}")
`,
      },
      {
        path: 'README.md',
        content: `# Python Pipeline Starter

Use the **AI Copilot (DeepSeek / GLM)** panel on the right to:
- Click **Explain** to inspect complexity and edge cases.
- Click **Write Tests** to generate \`pytest\` suites.
- Click **Refactor** to add async batching or type validation.
`,
      },
    ]
    return files.map((f, idx) => ({
      id: `tpl-py-${idx + 1}`,
      path: f.path,
      language: detectLanguageFromPath(f.path),
      content: f.content,
      savedContent: f.content,
    }))
  }

  // Default: Multi-file Interactive Web + TS + Python starter
  const files: Array<{ path: string; content: string }> = [
    {
      path: 'src/app.js',
      content: `// AIHubTools VS Code Studio — Interactive Live Preview Demo
// Press Run (Ctrl/Cmd + Enter) or ask DeepSeek / GLM Copilot on the right!

const state = {
  tasks: [
    { id: 1, title: 'Ship VS Code Monaco Editor locally', tag: 'IDE', done: true },
    { id: 2, title: 'Connect Free DeepSeek & GLM Copilot', tag: 'AI', done: true },
    { id: 3, title: 'Customize & export project as ZIP', tag: 'Build', done: false },
  ],
}

function render() {
  const list = document.getElementById('task-list')
  const counter = document.getElementById('done-count')
  if (!list || !counter) return

  const completed = state.tasks.filter((t) => t.done).length
  counter.textContent = \`\${completed} / \${state.tasks.length} complete\`

  list.innerHTML = state.tasks
    .map(
      (task) => \`
      <li class="task \${task.done ? 'done' : ''}" data-id="\${task.id}">
        <span class="dot"></span>
        <span class="title">\${task.title}</span>
        <span class="tag">\${task.tag}</span>
      </li>\`,
    )
    .join('')

  list.querySelectorAll('.task').forEach((el) => {
    el.addEventListener('click', () => {
      const id = Number(el.getAttribute('data-id'))
      const target = state.tasks.find((t) => t.id === id)
      if (target) {
        target.done = !target.done
        console.log(\`Toggled "\${target.title}" -> \${target.done ? 'DONE' : 'OPEN'}\`)
        render()
      }
    })
  })
}

render()
console.info('AIHubTools Code Studio live preview ready!')
`,
    },
    {
      path: 'index.html',
      content: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>AIHubTools Starter App</title>
</head>
<body>
  <main class="card">
    <div class="badge">AIHubTools · Live Preview</div>
    <h1>Build faster in your browser</h1>
    <p class="subtitle">Edit <code>src/app.js</code>, <code>styles.css</code>, or ask DeepSeek / GLM Copilot to extend this app.</p>
    <div class="meta">
      <span>Sprint Checklist</span>
      <strong id="done-count">0 / 0</strong>
    </div>
    <ul id="task-list" class="list"></ul>
  </main>
</body>
</html>
`,
    },
    {
      path: 'styles.css',
      content: `:root {
  color-scheme: dark;
  --accent: #ff6b00;
  --bg: #0f1117;
  --card: rgba(24, 27, 36, 0.88);
  --border: rgba(255, 255, 255, 0.1);
}

* { box-sizing: border-box; }

body {
  margin: 0;
  min-height: 100vh;
  display: grid;
  place-items: center;
  padding: 24px;
  font-family: Inter, system-ui, -apple-system, sans-serif;
  background: radial-gradient(circle at top right, rgba(255, 107, 0, 0.16), transparent 45%), var(--bg);
  color: #f4f4f5;
}

.card {
  width: 100%;
  max-width: 440px;
  padding: 24px;
  border-radius: 18px;
  background: var(--card);
  border: 1px solid var(--border);
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45);
}

.badge {
  display: inline-block;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--accent);
  background: rgba(255, 107, 0, 0.14);
  border: 1px solid rgba(255, 107, 0, 0.32);
  border-radius: 999px;
  padding: 4px 10px;
}

h1 {
  margin: 14px 0 8px;
  font-size: 22px;
  line-height: 1.2;
}

.subtitle {
  margin: 0 0 18px;
  font-size: 13px;
  color: #a1a1aa;
  line-height: 1.5;
}

.meta {
  display: flex;
  justify-content: space-between;
  font-size: 12px;
  color: #d4d4d8;
  margin-bottom: 10px;
}

.list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 8px;
}

.task {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.06);
  cursor: pointer;
  transition: transform 0.14s ease, border-color 0.14s ease;
}

.task:hover {
  transform: translateY(-1px);
  border-color: rgba(255, 107, 0, 0.45);
}

.dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  border: 2px solid #71717a;
  flex-shrink: 0;
}

.task.done .dot {
  background: var(--accent);
  border-color: var(--accent);
}

.task.done .title {
  text-decoration: line-through;
  color: #71717a;
}

.title {
  flex: 1;
  font-size: 13px;
}

.tag {
  font-size: 10px;
  font-weight: 700;
  padding: 2px 7px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.08);
  color: #e4e4e7;
}
`,
    },
    {
      path: 'src/utils.ts',
      content: `export interface BenchmarkMetric {
  label: string
  latencyMs: number
}

export function averageLatency(metrics: BenchmarkMetric[]): number {
  if (metrics.length === 0) return 0
  const total = metrics.reduce((sum, item) => sum + item.latencyMs, 0)
  return Math.round((total / metrics.length) * 100) / 100
}
`,
    },
    {
      path: 'README.md',
      content: `# AIHubTools VS Code Studio

- **Engine:** Official Microsoft Monaco Editor (self-hosted locally, zero CDN).
- **AI Copilot:** Free **DeepSeek V3.2 / R1** and **GLM-4.7** via NVIDIA NIM + optional OpenRouter BYOK.
- **Shortcuts:** \`F1\` Command Palette · \`Ctrl/Cmd+F\` Find · \`Ctrl/Cmd+S\` Save · \`Ctrl/Cmd+Enter\` Run Preview.
`,
    },
  ]

  return files.map((f, idx) => ({
    id: `tpl-web-${idx + 1}`,
    path: f.path,
    language: detectLanguageFromPath(f.path),
    content: f.content,
    savedContent: f.content,
  }))
}

export function buildSandboxedPreviewHtml(files: IdeFile[], runNonce: number): string {
  const htmlFile = files.find((f) => f.language === 'html' || f.path.endsWith('.html'))
  const cssCode = files
    .filter((f) => f.language === 'css' || f.path.endsWith('.css'))
    .map((f) => `/* ${f.path} */\n${f.content}`)
    .join('\n\n')
  const jsCode = files
    .filter((f) => f.language === 'javascript' || f.path.endsWith('.js'))
    .map((f) => `// ${f.path}\n${f.content}`)
    .join('\n\n')

  const consoleBridge = `<script>
(function(){
  var NONCE = ${JSON.stringify(String(runNonce))};
  function serialize(args){
    return Array.prototype.slice.call(args).map(function(a){
      if (typeof a === 'string') return a;
      try { return JSON.stringify(a); } catch(e) { return String(a); }
    }).join(' ');
  }
  ['log','info','warn','error'].forEach(function(level){
    var orig = console[level];
    console[level] = function(){
      try {
        parent.postMessage({ source: 'aihub-code-preview', nonce: NONCE, level: level, text: serialize(arguments) }, '*');
      } catch(e){}
      if (orig) return orig.apply(console, arguments);
    };
  });
  window.addEventListener('error', function(ev){
    try {
      parent.postMessage({ source: 'aihub-code-preview', nonce: NONCE, level: 'error', text: (ev.message || 'Runtime error') + (ev.lineno ? ' (line ' + ev.lineno + ')' : '') }, '*');
    } catch(e){}
  });
  window.addEventListener('unhandledrejection', function(ev){
    try {
      parent.postMessage({ source: 'aihub-code-preview', nonce: NONCE, level: 'error', text: 'Unhandled rejection: ' + String(ev.reason) }, '*');
    } catch(e){}
  });
})();
</script>`

  const safeCss = cssCode.replace(/<\/style>/gi, '<\\/style>')
  const safeJs = jsCode.replace(/<\/script>/gi, '<\\/script>')

  if (htmlFile) {
    let doc = htmlFile.content
    const styleTag = safeCss ? `<style>\n${safeCss}\n</style>` : ''
    const scriptTag = safeJs ? `<script>\n${safeJs}\n</script>` : ''
    if (/<head[^>]*>/i.test(doc)) {
      doc = doc.replace(/<head[^>]*>/i, (m) => `${m}\n${consoleBridge}\n${styleTag}`)
    } else {
      doc = `${consoleBridge}\n${styleTag}\n${doc}`
    }
    if (/<\/body>/i.test(doc)) {
      doc = doc.replace(/<\/body>/i, `${scriptTag}\n</body>`)
    } else {
      doc = `${doc}\n${scriptTag}`
    }
    return doc
  }

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  ${consoleBridge}
  <style>
    body { margin: 0; padding: 20px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; background: #111318; color: #e4e4e7; font-size: 13px; }
    .hint { color: #a1a1aa; }
    ${safeCss}
  </style>
</head>
<body>
  <div class="hint">Executed workspace JavaScript. Check Console output below.</div>
  <script>
${safeJs}
  </script>
</body>
</html>`
}

export function exportWorkspaceZip(files: IdeFile[]): Blob {
  const entries: Record<string, Uint8Array> = {}
  for (const file of files) {
    const cleanPath = file.path.replace(/^\/+/, '') || 'untitled.txt'
    entries[cleanPath] = strToU8(file.content)
  }
  const zipped = zipSync(entries, { level: 6 })
  const bytes = new Uint8Array(zipped.byteLength)
  bytes.set(zipped)
  return new Blob([bytes], { type: 'application/zip' })
}

export function extractCodeBlockClient(markdown: string): AiCodeBlock | null {
  const regex = /```([a-zA-Z0-9_+-]*)\n([\s\S]*?)```/g
  let best: AiCodeBlock | null = null
  let match: RegExpExecArray | null
  while ((match = regex.exec(markdown)) !== null) {
    const lang = (match[1] || 'plaintext').trim().toLowerCase()
    const code = (match[2] || '').replace(/\n$/, '')
    if (!code.trim()) continue
    if (!best || code.length > best.code.length) {
      best = { language: lang, code }
    }
  }
  return best
}
