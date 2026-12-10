'use client'

import { useEffect, useRef, useState } from 'react'
import { openRenderedPDF } from '@/lib/kits/engines/pdf'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import styles from './ocr.module.css'

type Line = { id: number; text: string; visual: string; confidence: number; box: [number, number, number, number] }
type Result = { lines: Line[]; width: number; height: number; elapsed: number; columns: number }
type Mode = 'text' | 'lines' | 'markdown' | 'json'
const MAX_BYTES = 25 * 1024 * 1024
const MAX_SIDE = 2400
const button = 'liquid-glass-btn rounded-xl px-3 py-2 text-xs font-medium disabled:opacity-40'
function download(content: string, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const a = document.createElement('a')
  a.href = url; a.download = name; a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function OcrWorkbench({ onStatusChange }: { onStatusChange: (status: string) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const worker = useRef<Worker | null>(null)
  const job = useRef(0)
  const [file, setFile] = useState<File | null>(null)
  const [page, setPage] = useState(1)
  const [pages, setPages] = useState(1)
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [progress, setProgress] = useState('Choose a scanned PDF or image.')
  const [result, setResult] = useState<Result | null>(null)
  const [selected, setSelected] = useState<number | null>(null)
  const [mode, setMode] = useState<Mode>('lines')
  const [zoom, setZoom] = useState(100)
  const [boxes, setBoxes] = useState(true)
  const [mobilePanel, setMobilePanel] = useState<'document' | 'text'>('document')
  const lines = result?.lines ?? []
  const text = lines.map(l => l.text).join('\n')
  const confidence = lines.length ? lines.reduce((sum,l) => sum+l.confidence,0)/lines.length : 0
  function stop() {
    job.current++
    worker.current?.terminate(); worker.current = null
    setBusy(false); setProgress('Cancelled')
  }
  useEffect(() => () => { job.current++; worker.current?.terminate() }, [])
  useEffect(() => { onStatusChange(busy ? progress : error || progress) }, [busy, error, progress, onStatusChange])
  useEffect(() => {
    let stale = false
    setReady(false); setResult(null); setSelected(null); setError('')
    if (!file) { setProgress('Choose a scanned PDF or image.'); return }
    setProgress('Rendering document…')
    const render = async () => {
      const target = document.createElement('canvas')
      if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
        const pdf = await openRenderedPDF(file)
        try {
          if (stale) return
          setPages(pdf.numPages)
          const p = await pdf.getPage(page)
          const natural = p.getViewport({ scale: 1 })
          const viewport = p.getViewport({ scale: Math.min(3, MAX_SIDE / Math.max(natural.width, natural.height)) })
          target.width = Math.ceil(viewport.width); target.height = Math.ceil(viewport.height)
          const ctx = target.getContext('2d')
          if (!ctx) throw new Error('Canvas is unavailable.')
          await p.render({ canvasContext: ctx, viewport }).promise
        } finally { await pdf.destroy() }
      } else {
        const bitmap = await createImageBitmap(file)
        try {
          if (stale) return
          setPages(1)
          const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
          target.width = Math.max(1, Math.round(bitmap.width*scale))
          target.height = Math.max(1, Math.round(bitmap.height*scale))
          const ctx = target.getContext('2d')
          if (!ctx) throw new Error('Canvas is unavailable.')
          ctx.fillStyle = 'white'; ctx.fillRect(0,0,target.width,target.height)
          ctx.drawImage(bitmap,0,0,target.width,target.height)
        } finally { bitmap.close() }
      }
      if (stale || !canvas.current) return
      canvas.current.width=target.width; canvas.current.height=target.height
      const ctx=canvas.current.getContext('2d')
      if (!ctx) throw new Error('Canvas is unavailable.')
      ctx.drawImage(target,0,0); setReady(true); setProgress('Ready to extract text')
    }
    render().catch(e => { if (!stale) { setError(e instanceof Error ? e.message : 'Unable to open document'); setProgress('Document error') } })
    return () => { stale = true }
  }, [file,page])

  function choose(next?: File) {
    if (!next) return
    stop()
    if (next.size > MAX_BYTES || !(/\.(pdf|png|jpe?g|webp)$/i.test(next.name))) {
      setError('Choose a PDF, PNG, JPEG or WebP file up to 25 MB.'); return
    }
    setPage(1); setPages(1); setFile(next); setZoom(100); setMobilePanel('document')
  }
  async function recognize() {
    if (!ready || busy || !canvas.current) return
    setBusy(true); setError(''); setResult(null); setSelected(null); setProgress('Loading local OCR models…')
    const current = ++job.current
    try {
      worker.current ??= new Worker('/ocr-studio/worker.mjs', { type: 'module' })
      const w = worker.current
      w.onmessage = (event: MessageEvent<{ id: number; status?: string; result?: Result; error?: string }>) => {
        if (current !== job.current || event.data.id !== current) return
        const message = event.data
        if (message.status) setProgress(message.status)
        if (message.error) { setError(message.error); setBusy(false); setProgress('OCR unavailable') }
        if (message.result) { setResult(message.result); setBusy(false); setProgress('Recognition complete'); setMobilePanel('text') }
      }
      w.onerror = () => { if(current === job.current) { stop(); setError('The local OCR worker could not start.'); } }
      const bitmap = await createImageBitmap(canvas.current)
      if (job.current !== current) { bitmap.close(); return }
      w.postMessage({ id: current, bitmap }, [bitmap])
    } catch(e) {
      if (current === job.current) { setBusy(false); setError(e instanceof Error ? e.message : 'OCR could not start') }
    }
  }
  function edit(id: number, value: string) {
    setResult(prev => prev ? { ...prev, lines: prev.lines.map(l => l.id === id ? {...l,text:value} : l) } : null)
  }
  function selectLine(id: number) {
    setSelected(id)
    document.getElementById('ocr-line-'+id)?.scrollIntoView({ block:'nearest', behavior:'smooth' })
  }
  function exportResult(format: 'txt'|'md'|'json') {
    const base = (file?.name ?? 'document').replace(/\.[^.]+$/, '') + '-page-' + page
    const data = format === 'json' ? JSON.stringify({ page, ...result },null,2) : format === 'md' ? lines.map(l => l.text).join('\n\n') : text
    download(data, base+'.'+format, format === 'json' ? 'application/json' : 'text/plain;charset=utf-8')
  }
  return (
    <div className={styles.root}>
      <div className={styles.toolbar}>
        <input ref={input} type="file" accept=".pdf,.png,.jpg,.jpeg,.webp" className="hidden" onChange={e=>{choose(e.target.files?.[0]);e.target.value=''}} />
        <button type="button" className={button} onClick={()=>input.current?.click()} disabled={busy}>Open file</button>
        <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{file?.name ?? 'PDF · PNG · JPG · WebP'}</span>
        <span className="text-xs text-muted-foreground">Experimental · Persian / Arabic script</span>
        {busy ? <button type="button" className={button} onClick={stop}>Cancel</button> :
          <button type="button" className="liquid-glass-btn-accent rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-40" disabled={!ready} onClick={recognize}>Extract text</button>}
      </div>
      <div className="px-3 text-xs text-muted-foreground">Printed text only. Arabic accuracy and advanced layout recognition are not yet validated. Models must be installed on this preview.</div>
      {error && <p role="alert" className="px-3 text-xs text-red-500">{error}</p>}
      <div className={styles.mobileTabs}>
        {(['document','text'] as const).map(panel=><button key={panel} type="button" className={button} aria-pressed={mobilePanel===panel} onClick={()=>setMobilePanel(panel)}>{panel==='document'?'Document':'Extracted text'}</button>)}
      </div>
      <div className={styles.panels}>
        <section className={styles.panel} data-mobile-hidden={mobilePanel !== 'document'} aria-label="Document preview">
          <div className={styles.panelHeader}>
            <strong className="text-sm">Document preview</strong>
            <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={boxes} onChange={e=>setBoxes(e.target.checked)}/> Boxes</label>
          </div>
          <div className={styles.canvasScroll}>
            {!ready && <p className="p-8 text-center text-xs text-muted-foreground">Open a document to preview it here.</p>}
            <div className={styles.page} style={{width:zoom+'%', display:ready?'block':'none'}}>
              <canvas ref={canvas} className={styles.canvas}/>
              {boxes && result && lines.map(line=>{
                const [x0,y0,x1,y1]=line.box
                return <button type="button" key={line.id} aria-label={'Select line '+(line.id+1)} className={styles.lineBox} data-selected={selected===line.id}
                  onClick={()=>{setMode('lines');setMobilePanel('text');selectLine(line.id)}}
                  style={{left:x0/result.width*100+'%',top:y0/result.height*100+'%',width:(x1-x0)/result.width*100+'%',height:(y1-y0)/result.height*100+'%'}}/>
              })}
            </div>
          </div>
          <div className={styles.panelHeader}>
            <button type="button" className={button} disabled={!ready||busy||page<=1} onClick={()=>setPage(p=>p-1)}>‹</button>
            <span className="text-xs">{page} / {pages}</span>
            <button type="button" className={button} disabled={!ready||busy||page>=pages} onClick={()=>setPage(p=>p+1)}>›</button>
            <span className="flex-1"/>
            <button type="button" className={button} onClick={()=>setZoom(z=>Math.max(50,z-25))}>−</button>
            <span className="text-xs">{zoom}%</span>
            <button type="button" className={button} onClick={()=>setZoom(z=>Math.min(250,z+25))}>+</button>
          </div>
        </section>
        <section className={styles.panel} data-mobile-hidden={mobilePanel !== 'text'} aria-label="Extracted text">
          <div className={styles.panelHeader}>
            <strong className="text-sm">Extracted text</strong><span className="flex-1"/>
            <button type="button" className={button} disabled={!lines.length} onClick={()=>navigator.clipboard.writeText(text).catch(()=>setError('Copy failed. Export TXT instead.'))}>Copy</button>
          </div>
          <div className={styles.stats}>
            {([['Lines',result?lines.length:'—'],['Columns (estimate)',result?result.columns:'—'],['Model confidence',result?(confidence*100).toFixed(1)+'%':'—'],['Time',result?(result.elapsed/1000).toFixed(2)+'s':'—']] as const).map(([label,value])=><div key={label} className="liquid-glass-control rounded-xl p-2"><div className="text-[10px] text-muted-foreground">{label}</div><strong className="text-sm tabular-nums">{value}</strong></div>)}
          </div>
          <div className={styles.tabs}>
            {(['text','lines','markdown','json'] as const).map(m=><button key={m} type="button" className={button} aria-pressed={mode===m} data-active={mode===m} onClick={()=>setMode(m)}>{m==='text'?'Full text':m==='lines'?'Line by line':m==='json'?'JSON':'Markdown'}</button>)}
          </div>
          <div className={styles.output}>
            {!result ? <p className="p-6 text-xs text-muted-foreground">{busy?progress:'Extract a page to see its text.'}</p> : mode==='lines' ?
              lines.map(line=><div key={line.id} id={'ocr-line-'+line.id} className={styles.line} data-selected={selected===line.id}>
                <div className="flex justify-between text-[10px] text-muted-foreground"><span>#{line.id+1}</span><span>{(line.confidence*100).toFixed(1)}%</span></div>
                <textarea aria-label={'Edit line '+(line.id+1)} dir="auto" rows={2} value={line.text} onFocus={()=>setSelected(line.id)} onChange={e=>edit(line.id,e.target.value)} className={styles.lineText}/>
              </div>) : <pre dir={mode==='json'?'ltr':'auto'} className={styles.fullText}>{mode==='json'?JSON.stringify({page,...result},null,2):mode==='markdown'?lines.map(l=>l.text).join('\n\n'):text}</pre>}
          </div>
          <div className={styles.panelHeader}>
            {(['txt','md','json'] as const).map(format=><button key={format} type="button" className={button} disabled={!lines.length} onClick={()=>exportResult(format)}>{format.toUpperCase()}</button>)}
          </div>
        </section>
      </div>
      <div className="flex items-center gap-2 px-3 text-xs text-muted-foreground"><FacetedGlyph kind="lock" size={12}/> Local OCR · files are never uploaded · page results are not saved after navigation</div>
    </div>
  )
}
