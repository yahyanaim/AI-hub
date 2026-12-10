import type { Metadata } from 'next'
import { KitToolFrame } from '@/components/kits/KitToolFrame'
import type { Kit } from '@/lib/kits/types'

// Preview-only route. Register in the public catalogue after browser/model verification.
export const metadata: Metadata = {
  title: 'OCR Studio — Experimental Preview',
  robots: { index: false, follow: false },
}
const kit: Kit = {
  slug: 'ocr-studio', name: 'OCR Studio', category: 'pdf', engine: 'pdf',
  description: 'Experimental local recognition of printed Persian and Arabic-script documents.',
}
export default function OcrPreviewPage() {
  return <KitToolFrame kit={kit} />
}
