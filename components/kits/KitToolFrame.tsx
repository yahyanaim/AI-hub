'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import dynamic from 'next/dynamic'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import { KIT_CATEGORIES, KITS, kitHref } from '@/lib/kits/catalog'
import { RECENT_KITS, readKitList, saveKitList } from '@/lib/kits/preferences'
import type { Kit } from '@/lib/kits/types'
import { KitWorkspace } from './KitWorkspace'
import { KitLatexWorkbench } from './KitLatexWorkbench'
import { KitActions } from './KitActions'
import styles from './workbench.module.css'
import { IMAGE_TOOL_WORKBENCH_SLUGS } from '@/lib/kits/image-tools/config'
import { FILE_TOOL_WORKBENCH_SLUGS } from '@/lib/kits/file-tools/fields'
import { BUSINESS_DOCUMENT_SLUGS } from '@/lib/kits/document-parity/model'
const OcrWorkbench = dynamic(
  () => import('./ocr/OcrWorkbench').then((module) => module.OcrWorkbench),
  { ssr: false, loading: () => <p className="p-6 text-sm text-muted-foreground">Opening OCR Studio…</p> },
)
const MeetingStudio = dynamic(() => import('./meeting/MeetingStudio'), {
  ssr: false,
  loading: () => <p className="p-6 text-sm text-muted-foreground">Opening Meeting Studio…</p>,
})
const TotpWorkbench = dynamic(
  () => import('./developer-tools/TotpWorkbench').then((module) => module.TotpWorkbench),
  { ssr: false },
)
const ChmodWorkbench = dynamic(
  () => import('./developer-tools/ChmodWorkbench').then((module) => module.ChmodWorkbench),
  { ssr: false },
)
const FileToolsWorkbench = dynamic(
  () => import('./file-tools/FileToolsWorkbench').then((module) => module.FileToolsWorkbench),
  { ssr: false },
)

const ImageToolsWorkbench = dynamic(
  () => import('./image-tools/ImageToolsWorkbench').then((module) => module.ImageToolsWorkbench),
  { ssr: false },
)
const PrintDocumentWorkbench = dynamic(
  () =>
    import('./pdf-tools/PrintDocumentWorkbench').then((module) => module.PrintDocumentWorkbench),
  { ssr: false },
)

const PdfViewerWorkbench = dynamic(
  () => import('./pdf-tools/PdfViewerWorkbench').then((module) => module.PdfViewerWorkbench),
  { ssr: false },
)

