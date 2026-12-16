'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import {
  PHYSICAL_CONSTANTS,
  computeOneVarStats,
  evaluateTiExpression,
  formatTiNumber,
  solveQuadratic,
  toExactFraction,
  type AngleMode,
  type NotationMode,
} from '@/lib/kits/calculator/ti-engine'
import styles from './ti-calculator.module.css'

type ScreenView = 'home' | 'graph' | 'yeq' | 'window' | 'table'
type SideTab = 'history' | 'graph' | 'solver' | 'constants'

interface HistoryEntry {
  id: string
  expr: string
  value: number
  display: string
}

const PLOT_COLORS = ['#ff6b00', '#2563eb', '#15803d', '#9333ea'] as const

export function TiScientificCalculatorWorkbench({
  toolbarTarget,
  onStatusChange,
}: {
  toolbarTarget?: HTMLElement | null
  onStatusChange?: (status: string) => void
}) {
  const [expr, setExpr] = useState('')
  const [resultVal, setResultVal] = useState<number>(0)
  const [error, setError] = useState('')
  const [second, setSecond] = useState(false)
  const [alpha, setAlpha] = useState(false)
  const [angleMode, setAngleMode] = useState<AngleMode>('DEG')
  const [notation, setNotation] = useState<NotationMode>('NORM')
  const [fixDecimals, setFixDecimals] = useState(4)
  const [asFraction, setAsFraction] = useState(false)
  const [memory, setMemory] = useState<number>(0)
  const [hasMemory, setHasMemory] = useState(false)
  const [history, setHistory] = useState<HistoryEntry[]>([])
  const [histCursor, setHistCursor] = useState(-1)
  const [screenView, setScreenView] = useState<ScreenView>('home')
  const [sideTab, setSideTab] = useState<SideTab>('history')

  // Graphing state (TI Y=, WINDOW, TRACE)
  const [yExprs, setYExprs] = useState<string[]>(['x^3/12 - 2x', '0.25x^2 - 2', '', ''])
  const [winBounds, setWinBounds] = useState({ xMin: -10, xMax: 10, yMin: -6, yMax: 6 })
  const [traceX, setTraceX] = useState<number>(0)
  const [traceFnIdx, setTraceFnIdx] = useState<number>(0)

  // Solver & 1-Var Stats state
  const [quadA, setQuadA] = useState('1')
  const [quadB, setQuadB] = useState('-5')
  const [quadC, setQuadC] = useState('6')
  const [statsInput, setStatsInput] = useState('12, 15, 18, 22, 25, 29, 31')

  const inputRef = useRef<HTMLInputElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const studioCanvasRef = useRef<HTMLCanvasElement>(null)
  const studioWrapRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<{ startX: number; startY: number; bounds: { xMin: number; xMax: number; yMin: number; yMax: number } } | null>(null)
  const [studioSize, setStudioSize] = useState({ w: 620, h: 240 })

  const displayResult = useMemo(() => {
    if (error) return error
    if (asFraction) {
      const frac = toExactFraction(resultVal)
      if (frac) return frac
    }
    return formatTiNumber(resultVal, notation, fixDecimals)
  }, [asFraction, error, fixDecimals, notation, resultVal])

  useEffect(() => {
    onStatusChange?.(`TI-84 Pro · ${angleMode} · ${notation}${notation === 'FIX' ? `(${fixDecimals})` : ''} · Runs locally`)
  }, [angleMode, fixDecimals, notation, onStatusChange])

  const insertToken = useCallback(
    (token: string) => {
      setError('')
      setScreenView('home')
      setExpr((prev) => prev + token)
      setSecond(false)
      setAlpha(false)
      setHistCursor(-1)
      inputRef.current?.focus()
    },
    [],
  )

  const evaluateCurrent = useCallback(() => {
    const source = expr.trim()
    if (!source) return
    setScreenView('home')
    try {
      const val = evaluateTiExpression(source, {
        angleMode,
        ans: resultVal,
        mem: memory,
        vars: { X: traceX },
      })
      setResultVal(val)
      setError('')
      const formatted = formatTiNumber(val, notation, fixDecimals)
      setHistory((prev) => [{ id: `${Date.now()}-${Math.random()}`, expr: source, value: val, display: formatted }, ...prev].slice(0, 60))
      setHistCursor(-1)
      setSecond(false)
      setAlpha(false)
    } catch (err) {
      setError((err as Error).message || 'ERR: SYNTAX')
    }
  }, [angleMode, expr, fixDecimals, memory, notation, resultVal, traceX])

  const clearAll = useCallback(() => {
    setExpr('')
    setError('')
    setSecond(false)
    setAlpha(false)
    setHistCursor(-1)
    if (screenView !== 'home') setScreenView('home')
  }, [screenView])

  const backspace = useCallback(() => {
    setError('')
    setExpr((prev) => prev.slice(0, -1))
  }, [])

  // Keyboard shortcuts when calculator is focused
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'TEXTAREA') return
      if (tag === 'INPUT' && e.target !== inputRef.current) return

      if (e.key === 'Enter') {
        e.preventDefault()
        evaluateCurrent()
      } else if (e.key === 'Escape') {
        e.preventDefault()
        clearAll()
      } else if (e.key === 'ArrowUp' && screenView === 'home' && history.length > 0) {
        e.preventDefault()
        const nextIdx = Math.min(history.length - 1, histCursor + 1)
        setHistCursor(nextIdx)
        setExpr(history[nextIdx]!.expr)
      } else if (e.key === 'ArrowDown' && screenView === 'home' && histCursor >= 0) {
        e.preventDefault()
        const nextIdx = histCursor - 1
        setHistCursor(nextIdx)
        setExpr(nextIdx >= 0 ? history[nextIdx]!.expr : '')
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [clearAll, evaluateCurrent, histCursor, history, screenView])

  // Shared 2D graph renderer for both the TI LCD and the large Live Graph Studio canvas
  const renderGraphToCanvas = useCallback(
    (canvas: HTMLCanvasElement, variant: 'lcd' | 'studio') => {
      const ctx = canvas.getContext('2d')
      if (!ctx) return

      const dpr = window.devicePixelRatio || 1
      const w = Math.max(200, canvas.clientWidth || (variant === 'studio' ? studioSize.w : 380))
      const h = Math.max(100, canvas.clientHeight || (variant === 'studio' ? studioSize.h : 102))
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

      const { xMin, xMax, yMin, yMax } = winBounds
      if (xMax <= xMin || yMax <= yMin) return
      const toPxX = (x: number) => ((x - xMin) / (xMax - xMin)) * w
      const toPxY = (y: number) => h - ((y - yMin) / (yMax - yMin)) * h

      // Background
      if (variant === 'lcd') {
        ctx.fillStyle = '#e3ece5'
      } else {
        ctx.fillStyle = '#fafbfd'
      }
      ctx.fillRect(0, 0, w, h)

      // Nice grid step calculation
      const niceStep = (span: number, targetLines: number) => {
        const raw = span / targetLines
        const pow = Math.pow(10, Math.floor(Math.log10(Math.max(raw, 1e-6))))
        const norm = raw / pow
        if (norm < 1.5) return pow
        if (norm < 3.5) return 2 * pow
        if (norm < 7.5) return 5 * pow
        return 10 * pow
      }
      const stepX = niceStep(xMax - xMin, variant === 'studio' ? 12 : 8)
      const stepY = niceStep(yMax - yMin, variant === 'studio' ? 7 : 5)

      // Grid lines
      ctx.strokeStyle = variant === 'lcd' ? 'rgba(20, 38, 28, 0.11)' : 'rgba(15, 23, 42, 0.07)'
      ctx.lineWidth = 1
      for (let x = Math.ceil(xMin / stepX) * stepX; x <= xMax + 1e-9; x += stepX) {
        const px = Math.round(toPxX(x)) + 0.5
        ctx.beginPath()
        ctx.moveTo(px, 0)
        ctx.lineTo(px, h)
        ctx.stroke()
      }
      for (let y = Math.ceil(yMin / stepY) * stepY; y <= yMax + 1e-9; y += stepY) {
        const py = Math.round(toPxY(y)) + 0.5
        ctx.beginPath()
        ctx.moveTo(0, py)
        ctx.lineTo(w, py)
        ctx.stroke()
      }

      // Axes
      ctx.strokeStyle = variant === 'lcd' ? '#1f3328' : 'rgba(15, 23, 42, 0.42)'
      ctx.lineWidth = 1.5
      const zx = xMin <= 0 && xMax >= 0 ? toPxX(0) : -1
      const zy = yMin <= 0 && yMax >= 0 ? toPxY(0) : -1
      if (zx >= 0) {
        ctx.beginPath()
        ctx.moveTo(zx, 0)
        ctx.lineTo(zx, h)
        ctx.stroke()
      }
      if (zy >= 0) {
        ctx.beginPath()
        ctx.moveTo(0, zy)
        ctx.lineTo(w, zy)
        ctx.stroke()
      }

      // Axis tick numbers on Studio canvas
      if (variant === 'studio') {
        ctx.fillStyle = '#64748b'
        ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace'
        const xAxisLabelY = zy >= 12 && zy <= h - 16 ? zy + 13 : h - 6
        const yAxisLabelX = zx >= 28 && zx <= w - 34 ? zx + 6 : 6
        for (let x = Math.ceil(xMin / stepX) * stepX; x <= xMax + 1e-9; x += stepX) {
          if (Math.abs(x) < stepX * 0.05) continue
          const px = toPxX(x)
          if (px < 18 || px > w - 18) continue
          ctx.fillText(String(Number(x.toPrecision(3))), px - 8, xAxisLabelY)
        }
        for (let y = Math.ceil(yMin / stepY) * stepY; y <= yMax + 1e-9; y += stepY) {
          if (Math.abs(y) < stepY * 0.05) continue
          const py = toPxY(y)
          if (py < 14 || py > h - 12) continue
          ctx.fillText(String(Number(y.toPrecision(3))), yAxisLabelX, py + 3)
        }
      }

      // Curves Y1..Y4
      yExprs.forEach((fnStr, idx) => {
        const trimmed = fnStr.trim()
        if (!trimmed) return
        ctx.strokeStyle = PLOT_COLORS[idx % PLOT_COLORS.length]!
        ctx.lineWidth = variant === 'studio' ? 2.4 : 2
        ctx.beginPath()
        let started = false
        let lastY = 0
        const samples = Math.max(variant === 'studio' ? 420 : 240, Math.round(w * 1.2))
        for (let i = 0; i <= samples; i++) {
          const x = xMin + (i / samples) * (xMax - xMin)
          try {
            const y = evaluateTiExpression(trimmed, {
              angleMode,
              ans: resultVal,
              mem: memory,
              vars: { x, X: x },
            })
            if (!Number.isFinite(y) || Math.abs(y) > (yMax - yMin) * 8) {
              started = false
              continue
            }
            const px = toPxX(x)
            const py = toPxY(y)
            if (started && Math.abs(py - lastY) > h * 0.9) {
              ctx.moveTo(px, py)
            } else if (!started) {
              ctx.moveTo(px, py)
              started = true
            } else {
              ctx.lineTo(px, py)
            }
            lastY = py
          } catch {
            started = false
          }
        }
        ctx.stroke()
      })

      // Trace crosshair on active curve
      const activeIdx = yExprs[traceFnIdx]?.trim()
        ? traceFnIdx
        : Math.max(0, yExprs.findIndex((fn) => fn.trim().length > 0))
      const activeFn = yExprs[activeIdx]?.trim()
      if (activeFn) {
        try {
          const ty = evaluateTiExpression(activeFn, {
            angleMode,
            ans: resultVal,
            mem: memory,
            vars: { x: traceX, X: traceX },
          })
          if (Number.isFinite(ty)) {
            const px = toPxX(traceX)
            const py = toPxY(ty)
            ctx.save()
            ctx.setLineDash([4, 4])
            ctx.strokeStyle = 'rgba(255, 107, 0, 0.72)'
            ctx.lineWidth = 1.1
            ctx.beginPath()
            ctx.moveTo(px, 0)
            ctx.lineTo(px, h)
            ctx.moveTo(0, py)
            ctx.lineTo(w, py)
            ctx.stroke()
            ctx.restore()

            ctx.fillStyle = PLOT_COLORS[activeIdx % PLOT_COLORS.length]!
            ctx.beginPath()
            ctx.arc(px, py, variant === 'studio' ? 5 : 4, 0, Math.PI * 2)
            ctx.fill()
            ctx.strokeStyle = '#ffffff'
            ctx.lineWidth = 1.8
            ctx.stroke()

            if (variant === 'lcd') {
              ctx.fillStyle = 'rgba(20, 32, 26, 0.88)'
              ctx.fillRect(6, h - 20, Math.min(w - 12, 235), 16)
              ctx.fillStyle = '#f0faf2'
              ctx.font = 'bold 10px monospace'
              ctx.fillText(`Y${activeIdx + 1}: X=${Number(traceX.toFixed(3))}  Y=${Number(ty.toFixed(4))}`, 10, h - 9)
            }
          }
        } catch {}
      }
    },
    [angleMode, memory, resultVal, studioSize.h, studioSize.w, traceFnIdx, traceX, winBounds, yExprs],
  )

  // Track large Studio Canvas container size cleanly
  useEffect(() => {
    const el = studioWrapRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect
      if (rect && rect.width > 0 && rect.height > 0) {
        setStudioSize({ w: Math.round(rect.width), h: Math.round(rect.height) })
      }
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Draw small TI LCD Graph when LCD is in Graph mode
  useEffect(() => {
    if (screenView !== 'graph' || !canvasRef.current) return
    renderGraphToCanvas(canvasRef.current, 'lcd')
  }, [renderGraphToCanvas, screenView])

  // Always draw large Studio Live Graph Canvas on the right
  useEffect(() => {
    if (!studioCanvasRef.current) return
    renderGraphToCanvas(studioCanvasRef.current, 'studio')
  }, [renderGraphToCanvas])

  const liveTraceReadout = useMemo(() => {
    const activeIdx = yExprs[traceFnIdx]?.trim()
      ? traceFnIdx
      : Math.max(0, yExprs.findIndex((fn) => fn.trim().length > 0))
    const fn = yExprs[activeIdx]?.trim()
    if (!fn) return 'No active curve'
    try {
      const y = evaluateTiExpression(fn, { angleMode, ans: resultVal, mem: memory, vars: { x: traceX, X: traceX } })
      if (!Number.isFinite(y)) return `Y${activeIdx + 1}(${Number(traceX.toFixed(2))}) = undefined`
      return `Y${activeIdx + 1}: (${Number(traceX.toFixed(2))}, ${Number(y.toFixed(3))})`
    } catch {
      return `Y${activeIdx + 1}: syntax error`
    }
  }, [angleMode, memory, resultVal, traceFnIdx, traceX, yExprs])

  const exportGraphPng = useCallback(() => {
    const canvas = studioCanvasRef.current
    if (!canvas) return
    const a = document.createElement('a')
    a.href = canvas.toDataURL('image/png')
    a.download = 'aihubtools-ti84-graph.png'
    a.click()
    onStatusChange?.('Exported graph canvas as PNG')
  }, [onStatusChange])

  const zoomGraph = (factor: number) => {
    setWinBounds((w) => {
      const cx = (w.xMin + w.xMax) / 2
      const cy = (w.yMin + w.yMax) / 2
      const rx = ((w.xMax - w.xMin) / 2) * factor
      const ry = ((w.yMax - w.yMin) / 2) * factor
      return {
        xMin: Number((cx - rx).toPrecision(5)),
        xMax: Number((cx + rx).toPrecision(5)),
        yMin: Number((cy - ry).toPrecision(5)),
        yMax: Number((cy + ry).toPrecision(5)),
      }
    })
  }

  const handleDpad = (dir: 'up' | 'down' | 'left' | 'right') => {
    if (screenView === 'graph') {
      const dx = (winBounds.xMax - winBounds.xMin) / 40
      if (dir === 'left') setTraceX((x) => Number((x - dx).toPrecision(5)))
      else if (dir === 'right') setTraceX((x) => Number((x + dx).toPrecision(5)))
      else if (dir === 'up') setTraceFnIdx((i) => (i + 3) % 4)
      else if (dir === 'down') setTraceFnIdx((i) => (i + 1) % 4)
      return
    }
    if (dir === 'up' && history.length > 0) {
      const nextIdx = Math.min(history.length - 1, histCursor + 1)
      setHistCursor(nextIdx)
      setExpr(history[nextIdx]!.expr)
    } else if (dir === 'down' && histCursor >= 0) {
      const nextIdx = histCursor - 1
      setHistCursor(nextIdx)
      setExpr(nextIdx >= 0 ? history[nextIdx]!.expr : '')
    } else if (dir === 'left') {
      inputRef.current?.focus()
    } else if (dir === 'right') {
      inputRef.current?.focus()
    }
  }

  const cycleAngle = () =>
    setAngleMode((m) => (m === 'DEG' ? 'RAD' : m === 'RAD' ? 'GRAD' : 'DEG'))

  const cycleNotation = () =>
    setNotation((n) => (n === 'NORM' ? 'FIX' : n === 'FIX' ? 'SCI' : n === 'SCI' ? 'ENG' : 'NORM'))

  const copyResult = () => {
    if (error) return
    void navigator.clipboard?.writeText(displayResult).catch(() => {})
    onStatusChange?.(`Copied ${displayResult}`)
  }

  const statsResult = useMemo(() => {
    const nums = statsInput
      .split(/[\s,;]+/)
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n))
    return computeOneVarStats(nums)
  }, [statsInput])

  const quadResult = useMemo(
    () => solveQuadratic(Number(quadA) || 0, Number(quadB) || 0, Number(quadC) || 0),
    [quadA, quadB, quadC],
  )

  const tableRows = useMemo(() => {
    const xs = [-4, -3, -2, -1, 0, 1, 2, 3, 4]
    return xs.map((x) => {
      const ys = yExprs.slice(0, 2).map((f) => {
        if (!f.trim()) return '—'
        try {
          const v = evaluateTiExpression(f, { angleMode, ans: resultVal, mem: memory, vars: { x, X: x } })
          return Number(v.toPrecision(5)).toString()
        } catch {
          return 'ERR'
        }
      })
      return { x, y1: ys[0]!, y2: ys[1]! }
    })
  }, [angleMode, memory, resultVal, yExprs])

  const headerControls = (
    <div className="flex flex-wrap items-center gap-1.5">
      {(['DEG', 'RAD', 'GRAD'] as AngleMode[]).map((m) => (
        <button
          key={m}
          type="button"
          onClick={() => setAngleMode(m)}
          className={`${styles.chip} ${angleMode === m ? styles.chipActive : ''}`}
        >
          {m}
        </button>
      ))}
      <span className="mx-0.5 text-border">|</span>
      {(['NORM', 'FIX', 'SCI', 'ENG'] as NotationMode[]).map((n) => (
        <button
          key={n}
          type="button"
          onClick={() => setNotation(n)}
          className={`${styles.chip} ${notation === n ? styles.chipActive : ''}`}
        >
          {n}
        </button>
      ))}
      {notation === 'FIX' && (
        <select
          value={fixDecimals}
          onChange={(e) => setFixDecimals(Number(e.target.value))}
          aria-label="Fix decimals"
          className="rounded-lg border border-border bg-card px-2 py-1 text-xs font-semibold"
        >
          {Array.from({ length: 13 }, (_, d) => (
            <option key={d} value={d}>
              {d} dec
            </option>
          ))}
        </select>
      )}
      <button type="button" onClick={copyResult} className={styles.chip}>
        <FacetedGlyph kind="copy" size={11} className="mr-1 inline" />
        Copy
      </button>
    </div>
  )

  const pressKey = (primary: () => void, shifted?: () => void) => {
    if (second && shifted) {
      shifted()
      setSecond(false)
    } else {
      primary()
    }
  }

  return (
    <>
      {toolbarTarget ? createPortal(headerControls, toolbarTarget) : null}

      <div className={styles.layout}>
        {/* LEFT: TEXAS INSTRUMENTS TI-84 PRO HARDWARE CALCULATOR */}
        <section className={styles.tiBody} aria-label="Texas Instruments TI-84 Pro Scientific & Graphing Calculator">
          <div className={styles.brandBar}>
            <span className={styles.brandTitle}>
              <FacetedGlyph kind="cpu" size={14} />
              TEXAS PRO · AIHUBTOOLS
            </span>
            <span className={styles.brandModel}>TI-84 CE PRO</span>
          </div>

          {/* LCD Screen */}
          <div className={styles.screenBezel}>
            <div className={styles.lcd}>
              <div className={styles.lcdStatus}>
                <div className={styles.lcdPills}>
                  <span className={styles.lcdPill}>{angleMode}</span>
                  <span className={styles.lcdPill}>{notation}</span>
                  {asFraction && <span className={styles.lcdPillAccent}>FRAC</span>}
                  {second && <span className={styles.lcdPillAccent}>2ND</span>}
                  {alpha && <span className={styles.lcdPillAccent}>ALPHA</span>}
                  {hasMemory && <span className={styles.lcdPill}>M={Number(memory.toPrecision(5))}</span>}
                </div>
                <span>{screenView.toUpperCase()}</span>
              </div>

              {screenView === 'graph' ? (
                <canvas
                  ref={canvasRef}
                  className={styles.graphCanvas}
                  onClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect()
                    const ratio = (e.clientX - rect.left) / rect.width
                    const nextX = winBounds.xMin + ratio * (winBounds.xMax - winBounds.xMin)
                    setTraceX(Number(nextX.toPrecision(5)))
                  }}
                />
              ) : screenView === 'yeq' ? (
                <div className="flex flex-1 flex-col gap-1.5 p-2.5 text-xs">
                  <div className="font-bold text-[#1b2822]">Plot Functions Y₁–Y₄ (use x)</div>
                  {yExprs.map((f, i) => (
                    <label key={i} className="flex items-center gap-2">
                      <span className="w-7 font-extrabold" style={{ color: PLOT_COLORS[i] }}>
                        Y{i + 1}=
                      </span>
                      <input
                        type="text"
                        value={f}
                        onChange={(e) =>
                          setYExprs((prev) => prev.map((v, idx) => (idx === i ? e.target.value : v)))
                        }
                        placeholder="e.g. sin(x)"
                        className="flex-1 rounded border border-[#1b2822]/25 bg-white/75 px-2 py-0.5 font-mono text-xs text-[#101914]"
                      />
                    </label>
                  ))}
                </div>
              ) : screenView === 'window' ? (
                <div className="grid flex-1 grid-cols-2 gap-2 p-2.5 text-xs">
                  {(['xMin', 'xMax', 'yMin', 'yMax'] as const).map((k) => (
                    <label key={k} className="flex flex-col gap-0.5 font-bold text-[#1b2822]">
                      <span>{k}</span>
                      <input
                        type="number"
                        step="any"
                        value={winBounds[k]}
                        onChange={(e) => setWinBounds((prev) => ({ ...prev, [k]: Number(e.target.value) }))}
                        className="rounded border border-[#1b2822]/25 bg-white/80 px-2 py-1 font-mono text-xs text-[#101914]"
                      />
                    </label>
                  ))}
                </div>
              ) : screenView === 'table' ? (
                <div className="flex-1 overflow-y-auto p-2 text-[11px]">
                  <table className="w-full border-collapse text-right font-mono">
                    <thead>
                      <tr className="border-b border-[#1b2822]/25 font-bold">
                        <th className="py-0.5 text-left">X</th>
                        <th className="py-0.5" style={{ color: PLOT_COLORS[0] }}>Y₁</th>
                        <th className="py-0.5" style={{ color: PLOT_COLORS[1] }}>Y₂</th>
                      </tr>
                    </thead>
                    <tbody>
                      {tableRows.map((row) => (
                        <tr key={row.x} className="border-b border-[#1b2822]/10">
                          <td className="py-0.5 text-left font-bold">{row.x}</td>
                          <td className="py-0.5">{row.y1}</td>
                          <td className="py-0.5">{row.y2}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className={styles.lcdBody}>
                  <div className={styles.lcdHistory}>
                    {history.slice(0, 3).reverse().map((h) => (
                      <div key={h.id} className={styles.lcdHistRow}>
                        <span className="truncate">{h.expr}</span>
                        <strong>{h.display}</strong>
                      </div>
                    ))}
                    {history.length === 0 && (
                      <span className="text-[10.5px] opacity-65">
                        Try: 2sin(30)+√(16)×3! · Press GRAPH to plot Y₁=sin(x)
                      </span>
                    )}
                  </div>
                  <input
                    ref={inputRef}
                    type="text"
                    value={expr}
                    onChange={(e) => {
                      setExpr(e.target.value)
                      setError('')
                    }}
                    placeholder="Enter expression…"
                    aria-label="Calculator expression"
                    className={styles.lcdInput}
                  />
                  <div className={styles.lcdResultRow}>
                    <span className="text-[10px] font-bold opacity-70">Ans={Number(resultVal.toPrecision(6))}</span>
                    {error ? (
                      <span className={styles.lcdError}>{error}</span>
                    ) : (
                      <span className={styles.lcdResult}>{displayResult}</span>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Row 0: Classic TI Top 5 Graphing Keys */}
          <div className={styles.topRow}>
            {[
              { label: 'Y=', secondLabel: 'STAT PLOT', active: screenView === 'yeq', onClick: () => { setScreenView('yeq'); setSideTab('graph') } },
              { label: 'WINDOW', secondLabel: 'TBLSET', active: screenView === 'window', onClick: () => { setScreenView('window'); setSideTab('graph') } },
              { label: 'ZOOM', secondLabel: 'RESET', active: false, onClick: () => pressKey(() => { setScreenView('graph'); zoomGraph(0.7) }, () => { setWinBounds({ xMin: -10, xMax: 10, yMin: -6, yMax: 6 }); setScreenView('graph') }) },
              { label: 'TRACE', secondLabel: 'Z-OUT', active: false, onClick: () => pressKey(() => { setScreenView('graph'); setTraceX(0) }, () => { setScreenView('graph'); zoomGraph(1.45) }) },
              { label: 'GRAPH', secondLabel: 'TABLE', active: screenView === 'graph' || screenView === 'table', onClick: () => pressKey(() => setScreenView('graph'), () => setScreenView('table')) },
            ].map((btn) => (
              <div key={btn.label} className={styles.keyWrap}>
                <span className={styles.secondLegend}>{btn.secondLabel}</span>
                <button
                  type="button"
                  className={`${styles.keyBase} ${styles.keyGraph}`}
                  data-active={btn.active}
                  onClick={btn.onClick}
                >
                  {btn.label}
                </button>
              </div>
            ))}
          </div>

          {/* Upper Control Cluster + Authentic TI 4-Way D-Pad */}
          <div className={styles.upperCluster}>
            <div className={styles.upperLeft}>
              <div className={styles.keyWrap}>
                <span className={styles.secondLegend}>SHIFT</span>
                <button
                  type="button"
                  aria-pressed={second}
                  className={`${styles.keyBase} ${styles.key2nd}`}
                  data-active={second}
                  onClick={() => setSecond((v) => !v)}
                >
                  2nd
                </button>
              </div>
              <div className={styles.keyWrap}>
                <span className={styles.secondLegend}>QUIT</span>
                <button
                  type="button"
                  className={`${styles.keyBase} ${styles.keyDark}`}
                  onClick={() => pressKey(cycleAngle, () => setScreenView('home'))}
                >
                  MODE
                </button>
              </div>
              <div className={styles.keyWrap}>
                <span className={styles.secondLegend}>NOTATION</span>
                <button
                  type="button"
                  className={`${styles.keyBase} ${styles.keyDark}`}
                  onClick={() => pressKey(backspace, cycleNotation)}
                >
                  DEL
                </button>
              </div>
              <div className={styles.keyWrap}>
                <span className={styles.secondLegend}>A-LOCK</span>
                <button
                  type="button"
                  aria-pressed={alpha}
                  className={`${styles.keyBase} ${styles.keyAlpha}`}
                  onClick={() => setAlpha((v) => !v)}
                >
                  ALPHA
                </button>
              </div>
              <div className={styles.keyWrap}>
                <span className={styles.secondLegend}>CONST</span>
                <button
                  type="button"
                  className={`${styles.keyBase} ${styles.keyDark}`}
                  onClick={() => pressKey(() => insertToken('x'), () => setSideTab('constants'))}
                >
                  X,T,θ,n
                </button>
              </div>
              <div className={styles.keyWrap}>
                <span className={styles.secondLegend}>SOLVE</span>
                <button
                  type="button"
                  className={`${styles.keyBase} ${styles.keyDark}`}
                  onClick={() => setSideTab('solver')}
                >
                  STAT
                </button>
              </div>
            </div>

            {/* 4-Way Directional D-Pad */}
            <div className={styles.dpadBox} aria-label="Directional pad">
              <div />
              <button type="button" className={styles.dpadBtn} onClick={() => handleDpad('up')} aria-label="Up">
                ▲
              </button>
              <div />
              <button type="button" className={styles.dpadBtn} onClick={() => handleDpad('left')} aria-label="Left">
                ◀
              </button>
              <div className={styles.dpadCenter} />
              <button type="button" className={styles.dpadBtn} onClick={() => handleDpad('right')} aria-label="Right">
                ▶
              </button>
              <div />
              <button type="button" className={styles.dpadBtn} onClick={() => handleDpad('down')} aria-label="Down">
                ▼
              </button>
              <div />
            </div>
          </div>

          {/* Main 5-Column TI Scientific + Numeric Keypad */}
          <div className={styles.mainGrid}>
            {/* Scientific Row 1 */}
            {[
              { l: 'S⇔D', s: 'FRAC', cls: styles.keyDark, fn: () => setAsFraction((v) => !v) },
              { l: 'nCr', s: 'nPr', cls: styles.keyDark, fn: () => pressKey(() => insertToken('nCr('), () => insertToken('nPr(')) },
              { l: 'n!', s: 'Γ(x)', cls: styles.keyDark, fn: () => pressKey(() => insertToken('!'), () => insertToken('gamma(')) },
              { l: 'mod', s: 'gcd', cls: styles.keyDark, fn: () => pressKey(() => insertToken(' mod '), () => insertToken('gcd(')) },
              { l: 'CLEAR', s: 'AC', cls: styles.keyDark, fn: clearAll },
            ].map((k) => (
              <div key={k.l} className={styles.keyWrap}>
                <span className={styles.secondLegend}>{k.s}</span>
                <button type="button" className={`${styles.keyBase} ${k.cls}`} onClick={k.fn}>
                  {k.l}
                </button>
              </div>
            ))}

            {/* Scientific Row 2: Trig & Hyperbolic */}
            {[
              { l: 'x⁻¹', s: '|x|', cls: styles.keyDark, fn: () => pressKey(() => insertToken('^-1'), () => insertToken('abs(')) },
              { l: 'sin', s: 'sin⁻¹', cls: styles.keyDark, fn: () => pressKey(() => insertToken('sin('), () => insertToken('asin(')) },
              { l: 'cos', s: 'cos⁻¹', cls: styles.keyDark, fn: () => pressKey(() => insertToken('cos('), () => insertToken('acos(')) },
              { l: 'tan', s: 'tan⁻¹', cls: styles.keyDark, fn: () => pressKey(() => insertToken('tan('), () => insertToken('atan(')) },
              { l: '^', s: 'π', cls: styles.keyDark, fn: () => pressKey(() => insertToken('^'), () => insertToken('π')) },
            ].map((k) => (
              <div key={k.l} className={styles.keyWrap}>
                <span className={styles.secondLegend}>{k.s}</span>
                <button type="button" className={`${styles.keyBase} ${k.cls}`} onClick={k.fn}>
                  {k.l}
                </button>
              </div>
            ))}

            {/* Scientific Row 3: Powers, Roots, Parens, Div */}
            {[
              { l: 'x²', s: '√(', cls: styles.keyDark, fn: () => pressKey(() => insertToken('^2'), () => insertToken('sqrt(')) },
              { l: ',', s: 'EE', cls: styles.keyDark, fn: () => pressKey(() => insertToken(','), () => insertToken('E')) },
              { l: '(', s: '⌊x⌋', cls: styles.keyDark, fn: () => pressKey(() => insertToken('('), () => insertToken('floor(')) },
              { l: ')', s: '⌈x⌉', cls: styles.keyDark, fn: () => pressKey(() => insertToken(')'), () => insertToken('ceil(')) },
              { l: '÷', s: 'e', cls: styles.keyOp, fn: () => pressKey(() => insertToken('÷'), () => insertToken('e')) },
            ].map((k) => (
              <div key={k.l} className={styles.keyWrap}>
                <span className={styles.secondLegend}>{k.s}</span>
                <button type="button" className={`${styles.keyBase} ${k.cls}`} onClick={k.fn}>
                  {k.l}
                </button>
              </div>
            ))}

            {/* Numeric Row 7 8 9 */}
            {[
              { l: 'log', s: '10ˣ', cls: styles.keyDark, fn: () => pressKey(() => insertToken('log('), () => insertToken('10^(')) },
              { l: '7', s: 'sinh', cls: styles.keyNum, fn: () => pressKey(() => insertToken('7'), () => insertToken('sinh(')) },
              { l: '8', s: 'cosh', cls: styles.keyNum, fn: () => pressKey(() => insertToken('8'), () => insertToken('cosh(')) },
              { l: '9', s: 'tanh', cls: styles.keyNum, fn: () => pressKey(() => insertToken('9'), () => insertToken('tanh(')) },
              { l: '×', s: 'log₂', cls: styles.keyOp, fn: () => pressKey(() => insertToken('×'), () => insertToken('log2(')) },
            ].map((k) => (
              <div key={k.l} className={styles.keyWrap}>
                <span className={styles.secondLegend}>{k.s}</span>
                <button type="button" className={`${styles.keyBase} ${k.cls}`} onClick={k.fn}>
                  {k.l}
                </button>
              </div>
            ))}

            {/* Numeric Row 4 5 6 */}
            {[
              { l: 'ln', s: 'eˣ', cls: styles.keyDark, fn: () => pressKey(() => insertToken('ln('), () => insertToken('exp(')) },
              { l: '4', s: 'sec', cls: styles.keyNum, fn: () => pressKey(() => insertToken('4'), () => insertToken('sec(')) },
              { l: '5', s: 'csc', cls: styles.keyNum, fn: () => pressKey(() => insertToken('5'), () => insertToken('csc(')) },
              { l: '6', s: 'cot', cls: styles.keyNum, fn: () => pressKey(() => insertToken('6'), () => insertToken('cot(')) },
              { l: '−', s: '∛(', cls: styles.keyOp, fn: () => pressKey(() => insertToken('−'), () => insertToken('cbrt(')) },
            ].map((k) => (
              <div key={k.l} className={styles.keyWrap}>
                <span className={styles.secondLegend}>{k.s}</span>
                <button type="button" className={`${styles.keyBase} ${k.cls}`} onClick={k.fn}>
                  {k.l}
                </button>
              </div>
            ))}

            {/* Numeric Row 1 2 3 */}
            {[
              {
                l: 'STO→',
                s: 'RCL',
                cls: styles.keyDark,
                fn: () =>
                  pressKey(
                    () => {
                      setMemory(resultVal)
                      setHasMemory(true)
                      onStatusChange?.(`Stored ${formatTiNumber(resultVal, notation, fixDecimals)} in M`)
                    },
                    () => insertToken('M'),
                  ),
              },
              { l: '1', s: 'lcm', cls: styles.keyNum, fn: () => pressKey(() => insertToken('1'), () => insertToken('lcm(')) },
              { l: '2', s: 'logₙ', cls: styles.keyNum, fn: () => pressKey(() => insertToken('2'), () => insertToken('logb(')) },
              { l: '3', s: 'rand', cls: styles.keyNum, fn: () => pressKey(() => insertToken('3'), () => insertToken('rand()')) },
              { l: '+', s: 'M+', cls: styles.keyOp, fn: () => pressKey(() => insertToken('+'), () => { setMemory((m) => m + resultVal); setHasMemory(true) }) },
            ].map((k) => (
              <div key={k.l} className={styles.keyWrap}>
                <span className={styles.secondLegend}>{k.s}</span>
                <button type="button" className={`${styles.keyBase} ${k.cls}`} onClick={k.fn}>
                  {k.l}
                </button>
              </div>
            ))}

            {/* Bottom Row: MC/0/./(-)/ENTER */}
            {[
              {
                l: '%',
                s: 'MC',
                cls: styles.keyDark,
                fn: () =>
                  pressKey(
                    () => insertToken('%'),
                    () => {
                      setMemory(0)
                      setHasMemory(false)
                    },
                  ),
              },
              { l: '0', s: 'rnd', cls: styles.keyNum, fn: () => pressKey(() => insertToken('0'), () => insertToken('round(')) },
              { l: '.', s: 'φ', cls: styles.keyNum, fn: () => pressKey(() => insertToken('.'), () => insertToken('φ')) },
              { l: '(-)', s: 'ANS', cls: styles.keyNum, fn: () => pressKey(() => insertToken('-'), () => insertToken('Ans')) },
              { l: 'ENTER', s: 'ENTRY', cls: styles.keyEnter, fn: () => pressKey(evaluateCurrent, () => { if (history[0]) setExpr(history[0].expr) }) },
            ].map((k) => (
              <div key={k.l} className={styles.keyWrap}>
                <span className={styles.secondLegend}>{k.s}</span>
                <button type="button" className={`${styles.keyBase} ${k.cls}`} onClick={k.fn}>
                  {k.l}
                </button>
              </div>
            ))}
          </div>
        </section>

        {/* RIGHT: LIVE GRAPH CANVAS + LIQUID GLASS COMPANION DECK */}
        <div className={styles.rightStudio}>
          {/* Always-visible Interactive High-DPI Graphing Canvas */}
          <section className={styles.graphStudioCard} aria-label="Interactive Function Graphing Canvas">
            <div className={styles.graphStudioHeader}>
              <div className={styles.graphTitleGroup}>
                <span className="text-xs font-extrabold tracking-tight text-foreground">
                  Live Graph Canvas
                </span>
                <span className={styles.graphLiveBadge}>{liveTraceReadout}</span>
              </div>
              <div className="flex flex-wrap items-center gap-1">
                <button type="button" className={styles.chip} onClick={() => zoomGraph(0.7)} title="Zoom In">
                  +
                </button>
                <button type="button" className={styles.chip} onClick={() => zoomGraph(1.4)} title="Zoom Out">
                  −
                </button>
                <button
                  type="button"
                  className={styles.chip}
                  onClick={() => setWinBounds({ xMin: -10, xMax: 10, yMin: -6, yMax: 6 })}
                >
                  Reset
                </button>
                <button
                  type="button"
                  className={styles.chip}
                  onClick={() => {
                    setAngleMode('RAD')
                    setYExprs(['sin(x)', 'cos(x)', '0.2x', ''])
                    setWinBounds({ xMin: -6.28, xMax: 6.28, yMin: -2.5, yMax: 2.5 })
                  }}
                >
                  Trig
                </button>
                <button type="button" className={`${styles.chip} ${styles.chipActive}`} onClick={exportGraphPng}>
                  PNG
                </button>
              </div>
            </div>

            <div ref={studioWrapRef} className={styles.graphCanvasWrap}>
              <canvas
                ref={studioCanvasRef}
                className={styles.studioCanvas}
                aria-label="Interactive 2D mathematical function graph canvas"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId)
                  dragRef.current = { startX: e.clientX, startY: e.clientY, bounds: { ...winBounds } }
                }}
                onPointerMove={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect()
                  if (dragRef.current) {
                    const dxPx = e.clientX - dragRef.current.startX
                    const dyPx = e.clientY - dragRef.current.startY
                    const { xMin, xMax, yMin, yMax } = dragRef.current.bounds
                    const dx = (dxPx / Math.max(1, rect.width)) * (xMax - xMin)
                    const dy = (dyPx / Math.max(1, rect.height)) * (yMax - yMin)
                    setWinBounds({
                      xMin: Number((xMin - dx).toPrecision(5)),
                      xMax: Number((xMax - dx).toPrecision(5)),
                      yMin: Number((yMin + dy).toPrecision(5)),
                      yMax: Number((yMax + dy).toPrecision(5)),
                    })
                    return
                  }
                  const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / Math.max(1, rect.width)))
                  setTraceX(Number((winBounds.xMin + ratio * (winBounds.xMax - winBounds.xMin)).toPrecision(4)))
                }}
                onPointerUp={() => {
                  dragRef.current = null
                }}
                onPointerCancel={() => {
                  dragRef.current = null
                }}
                onWheel={(e) => {
                  e.preventDefault()
                  zoomGraph(e.deltaY > 0 ? 1.15 : 0.87)
                }}
              />
            </div>

            {/* Quick Inline Function Inputs (Y1 & Y2) */}
            <div className={styles.graphQuickBar}>
              {[0, 1].map((idx) => (
                <label key={idx} className={styles.graphFnPill}>
                  <span className={styles.graphFnDot} style={{ background: PLOT_COLORS[idx] }} />
                  <span className="font-mono text-[11px] font-extrabold" style={{ color: PLOT_COLORS[idx] }}>
                    Y{idx + 1}=
                  </span>
                  <input
                    type="text"
                    value={yExprs[idx] ?? ''}
                    onFocus={() => setTraceFnIdx(idx)}
                    onChange={(e) => setYExprs((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))}
                    placeholder={idx === 0 ? 'e.g. sin(x) or x^3/12 - 2x' : 'e.g. 0.25x^2 - 2'}
                    className={styles.graphFnInput}
                  />
                </label>
              ))}
            </div>
          </section>

          {/* Lower Companion Deck (History / Y= & Window / Solver & Stat / Constants) */}
          <aside className={styles.sidePanel} aria-label="Calculator tools and history">
            <div className={styles.sideTabs}>
              {(
                [
                  ['history', 'History'],
                  ['graph', 'Y= & Window'],
                  ['solver', 'Solver & Stat'],
                  ['constants', 'Constants'],
                ] as [SideTab, string][]
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className={styles.sideTab}
                  data-active={sideTab === id}
                  onClick={() => setSideTab(id)}
                >
                  {label}
                </button>
              ))}
            </div>

          <div className={styles.sideBody}>
            {sideTab === 'history' && (
              <>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-foreground">
                    Calculation Tape ({history.length})
                  </span>
                  {history.length > 0 && (
                    <button type="button" className={styles.chip} onClick={() => setHistory([])}>
                      Clear history
                    </button>
                  )}
                </div>
                {history.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-border p-4 text-xs text-muted-foreground">
                    <p className="font-semibold text-foreground">Quick examples (click to run):</p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {['2sin(30) + sqrt(16) * 3!', 'nCr(10, 3)', 'log2(1024)', '50 + 10%', 'gcd(84, 36)'].map((sample) => (
                        <button
                          key={sample}
                          type="button"
                          className={styles.chip}
                          onClick={() => {
                            setExpr(sample)
                            inputRef.current?.focus()
                          }}
                        >
                          {sample}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  history.map((item) => (
                    <div key={item.id} className={styles.histItem}>
                      <button
                        type="button"
                        className="text-left font-mono text-xs text-muted-foreground hover:text-brand-orange"
                        onClick={() => setExpr(item.expr)}
                        title="Reload expression"
                      >
                        {item.expr}
                      </button>
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          className="font-mono text-sm font-extrabold text-foreground hover:text-brand-orange"
                          onClick={() => insertToken(String(item.value))}
                          title="Insert result into expression"
                        >
                          = {item.display}
                        </button>
                        <button
                          type="button"
                          className={styles.chip}
                          onClick={() => void navigator.clipboard?.writeText(item.display).catch(() => {})}
                        >
                          Copy
                        </button>
                      </div>
                    </div>
                  ))
                )}

                <div className="rounded-xl border border-border/75 bg-muted/25 p-3 text-[11px] text-muted-foreground">
                  <strong className="text-foreground">Keyboard shortcuts:</strong> <code>Enter</code> evaluate ·{' '}
                  <code>Esc</code> clear · <code>↑ / ↓</code> recall history · <code>^</code> power · <code>!</code>{' '}
                  factorial · type <code>sin</code>, <code>cos</code>, <code>ln</code>, <code>sqrt</code>,{' '}
                  <code>nCr(n,r)</code>, <code>Ans</code>, <code>M</code>.
                </div>
              </>
            )}

            {sideTab === 'graph' && (
              <>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-foreground">TI-84 Function Plotter</span>
                  <div className="flex gap-1.5">
                    <button type="button" className={`${styles.chip} ${styles.chipActive}`} onClick={() => setScreenView('graph')}>
                      Show Graph
                    </button>
                    <button type="button" className={styles.chip} onClick={() => setScreenView('table')}>
                      Table
                    </button>
                  </div>
                </div>
                {yExprs.map((f, idx) => (
                  <label key={idx} className="flex items-center gap-2">
                    <span className="w-8 font-mono text-xs font-extrabold" style={{ color: PLOT_COLORS[idx] }}>
                      Y{idx + 1}=
                    </span>
                    <input
                      type="text"
                      value={f}
                      onChange={(e) => {
                        setYExprs((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                        setScreenView('graph')
                      }}
                      placeholder="e.g. cos(x) or x^3 - 3x"
                      className={styles.input}
                    />
                  </label>
                ))}
                <div className="grid grid-cols-2 gap-2">
                  {(['xMin', 'xMax', 'yMin', 'yMax'] as const).map((k) => (
                    <label key={k} className="flex flex-col gap-1 text-[11px] font-semibold text-muted-foreground">
                      <span>{k}</span>
                      <input
                        type="number"
                        step="any"
                        value={winBounds[k]}
                        onChange={(e) => setWinBounds((prev) => ({ ...prev, [k]: Number(e.target.value) }))}
                        className={styles.input}
                      />
                    </label>
                  ))}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button type="button" className={styles.chip} onClick={() => { setScreenView('graph'); zoomGraph(0.65) }}>
                    Zoom In
                  </button>
                  <button type="button" className={styles.chip} onClick={() => { setScreenView('graph'); zoomGraph(1.5) }}>
                    Zoom Out
                  </button>
                  <button
                    type="button"
                    className={styles.chip}
                    onClick={() => {
                      setWinBounds({ xMin: -10, xMax: 10, yMin: -6, yMax: 6 })
                      setScreenView('graph')
                    }}
                  >
                    ZStandard (-10..10)
                  </button>
                  <button
                    type="button"
                    className={styles.chip}
                    onClick={() => {
                      setAngleMode('RAD')
                      setYExprs(['sin(x)', 'cos(x)', '0.2x', ''])
                      setWinBounds({ xMin: -6.28, xMax: 6.28, yMin: -2.5, yMax: 2.5 })
                      setScreenView('graph')
                    }}
                  >
                    ZTrig Preset
                  </button>
                </div>
              </>
            )}

            {sideTab === 'solver' && (
              <>
                <div className="rounded-xl border border-border/80 p-3">
                  <div className="mb-2 text-xs font-bold text-foreground">Quadratic Solver (ax² + bx + c = 0)</div>
                  <div className="grid grid-cols-3 gap-2">
                    <label className="flex flex-col gap-1 text-[11px] text-muted-foreground">
                      <span>a</span>
                      <input type="number" step="any" value={quadA} onChange={(e) => setQuadA(e.target.value)} className={styles.input} />
                    </label>
                    <label className="flex flex-col gap-1 text-[11px] text-muted-foreground">
                      <span>b</span>
                      <input type="number" step="any" value={quadB} onChange={(e) => setQuadB(e.target.value)} className={styles.input} />
                    </label>
                    <label className="flex flex-col gap-1 text-[11px] text-muted-foreground">
                      <span>c</span>
                      <input type="number" step="any" value={quadC} onChange={(e) => setQuadC(e.target.value)} className={styles.input} />
                    </label>
                  </div>
                  <div className="mt-2.5 rounded-lg bg-brand-orange/10 px-3 py-2 font-mono text-xs font-bold text-brand-orange">
                    {quadResult}
                  </div>
                </div>

                <div className="rounded-xl border border-border/80 p-3">
                  <div className="mb-2 text-xs font-bold text-foreground">1-Var Statistics (TI STAT → CALC)</div>
                  <textarea
                    value={statsInput}
                    onChange={(e) => setStatsInput(e.target.value)}
                    rows={2}
                    placeholder="Comma or space-separated numbers"
                    className={styles.input}
                  />
                  {statsResult && (
                    <div className="mt-2.5 grid grid-cols-2 gap-1.5 font-mono text-[11.5px]">
                      <div>n = <strong>{statsResult.n}</strong></div>
                      <div>Σx = <strong>{Number(statsResult.sum.toPrecision(8))}</strong></div>
                      <div>x̄ = <strong>{Number(statsResult.mean.toPrecision(8))}</strong></div>
                      <div>Med = <strong>{Number(statsResult.median.toPrecision(8))}</strong></div>
                      <div>Sx = <strong>{Number(statsResult.sampleStd.toPrecision(8))}</strong></div>
                      <div>σx = <strong>{Number(statsResult.popStd.toPrecision(8))}</strong></div>
                      <div>min = <strong>{statsResult.min}</strong></div>
                      <div>max = <strong>{statsResult.max}</strong></div>
                      <div>Q₁ = <strong>{statsResult.q1}</strong></div>
                      <div>Q₃ = <strong>{statsResult.q3}</strong></div>
                    </div>
                  )}
                </div>
              </>
            )}

            {sideTab === 'constants' && (
              <>
                <div className="text-xs font-bold text-foreground">Physical &amp; Mathematical Constants</div>
                <div className="flex flex-col gap-1.5">
                  {PHYSICAL_CONSTANTS.map((c) => (
                    <button
                      key={c.symbol}
                      type="button"
                      onClick={() => insertToken(c.symbol)}
                      className="flex items-center justify-between rounded-xl border border-border/80 px-3 py-2 text-left text-xs transition-colors hover:border-brand-orange/50 hover:bg-brand-orange/5"
                    >
                      <span>
                        <strong className="font-mono text-brand-orange">{c.symbol}</strong> · {c.name}
                      </span>
                      <span className="font-mono text-[11px] text-muted-foreground">
                        {c.value} {c.unit}
                      </span>
                    </button>
                  ))}
                </div>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  <button type="button" className={styles.chip} onClick={() => { setMemory(resultVal); setHasMemory(true) }}>MS</button>
                  <button type="button" className={styles.chip} onClick={() => insertToken('M')}>MR</button>
                  <button type="button" className={styles.chip} onClick={() => { setMemory((m) => m + resultVal); setHasMemory(true) }}>M+</button>
                  <button type="button" className={styles.chip} onClick={() => { setMemory((m) => m - resultVal); setHasMemory(true) }}>M−</button>
                  <button type="button" className={styles.chip} onClick={() => { setMemory(0); setHasMemory(false) }}>MC</button>
                </div>
              </>
            )}
          </div>
          </aside>
        </div>
      </div>
    </>
  )
}
