import type { KitInput, KitResult } from '../types'
import { businessDocument } from './model'
import { documentTypography, type DocumentRenderOptions } from './fonts'

export async function renderBusinessDocument(
  slug: string,
  input: KitInput,
  options: DocumentRenderOptions = {},
): Promise<KitResult> {
  const model = businessDocument(slug, input),
    { jsPDF } = await import('jspdf'),
    doc = new jsPDF({ unit: 'pt', format: 'a4' })
  const pageWidth = doc.internal.pageSize.getWidth(),
    pageHeight = doc.internal.pageSize.getHeight(),
    left = 40,
    right = pageWidth - 40,
    bottom = pageHeight - 55
  const {
    family,
    wrap: wrapText,
    text,
  } = await documentTypography(doc, JSON.stringify(model), options)
  const clean = (value: string) => value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
  const wrap = (value: string, width: number) => wrapText(clean(value), width)
  const money = (value: number) => `${value.toFixed(2)} ${model.currency}`
  let y = 0
  const header = () => {
    doc.setFillColor(255, 107, 0)
    doc.rect(left, 31, 4, 33, 'F')
    doc.setFont(family, 'bold')
    doc.setFontSize(24)
    doc.setTextColor(255, 107, 0)
    text(model.title, left + 14, 54)
    doc.setTextColor(51, 65, 85)
    doc.setFont(family, 'normal')
    doc.setFontSize(9)
    text(`No. ${clean(model.reference).slice(0, 100)}`, left, 77)
    text(`Issued ${model.date}`, right, 77, { align: 'right' })
    doc.setDrawColor(226, 232, 240)
    doc.line(left, 88, right, 88)
    y = 110
  }
  const newPage = () => {
    doc.addPage()
    header()
  }
  const ensure = (height: number) => {
    if (y + height > bottom) newPage()
  }
  header()
  doc.setProperties({
    title: model.title + ' ' + model.reference,
    creator: 'AIHubTools Kits',
    subject: model.title,
    author: model.business,
  })
  doc.setFontSize(11)
  doc.setFont(family, 'bold')
  const sender = wrap(model.business, 235),
    recipient = wrap(`${model.recipientLabel}: ${model.customer || '—'}`, 235)
  for (let index = 0; index < Math.max(sender.length, recipient.length); index++) {
    ensure(16)
    doc.setFont(family, 'bold')
    doc.setFontSize(11)
    if (sender[index]) text(sender[index]!, left, y)
    if (recipient[index]) text(recipient[index]!, 320, y)
    y += 14
  }
  y += 8
  doc.setFont(family, 'normal')
  doc.setFontSize(9)
  const addressFrom = wrap(model.businessAddress, 235),
    addressTo = wrap(model.customerAddress, 235)
  for (
    let index = 0;
    index <
    Math.max(
      model.businessAddress ? addressFrom.length : 0,
      model.customerAddress ? addressTo.length : 0,
    );
    index++
  ) {
    ensure(14)
    doc.setFont(family, 'normal')
    doc.setFontSize(9)
    if (model.businessAddress && addressFrom[index]) text(addressFrom[index]!, left, y)
    if (model.customerAddress && addressTo[index]) text(addressTo[index]!, 320, y)
    y += 12
  }
  y += 14
  for (const [label, value] of model.details) {
    const lines = wrap(`${label}: ${value}`, right - left)
    for (const line of lines) {
      ensure(16)
      text(line, left, y)
      y += 13
    }
    y += 4
  }
  y += 10
  const expense = slug === 'expense-report',
    hourly = slug === 'invoice-hours',
    purchase = slug === 'purchase-order'
  const columns = expense
    ? [
        { label: 'Date', x: left, width: 78 },
        { label: 'Category / expense', x: 124, width: 320 },
        { label: 'Amount', x: right, width: 95, right: true },
      ]
    : hourly
      ? [
          { label: 'Date', x: left, width: 70 },
          { label: 'Service', x: 116, width: 220 },
          { label: 'Hours', x: 350, width: 42, right: true },
          { label: 'Rate', x: 430, width: 72, right: true },
          { label: 'Amount', x: right, width: 100, right: true },
        ]
      : purchase
        ? [
            { label: 'SKU', x: left, width: 65 },
            { label: 'Description', x: 111, width: 220 },
            { label: 'Qty', x: 350, width: 40, right: true },
            { label: 'Unit price', x: 440, width: 80, right: true },
            { label: 'Amount', x: right, width: 100, right: true },
          ]
        : [
            { label: 'Description', x: left, width: 275 },
            { label: model.quantityLabel, x: 350, width: 40, right: true },
            ...(model.showPrices
              ? [
                  { label: model.priceLabel, x: 440, width: 80, right: true },
                  { label: 'Amount', x: right, width: 100, right: true },
                ]
              : []),
          ]
  const tableHeader = () => {
    ensure(40)
    doc.setFillColor(248, 250, 252)
    doc.rect(left, y - 12, right - left, 25, 'F')
    doc.setFont(family, 'bold')
    doc.setFontSize(9)
    for (const column of columns)
      text(column.label, column.x, y, { align: column.right ? 'right' : 'left' })
    doc.setFont(family, 'normal')
    y += 30
  }
  tableHeader()
  for (const item of model.items) {
    const description = expense
        ? `${item.category || 'General'} — ${item.description}`
        : item.description,
      descriptionColumn = columns[expense ? 1 : hourly ? 1 : purchase ? 1 : 0]!
    const allLines = wrap(description, descriptionColumn.width),
      skuLines = purchase ? wrap(item.sku || '—', 65) : [],
      chunkSize = 20
    while (allLines.length < skuLines.length) allLines.push('')
    for (let offset = 0; offset < allLines.length; offset += chunkSize) {
      const lines = allLines.slice(offset, offset + chunkSize),
        height = Math.max(28, lines.length * 12 + 14)
      if (y + height > bottom) {
        newPage()
        tableHeader()
      }
      doc.setFontSize(9)
      doc.setTextColor(51, 65, 85)
      text(lines, descriptionColumn.x, y)
      if (offset === 0) {
        if (expense) {
          text(item.date || model.date, left, y)
          text(money(item.total), right, y, { align: 'right' })
        } else if (hourly) {
          text(item.date || model.date, left, y)
          text(String(Number(item.quantity.toFixed(4))), 350, y, { align: 'right' })
          text(money(item.price), 430, y, { align: 'right' })
          text(money(item.total), right, y, { align: 'right' })
        } else {
          text(String(Number(item.quantity.toFixed(4))), 350, y, { align: 'right' })
          if (model.showPrices) {
            text(money(item.price), 440, y, { align: 'right' })
            text(money(item.total), right, y, { align: 'right' })
          }
        }
      }
      if (purchase && skuLines.length > offset)
        text(skuLines.slice(offset, offset + chunkSize), left, y)
      y += height
      doc.setDrawColor(226, 232, 240)
      doc.line(left, y - 11, right, y - 11)
    }
  }
  if (model.showPrices) {
    ensure(180)
    y += 12
    doc.setFontSize(10)
    const totalLine = (label: string, value: number, bold = false) => {
      ensure(23)
      doc.setFont(family, bold ? 'bold' : 'normal')
      doc.setFontSize(bold ? 13 : 10)
      text(label, 330, y)
      text(money(value), right, y, { align: 'right' })
      y += bold ? 29 : 22
    }
    totalLine('Subtotal', model.totals.subtotal)
    if (model.totals.discount) totalLine('Discount', -model.totals.discount)
    if (model.totals.tax) totalLine('Tax', model.totals.tax)
    if (model.totals.shipping) totalLine('Shipping', model.totals.shipping)
    totalLine(model.totalLabel, model.totals.total, true)
    if (slug === 'receipt-generator') {
      totalLine('Amount received', model.totals.paid)
      totalLine(
        model.totals.balance < 0 ? 'Change / credit' : 'Balance remaining',
        Math.abs(model.totals.balance),
        true,
      )
    } else if (slug === 'expense-report') {
      totalLine('Advance received', model.totals.paid)
      totalLine(
        model.totals.balance < 0 ? 'Advance to return' : 'Reimbursement due',
        Math.abs(model.totals.balance),
        true,
      )
    } else if (model.totals.paid > 0 && slug !== 'credit-note') {
      totalLine('Already paid', model.totals.paid)
      totalLine(
        model.totals.balance < 0 ? 'Credit balance' : 'Balance due',
        Math.abs(model.totals.balance),
        true,
      )
    }
    if (slug === 'credit-note') {
      doc.setFontSize(10)
      doc.setFont(family, 'bold')
      ensure(24)
      text('Credit applied to the referenced invoice', left, y)
      y += 24
    }
  } else {
    ensure(28)
    doc.setFont(family, 'bold')
    text(
      `Total units: ${model.items.reduce((total, item) => total + item.quantity, 0)}`,
      left,
      y + 10,
    )
    y += 32
  }
  if (slug === 'proforma-invoice') {
    ensure(28)
    doc.setFont(family, 'bold')
    doc.setFontSize(10)
    text('Preliminary invoice for the stated purpose', left, y)
    y += 25
  }
  if (model.notes) {
    y += 12
    doc.setFont(family, 'normal')
    doc.setFontSize(10)
    for (const line of wrap(model.notes, right - left)) {
      ensure(16)
      text(line, left, y)
      y += 14
    }
  }
  const totalPages = doc.getNumberOfPages()
  for (let page = 1; page <= totalPages; page++) {
    doc.setPage(page)
    doc.setFont(family, 'normal')
    doc.setFontSize(8)
    doc.setTextColor(100, 116, 139)
    text(`Page ${page} of ${totalPages}`, right, pageHeight - 25, { align: 'right' })
  }
  return {
    files: [
      {
        name: `${slug.replace(/-generator$/, '')}-${model.reference.replace(/[^a-z0-9_-]/gi, '_').slice(0, 100) || '001'}.pdf`,
        blob: doc.output('blob'),
      },
    ],
  }
}