const PdfEditorWorkbench = dynamic(
  () => import('./PdfEditorWorkbench').then((module) => module.PdfEditorWorkbench),
  {
    ssr: false,
    loading: () => <p className="p-6 text-sm text-muted-foreground">Opening PDF editor…</p>,
  },
)
const ImageEditorWorkbench = dynamic(
  () => import('./ImageEditorWorkbench').then((module) => module.ImageEditorWorkbench),
  {
    ssr: false,
    loading: () => <p className="p-6 text-sm text-muted-foreground">Opening image editor…</p>,
  },
)
const DataStudioWorkbench = dynamic(
  () => import('./DataStudioWorkbench').then((module) => module.DataStudioWorkbench),
  {
    ssr: false,
    loading: () => <p className="p-6 text-sm text-muted-foreground">Opening data studio…</p>,
  },
)
const SpreadsheetEditorWorkbench = dynamic(
  () => import('./office/SpreadsheetEditorWorkbench').then((module) => module.SpreadsheetEditorWorkbench),
  {
    ssr: false,
    loading: () => <p className="p-6 text-sm text-muted-foreground">Opening Excel &amp; Table Editor…</p>,
  },
)
const WordEditorWorkbench = dynamic(
  () => import('./office/WordEditorWorkbench').then((module) => module.WordEditorWorkbench),
  {
    ssr: false,
    loading: () => <p className="p-6 text-sm text-muted-foreground">Opening Word &amp; Document Editor…</p>,
  },
)
const CraftWasmWorkbench = dynamic(
  () => import('./office/CraftWasmWorkbench').then((module) => module.CraftWasmWorkbench),
  {
    ssr: false,
    loading: () => <p className="p-6 text-sm text-muted-foreground">Opening ArtCraft studio…</p>,
  },
)
const ESignStudioWorkbench = dynamic(
  () => import('./office/ESignStudioWorkbench').then((module) => module.ESignStudioWorkbench),
  {
    ssr: false,
    loading: () => <p className="p-6 text-sm text-muted-foreground">Opening E-Sign &amp; Stamp Studio…</p>,
  },
)
const WatermarkRemoverWorkbench = dynamic(
  () => import('./image-tools/WatermarkRemoverWorkbench').then((module) => module.WatermarkRemoverWorkbench),
  {
    ssr: false,
    loading: () => <p className="p-6 text-sm text-muted-foreground">Opening Watermark Remover…</p>,
  },
)
const BusinessDocumentWorkbench = dynamic(
  () => import('./business/BusinessDocumentWorkbench').then((module) => module.BusinessDocumentWorkbench),
  {
    ssr: false,
    loading: () => <p className="p-6 text-sm text-muted-foreground">Opening Document Studio…</p>,
  },
)
const TiScientificCalculatorWorkbench = dynamic(
  () =>
    import('./calculator/TiScientificCalculatorWorkbench').then(
      (module) => module.TiScientificCalculatorWorkbench,
    ),
  {
    ssr: false,
    loading: () => <p className="p-6 text-sm text-muted-foreground">Opening TI-84 Pro Calculator…</p>,
  },
)
const ArchifyStudioWorkbench = dynamic(
  () =>
    import('./developer/ArchifyStudioWorkbench').then((module) => module.ArchifyStudioWorkbench),
  {
    ssr: false,
    loading: () => <p className="p-6 text-sm text-muted-foreground">Opening Archify Conception Studio…</p>,
  },
)
const CodeEditorWorkbench = dynamic(
  () =>
    import('./developer/CodeEditorWorkbench').then((module) => module.CodeEditorWorkbench),
  {
    ssr: false,
    loading: () => <p className="p-6 text-sm text-muted-foreground">Opening VS Code AI Studio…</p>,
  },
)

