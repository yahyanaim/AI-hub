/* eslint-disable @next/next/no-img-element -- Outputs are local Blob URLs. */
'use client'

import dynamic from 'next/dynamic'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import type { Kit, KitResult } from '@/lib/kits/types'
import styles from './workbench.module.css'

export const KitPDFPreview = dynamic(() => import('./PDFPreview'), {
  ssr: false,
  loading: () => <p className="p-6 text-xs text-muted-foreground">Opening PDF…</p>,
})
export function KitResultView({
  kit,
  result,
  urls,
}: {
  kit: Kit
  result: KitResult
  urls: string[]
}) {
  const previewIndex =
    result.files?.findIndex((file) =>
      file.blob.type.startsWith(
        result.preview === 'audio' ? 'audio/' : result.preview === 'video' ? 'video/' : 'image/',
      ),
    ) ?? -1
  const pdfIndex = result.files?.findIndex((file) => file.blob.type === 'application/pdf') ?? -1
  let metrics: [string, unknown][] | undefined
  if (kit.engine === 'calculator' && result.text) {
    try {
      const value: unknown = JSON.parse(result.text)
      if (
        value &&
        typeof value === 'object' &&
        !Array.isArray(value) &&
        Object.values(value).every((item) => ['number', 'string', 'boolean'].includes(typeof item))
      )
        metrics = Object.entries(value)
    } catch {}
  }
  return (
    <div className={styles.output}>
      {previewIndex >= 0 && (
        <div className={styles.outputMedia}>
          {result.preview === 'audio' ? (
            <audio controls src={urls[previewIndex]} className="w-full max-w-2xl" />
          ) : result.preview === 'video' ? (
            <video controls playsInline src={urls[previewIndex]} />
          ) : (
            <img src={urls[previewIndex]} alt={kit.name + ' result'} />
          )}
        </div>
      )}
      {pdfIndex >= 0 && result.files?.[pdfIndex] && (
        <div className="min-h-0 flex-1 overflow-auto p-4">
          <KitPDFPreview file={result.files[pdfIndex]!.blob} />
        </div>
      )}
      {result.html && (
        <iframe
          title={kit.name + ' preview'}
          sandbox={
            kit.slug === 'javascript-playground' || kit.slug === 'html-playground'
              ? 'allow-scripts'
              : ''
          }
          srcDoc={
            '<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; img-src data: blob:; font-src data:"><style>body{margin:16px;color:#172033;font-family:system-ui;overflow-wrap:anywhere}</style>' +
            result.html
          }
          className={styles.outputPreview}
        />
      )}
      {result.markdown && (
        <div className="flex-1 space-y-3 overflow-auto p-6 text-sm [&_h1]:text-2xl [&_h2]:text-xl [&_pre]:overflow-auto [&_pre]:bg-secondary [&_pre]:p-3 [&_a]:text-brand-orange">
          <ReactMarkdown remarkPlugins={[remarkGfm]}>{result.markdown}</ReactMarkdown>
        </div>
      )}
      {metrics ? (
        <dl className={styles.resultMetrics}>
          {metrics.map(([key, value]) => (
            <div className={styles.metric} key={key}>
              <dt>
                {key
                  .replace(/([a-z])([A-Z])/g, '$1 $2')
                  .replace(/^./, (letter) => letter.toUpperCase())}
              </dt>
              <dd>{String(value)}</dd>
            </div>
          ))}
        </dl>
      ) : (
        result.text !== undefined && (
          <pre className={styles.outputText}>{result.text || 'No matches found.'}</pre>
        )
      )}
      {!!result.files?.length &&
        (result.files.length > 1 || (previewIndex < 0 && pdfIndex < 0)) && (
          <div className={styles.fileList}>
            {result.files.slice(0, 12).map((file, index) => (
              <a key={index} href={urls[index]} download={file.name} className={styles.fileItem}>
                <FacetedGlyph kind="download" size={15} />
                <span className="min-w-0 flex-1 truncate">{file.name}</span>
                <span className="text-[10px] text-muted-foreground">
                  {(file.blob.size / 1024).toFixed(1)} KB
                </span>
              </a>
            ))}
          </div>
        )}
    </div>
  )
}
