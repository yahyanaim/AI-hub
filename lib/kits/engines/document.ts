import type { KitInput, KitResult } from '../types'
import { BUSINESS_DOCUMENT_SLUGS } from '../document-parity/model'
import { renderBusinessDocument } from '../document-parity/render'

export const DOCUMENT_SLUGS = BUSINESS_DOCUMENT_SLUGS
export async function runDocument(slug: string, input: KitInput): Promise<KitResult> {
  return renderBusinessDocument(slug, input)
}