export function KitToolFrame({ kit }: { kit: Kit }) {
  const category = KIT_CATEGORIES.find((item) => item.slug === kit.category)!
  const [relatedOpen, setRelatedOpen] = useState(false)
  const [status, setStatus] = useState('Ready')
  const [toolbar, setToolbar] = useState<HTMLDivElement | null>(null)
  const [useLiteCraft, setUseLiteCraft] = useState(false)
  const requestTool = kit.slug === 'http-client'
  useEffect(() => {
    setUseLiteCraft(false)
    saveKitList(
      RECENT_KITS,
      [kit.slug, ...readKitList(RECENT_KITS).filter((slug) => slug !== kit.slug)].slice(0, 24),
    )
  }, [kit.slug])
  if (kit.slug === 'meeting-studio') return <MeetingStudio kit={kit} />
  return (
    <section className={styles.toolFrame} aria-label={`${kit.name} workspace`}>
      <header className={styles.toolHeader}>
        <span className="liquid-glass-control flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-brand-orange">
          <FacetedGlyph kind={category.icon} size={20} />
        </span>
        <div className={styles.toolTitle}>
          <nav aria-label="Breadcrumb">
            <Link href={`/kits/${kit.category}`}>{category.name}</Link>
          </nav>
          <h1>{kit.name}</h1>
        </div>
        <KitActions kit={kit} />
        <button
          type="button"
          onClick={() => setRelatedOpen((value) => !value)}
          aria-label="Related tools"
          aria-expanded={relatedOpen}
          aria-controls="kit-related-tools"
          className={styles.relatedButton}
        >
          <FacetedGlyph kind="grid" size={14} />
          <span>Related</span>
        </button>
        <div ref={setToolbar} className={styles.headerActions} aria-label="Tool actions" />
        <span className={styles.localBadge}>
          <FacetedGlyph kind={requestTool ? 'link' : 'lock'} size={10} />
          <span>{requestTool ? 'Browser request' : 'Local'}</span>
        </span>
      </header>
      {relatedOpen && (
        <nav id="kit-related-tools" aria-label="Related tools" className={styles.relatedPanel}>
          <div className="mb-3 flex items-center justify-between gap-4">
            <h2 className="text-sm font-semibold">More {category.name.toLowerCase()} tools</h2>
            <button
              type="button"
              aria-label="Close related tools"
              onClick={() => setRelatedOpen(false)}
              className={styles.iconButton}
            >
              <FacetedGlyph kind="close" size={13} />
            </button>
          </div>
          <div className="grid gap-1 sm:grid-cols-2">
            {KITS.filter((item) => item.category === kit.category && item.slug !== kit.slug)
              .slice(0, 16)
              .map((item) => (
                <Link
                  key={item.slug}
                  href={kitHref(item)}
                  prefetch={false}
                  className="rounded-lg px-3 py-2 text-xs hover:bg-secondary/70"
                >
                  {item.name}
                </Link>
              ))}
          </div>
          <Link
            href={`/kits/${kit.category}`}
            className="mt-4 inline-flex text-xs font-semibold text-brand-orange"
          >
            All {category.name.toLowerCase()} tools →
          </Link>
        </nav>
      )}
      <div className={styles.workspaceBody}>
        {kit.slug === 'ocr-studio' ? (
          <OcrWorkbench toolbarTarget={toolbar} onStatusChange={setStatus} />
        ) : kit.slug === 'esign-studio' ? (
          <ESignStudioWorkbench toolbarTarget={toolbar} onStatusChange={setStatus} />
        ) : kit.slug === 'spreadsheet-editor' ? (
          useLiteCraft ? (
            <SpreadsheetEditorWorkbench
              toolbarTarget={toolbar}
              onStatusChange={setStatus}
              onSwitchCraft={() => setUseLiteCraft(false)}
            />
          ) : (
            <CraftWasmWorkbench
              key="gridcraft"
              app="gridcraft"
              toolbarTarget={toolbar}
              onStatusChange={setStatus}
              onSwitchLite={() => setUseLiteCraft(true)}
              liteLabel="Quick Lite Editor"
            />
          )
        ) : kit.slug === 'word-editor' ? (
          useLiteCraft ? (
            <WordEditorWorkbench
              toolbarTarget={toolbar}
              onStatusChange={setStatus}
              onSwitchCraft={() => setUseLiteCraft(false)}
            />
          ) : (
            <CraftWasmWorkbench
              key="wordcraft"
              app="wordcraft"
              toolbarTarget={toolbar}
              onStatusChange={setStatus}
              onSwitchLite={() => setUseLiteCraft(true)}
              liteLabel="Quick Lite Editor"
            />
          )
        ) : kit.slug === 'pdf-editor' ? (
          useLiteCraft ? (
            <PdfEditorWorkbench
              key={kit.slug}
              kit={kit}
              toolbarTarget={toolbar}
              onStatusChange={setStatus}
              onSwitchCraft={() => setUseLiteCraft(false)}
            />
          ) : (
            <CraftWasmWorkbench
              key="pdfcraft"
              app="pdfcraft"
              toolbarTarget={toolbar}
              onStatusChange={setStatus}
              onSwitchLite={() => setUseLiteCraft(true)}
              liteLabel="Quick Lite Editor"
            />
          )
        ) : kit.slug === 'presentation-editor' ? (
          <CraftWasmWorkbench
            key="deckcraft"
            app="deckcraft"
            toolbarTarget={toolbar}
            onStatusChange={setStatus}
          />
        ) : kit.slug === 'ui-design-studio' ? (
          <CraftWasmWorkbench
            key="figcraft"
            app="figcraft"
            toolbarTarget={toolbar}
            onStatusChange={setStatus}
          />
        ) : kit.slug === 'architecture-studio' ? (
          <ArchifyStudioWorkbench toolbarTarget={toolbar} onStatusChange={setStatus} />
        ) : kit.slug === 'code-editor' ? (
          <CodeEditorWorkbench toolbarTarget={toolbar} onStatusChange={setStatus} />
        ) : BUSINESS_DOCUMENT_SLUGS.includes(kit.slug) ? (
          <BusinessDocumentWorkbench
            key={kit.slug}
            slug={kit.slug}
            toolbarTarget={toolbar}
            onStatusChange={setStatus}
          />
        ) : kit.slug === 'scientific-calculator-pro' || kit.slug === 'scientific-calculator' ? (
          <TiScientificCalculatorWorkbench
            key={kit.slug}
            toolbarTarget={toolbar}
            onStatusChange={setStatus}
          />
        ) : kit.slug === 'image-watermark-remover' ? (
          <WatermarkRemoverWorkbench toolbarTarget={toolbar} onStatusChange={setStatus} />
        ) : kit.slug === 'latex-editor' ? (
          <KitLatexWorkbench />
        ) : kit.slug === 'totp-generator' ? (
          <TotpWorkbench kit={kit} toolbarTarget={toolbar} onStatusChange={setStatus} />
        ) : kit.slug === 'chmod-calculator' ? (
          <ChmodWorkbench kit={kit} toolbarTarget={toolbar} onStatusChange={setStatus} />
        ) : FILE_TOOL_WORKBENCH_SLUGS.includes(kit.slug) ? (
          <FileToolsWorkbench
            key={kit.slug}
            kit={kit}
            toolbarTarget={toolbar}
            onStatusChange={setStatus}
          />
        ) : IMAGE_TOOL_WORKBENCH_SLUGS.has(kit.slug) ? (
          <ImageToolsWorkbench
            key={kit.slug}
            kit={kit}
            toolbarTarget={toolbar}
            onStatusChange={setStatus}
          />
        ) : ['pdf-viewer', 'pdf-presentation', 'pdf-screenshot', 'pdf-compare'].includes(
            kit.slug,
          ) ? (
          <PdfViewerWorkbench
            key={kit.slug}
            kit={kit}
            toolbarTarget={toolbar}
            onStatusChange={setStatus}
          />
        ) : ['text-to-pdf', 'html-to-pdf', 'markdown-to-pdf', 'docx-to-pdf', 'xlsx-to-pdf'].includes(kit.slug) ? (
          <PrintDocumentWorkbench
            key={kit.slug}
            kit={kit}
            toolbarTarget={toolbar}
            onStatusChange={setStatus}
          />
        ) : ['csv-studio', 'json-studio', 'json-viewer'].includes(kit.slug) ? (
          <DataStudioWorkbench
            key={kit.slug}
            kit={kit}
            toolbarTarget={toolbar}
            onStatusChange={setStatus}
          />
        ) : ['photo-editor', 'screenshot-studio'].includes(kit.slug) ? (
          <ImageEditorWorkbench
            key={kit.slug}
            kit={kit}
            toolbarTarget={toolbar}
            onStatusChange={setStatus}
          />
        ) : [
            'pdf-editor',
            'pdf-studio',
            'pdf-annotate',
            'pdf-sign',
            'pdf-organizer',
            'pdf-merge',
            'pdf-reorder',
            'pdf-redact',
          ].includes(kit.slug) ? (
          <PdfEditorWorkbench
            key={kit.slug}
            kit={kit}
            toolbarTarget={toolbar}
            onStatusChange={setStatus}
          />
        ) : (
          <KitWorkspace
            key={kit.slug}
            kit={kit}
            toolbarTarget={toolbar}
            onStatusChange={setStatus}
          />
        )}
      </div>
      {kit.slug !== 'latex-editor' && (
        <footer className={styles.workspaceStatus}>
          <span role="status" className="flex min-w-0 items-center gap-2">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-brand-orange/70" />
            <span className="truncate">{status}</span>
          </span>
          <span>
            {requestTool
              ? 'Requests go only to the endpoint you choose'
              : 'Runs in your browser · Files stay on this device'}
          </span>
        </footer>
      )}
    </section>
  )
}
