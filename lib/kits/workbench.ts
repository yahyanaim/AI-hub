import type { Kit, KitEngine, KitField } from './types'
import { acceptsFiles } from './workspace-config'

export type WorkbenchProfile =
  | 'editor'
  | 'canvas'
  | 'calculator'
  | 'generator'
  | 'document'
  | 'interactive'
const profiles: Record<KitEngine, WorkbenchProfile> = {
  text: 'editor',
  developer: 'editor',
  data: 'editor',
  calculator: 'calculator',
  design: 'canvas',
  image: 'canvas',
  pdf: 'canvas',
  files: 'canvas',
  security: 'generator',
  media: 'canvas',
  document: 'document',
  recorder: 'interactive',
  clock: 'interactive',
}
export function workbenchProfile(kit: Kit): WorkbenchProfile {
  if (
    [
      'browser-info',
      'http-headers-reference',
      'git-commands',
      'ascii-table',
      'regex-library',
    ].includes(kit.slug)
  )
    return 'generator'
  if (
    acceptsFiles(kit) &&
    /file-hash|encrypt-file|decrypt-file|font-inspector|qr-scanner/.test(kit.slug)
  )
    return 'canvas'
  if (/uuid|nanoid|random-string|random-hex|random-base64|secret-generator/.test(kit.slug))
    return 'generator'
  if (/text-to-pdf|markdown-to-pdf|html-to-pdf/.test(kit.slug)) return 'editor'
  return profiles[kit.engine]
}
export function workbenchAction(kit: Kit) {
  if (kit.slug === 'http-client') return 'Send request'
  if (kit.engine === 'calculator') return 'Calculate'
  if (kit.engine === 'document') return 'Create PDF'
  if (/generator|uuid|nanoid|random|passphrase/.test(kit.slug)) return 'Generate'
  if (/validator|validate/.test(kit.slug)) return 'Validate'
  if (/formatter|format/.test(kit.slug)) return 'Format'
  if (/minif/.test(kit.slug)) return 'Minify'
  if (/converter|convert|(?:^|-)to-/.test(kit.slug)) return 'Convert'
  if (kit.engine === 'image') return 'Apply changes'
  if (/merge/.test(kit.slug)) return 'Merge'
  if (/split/.test(kit.slug)) return 'Split'
  return 'Process'
}

export const KIT_SIDEBAR_STARTERS: Record<string, string[]> = {
  images: ['photo-editor', 'image-watermark-remover', 'heic-to-jpg', 'screenshot-studio'],
  pdf: ['pdf-editor', 'esign-studio', 'ocr-studio', 'pdf-to-markdown', 'pdf-compress'],
  data: ['spreadsheet-editor', 'csv-studio', 'json-studio'],
  developer: ['code-editor', 'architecture-studio', 'regex-tester', 'diff-checker'],
  text: ['word-editor', 'latex-editor', 'markdown-editor'],
  design: ['ui-design-studio', 'presentation-editor', 'color-tools', 'gradient-generator'],
  files: ['file-inspector', 'zip-tool', 'batch-images'],
  utilities: ['scientific-calculator-pro', 'unit-converter'],
  business: ['invoice-generator', 'receipt-generator'],
  social: ['social-image-maker', 'social-character-counter'],
  security: ['password-generator', 'encrypt-text'],
  media: ['meeting-studio', 'audio-inspector', 'video-frames'],
}
export type ControlGroup = {
  id: string
  label: string
  icon: 'sliders' | 'grid' | 'activity' | 'edit' | 'download'
  fields: KitField[]
}
export function workbenchControls(kit: Kit, fields: KitField[]): ControlGroup[] {
  if (
    !['photo-editor', 'image-transform', 'screenshot-studio', 'pdf-editor', 'pdf-studio'].includes(
      kit.slug,
    )
  )
    return [{ id: 'settings', label: 'Settings', icon: 'sliders', fields }]
  const definitions: { id: string; label: string; icon: ControlGroup['icon']; keys: string[] }[] =
    kit.engine === 'pdf'
      ? [
          { id: 'pages', label: 'Pages', icon: 'grid', keys: ['pages', 'password'] },
          {
            id: 'annotate',
            label: 'Annotate',
            icon: 'edit',
            keys: ['caption', 'fontSize', 'x', 'y', 'boxWidth'],
          },
        ]
      : [
          {
            id: 'transform',
            label: 'Transform',
            icon: 'sliders',
            keys: ['width', 'height', 'rotation', 'flip'],
          },
          {
            id: 'crop',
            label: 'Crop',
            icon: 'grid',
            keys: ['cropX', 'cropY', 'cropWidth', 'cropHeight'],
          },
          {
            id: 'effects',
            label: 'Effects',
            icon: 'activity',
            keys: ['filter', 'amount', 'background'],
          },
          { id: 'text', label: 'Text', icon: 'edit', keys: ['caption', 'size', 'color'] },
          { id: 'export', label: 'Export', icon: 'download', keys: ['format', 'quality'] },
        ]
  const used = new Set<string>()
  const groups: ControlGroup[] = definitions
    .map((group) => ({
      ...group,
      fields: fields.filter((field) => {
        if (!group.keys.includes(field.key) || used.has(field.key)) return false
        used.add(field.key)
        return true
      }),
    }))
    .filter((group) => group.fields.length > 0)
  const remaining = fields.filter((field) => !used.has(field.key))
  if (remaining.length)
    groups.push({ id: 'more', label: 'More settings', icon: 'sliders', fields: remaining })
  return groups.length ? groups : [{ id: 'settings', label: 'Settings', icon: 'sliders', fields }]
}
