import type { KitInput, KitResult } from '../types'
import { num, opt } from '../common'

export const DOCUMENT_SLUGS =
  'invoice-generator receipt-generator quote-generator bill-generator expense-report packing-slip purchase-order proforma-invoice credit-note'.split(
    ' ',
  )
export async function runDocument(slug: string, input: KitInput): Promise<KitResult> {
  const { jsPDF } = await import('jspdf'),
    doc = new jsPDF({ unit: 'pt', format: 'a4' })
  const title = slug
    .replace(/-generator$/, '')
    .replace(/-/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
  const lines = input.text
    .trim()
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [description, quantity = '1', price = '0'] = line.split('|').map((v) => v.trim())
      const q = Number(quantity),
        p = Number(price)
      if (!Number.isFinite(q) || !Number.isFinite(p))
        throw new Error('Enter each item as Description | Quantity | Unit price.')
      return { description, q, p, total: q * p }
    })
  if (!lines.length) throw new Error('Add at least one item: Description | Quantity | Unit price.')
  const currency = opt(input, 'currency', 'USD'),
    money = (value: number) => `${value.toFixed(2)} ${currency}`
  const pageHeader = () => {
    doc.setFontSize(25)
    doc.setTextColor(255, 107, 0)
    doc.text(title, 40, 55)
    doc.setTextColor(30, 41, 59)
    doc.setFontSize(10)
    doc.text(`${opt(input, 'reference')} · ${opt(input, 'date')}`, 40, 78)
  }
  pageHeader()
  doc.setFontSize(12)
  doc.text(opt(input, 'business'), 40, 113)
  doc.text('To: ' + opt(input, 'customer'), 40, 138)
  let y = 185,
    subtotal = 0
  doc.setFontSize(10)
  for (const line of lines) {
    const wrapped = doc.splitTextToSize(line.description || 'Item', 260) as string[]
    const height = Math.max(28, wrapped.length * 14 + 12)
    if (y + height > 720) {
      doc.addPage()
      pageHeader()
      y = 120
    }
    doc.setDrawColor(220)
    doc.line(40, y - 10, 555, y - 10)
    doc.text(wrapped, 40, y)
    doc.text(String(line.q), 330, y)
    if (slug !== 'packing-slip') {
      doc.text(money(line.p), 390, y)
      doc.text(money(line.total), 555, y, { align: 'right' })
    }
    subtotal += line.total
    y += height
  }
  if (y > 650) {
    doc.addPage()
    pageHeader()
    y = 120
  }
  if (slug !== 'packing-slip') {
    const tax = (subtotal * num(input, 'tax')) / 100
    y += 20
    doc.text('Subtotal: ' + money(subtotal), 555, y, { align: 'right' })
    y += 22
    doc.text(`Tax (${num(input, 'tax')}%): ${money(tax)}`, 555, y, { align: 'right' })
    y += 28
    doc.setFontSize(14)
    doc.text('Total: ' + money(subtotal + tax), 555, y, { align: 'right' })
  }
  if (opt(input, 'notes')) {
    y += 40
    doc.setFontSize(10)
    const notes = doc.splitTextToSize(opt(input, 'notes'), 510) as string[]
    for (const line of notes) {
      if (y > 780) {
        doc.addPage()
        pageHeader()
        y = 120
      }
      doc.text(line, 40, y)
      y += 14
    }
  }
  return {
    files: [
      {
        name: `${slug.replace(/-generator$/, '')}-${opt(input, 'reference', '001').replace(/[^a-z0-9_-]/gi, '_')}.pdf`,
        blob: doc.output('blob'),
      },
    ],
  }
}
