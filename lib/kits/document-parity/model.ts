import type { KitInput } from '../types'
import { num, opt } from '../common'
export type DocumentItem = {
  description: string
  quantity: number
  price: number
  total: number
  date?: string
  category?: string
  sku?: string
}
export type BusinessDocument = {
  kind: string
  title: string
  reference: string
  date: string
  business: string
  businessAddress: string
  customer: string
  customerAddress: string
  recipientLabel: string
  currency: string
  items: DocumentItem[]
  details: [string, string][]
  totals: {
    subtotal: number
    discount: number
    taxable: number
    tax: number
    shipping: number
    total: number
    paid: number
    balance: number
  }
  notes: string
  quantityLabel: string
  priceLabel: string
  totalLabel: string
  showPrices: boolean
}
export const BUSINESS_DOCUMENT_SLUGS =
  'invoice-generator receipt-generator quote-generator bill-generator expense-report packing-slip purchase-order proforma-invoice credit-note invoice-hours'.split(
    ' ',
  )
function dateValue(value: string, label: string) {
  if (value && !/^\d{4}-\d{2}-\d{2}$/.test(value))
    throw new Error(`Use an ISO date (YYYY-MM-DD) for ${label}.`)
  if (value) {
    const date = new Date(value + 'T00:00:00Z')
    if (!Number.isFinite(date.valueOf()) || date.toISOString().slice(0, 10) !== value)
      throw new Error(`Enter a valid ${label}.`)
  }
  return value
}
function amount(value: number, label: string) {
  if (!Number.isFinite(value) || value < 0 || value > 1e12)
    throw new Error(`${label} must be between 0 and 1,000,000,000,000.`)
  return value
}
export function businessDocument(slug: string, input: KitInput): BusinessDocument {
  if (!BUSINESS_DOCUMENT_SLUGS.includes(slug)) throw new Error('Unknown business document.')
  const date = dateValue(opt(input, 'date', new Date().toISOString().slice(0, 10)), 'issue date'),
    currency = opt(input, 'currency', 'USD').toUpperCase()
  if (!/^[A-Z]{3}$/.test(currency))
    throw new Error('Use a three-letter currency code, e.g. USD or MAD.')
  const text = input.text.trim(),
    raw = text ? text.split(/\r?\n/).filter((line) => line.trim()) : []
  if (raw.length > 2000) throw new Error('Use up to 2,000 line items.')
  const items: DocumentItem[] = raw.map((line, index) => {
    const parts = line.split('|').map((value) => value.trim())
    if (slug === 'expense-report' && parts.length >= 4) {
      const [itemDate, category, description, value] = parts
      const price = amount(Number(value), `Expense ${index + 1}`)
      return {
        description: description || 'Expense',
        quantity: 1,
        price,
        total: price,
        date: dateValue(itemDate || date, `expense ${index + 1} date`),
        category: category || 'General',
      }
    }
    if (slug === 'invoice-hours' && parts.length >= 4) {
      const [itemDate, description, hours, rate] = parts
      const quantity = amount(Number(hours), `Hours for item ${index + 1}`),
        price = amount(Number(rate), `Rate for item ${index + 1}`)
      return {
        description: description || 'Professional services',
        quantity,
        price,
        total: quantity * price,
        date: dateValue(itemDate || date, `timesheet ${index + 1} date`),
      }
    }
    const po = slug === 'purchase-order' && parts.length >= 4,
      description = parts[po ? 1 : 0] || 'Item',
      quantity = amount(Number(parts[po ? 2 : 1] ?? 1), `Quantity for item ${index + 1}`),
      price = amount(Number(parts[po ? 3 : 2] ?? 0), `Price for item ${index + 1}`)
    return {
      description,
      quantity,
      price,
      total: quantity * price,
      ...(po ? { sku: parts[0] } : {}),
      ...(slug === 'expense-report'
        ? { date, category: opt(input, 'expenseCategory', 'General') }
        : {}),
    }
  })
  if (slug === 'invoice-hours' && !items.length) {
    const hours =
        amount(num(input, 'hours', 8), 'Hours') + amount(num(input, 'minutes', 0), 'Minutes') / 60,
      price = amount(num(input, 'rate', 50), 'Hourly rate')
    items.push({
      description: opt(input, 'service', 'Professional services'),
      quantity: hours,
      price,
      total: hours * price,
      date,
    })
  }
  if (!items.length) throw new Error('Add at least one line item.')
  if (
    items.some(
      (item) =>
        item.description.length > 2000 ||
        (item.sku?.length || 0) > 1000 ||
        !Number.isFinite(item.total) ||
        item.total > 1e12,
    )
  )
    throw new Error('A line item is too large. Use shorter descriptions/SKUs and smaller amounts.')
  const subtotal = items.reduce((total, item) => total + item.total, 0),
    discountValue = amount(num(input, 'discount', 0), 'Discount'),
    discountType = opt(input, 'discountType', 'percent')
  if (
    !['percent', 'amount'].includes(discountType) ||
    (discountType === 'percent' && discountValue > 100)
  )
    throw new Error('Use a discount of 0–100% or a fixed amount.')
  const discount = discountType === 'percent' ? (subtotal * discountValue) / 100 : discountValue
  if (discount > subtotal) throw new Error('Discount cannot exceed the subtotal.')
  const taxable = subtotal - discount,
    taxRate = amount(num(input, 'tax', 0), 'Tax rate')
  if (taxRate > 100) throw new Error('Use a tax rate between 0 and 100%.')
  const tax = (taxable * taxRate) / 100,
    shipping = [
      'purchase-order',
      'proforma-invoice',
      'invoice-generator',
      'bill-generator',
    ].includes(slug)
      ? amount(num(input, 'shipping', 0), 'Shipping')
      : 0,
    total = taxable + tax + shipping
  if (!Number.isFinite(total) || total > 1e12) throw new Error('The document total is too large.')
  const paid =
      slug === 'expense-report'
        ? amount(num(input, 'advance', 0), 'Advance')
        : opt(input, 'paid') === ''
          ? slug === 'receipt-generator'
            ? total
            : 0
          : amount(num(input, 'paid', 0), 'Paid amount'),
    balance = total - paid
  const titles: Record<string, string> = {
    'invoice-generator': 'Invoice',
    'receipt-generator': 'Payment Receipt',
    'quote-generator': 'Quote / Estimate',
    'bill-generator': 'Bill',
    'expense-report': 'Expense Report',
    'packing-slip': 'Packing Slip',
    'purchase-order': 'Purchase Order',
    'proforma-invoice': 'Proforma Invoice',
    'credit-note': 'Credit Note',
    'invoice-hours': 'Timesheet Invoice',
  }
  const details: [string, string][] = []
  const add = (label: string, key: string) => {
    const value = opt(input, key)
    if (value) details.push([label, value])
  }
  if (['invoice-generator', 'bill-generator', 'invoice-hours'].includes(slug)) {
    const due = dateValue(opt(input, 'dueDate'), 'due date')
    if (due) details.push(['Due date', due])
    add('Payment terms', 'paymentTerms')
  }
  if (slug === 'quote-generator') {
    const valid = dateValue(opt(input, 'validUntil'), 'valid-until date')
    if (valid) details.push(['Valid until', valid])
    add('Project', 'project')
    add('Terms', 'quoteTerms')
  }
  if (slug === 'receipt-generator') {
    add('Payment method', 'paymentMethod')
    add('Transaction reference', 'transaction')
    add('Received by', 'receivedBy')
    add('Related invoice', 'invoiceReference')
  }
  if (slug === 'expense-report') {
    add('Employee', 'employee')
    add('Department', 'department')
    add('Approver', 'approver')
    const from = dateValue(opt(input, 'periodStart'), 'period start'),
      to = dateValue(opt(input, 'periodEnd'), 'period end')
    if (from && to && to < from) throw new Error('The expense period end must be after its start.')
    if (from || to) details.push(['Reporting period', [from, to].filter(Boolean).join(' to ')])
    add('Reimbursement method', 'reimbursementMethod')
  }
  if (slug === 'purchase-order') {
    add('Delivery address', 'deliveryAddress')
    const required = dateValue(opt(input, 'requiredDate'), 'required delivery date')
    if (required) details.push(['Required by', required])
    add('Shipping method', 'shippingMethod')
    add('Payment terms', 'paymentTerms')
    add('Buyer contact', 'buyerContact')
  }
  if (slug === 'proforma-invoice') {
    details.push(['Purpose', opt(input, 'purpose', 'Quotation')])
    add('Country of origin', 'originCountry')
    add('Incoterms', 'incoterms')
    add('Delivery terms', 'deliveryTerms')
    const valid = dateValue(opt(input, 'validUntil'), 'valid-until date')
    if (valid) details.push(['Valid until', valid])
  }
  if (slug === 'credit-note') {
    add('Original invoice', 'invoiceReference')
    add('Reason for credit', 'creditReason')
    details.push(['Credit treatment', opt(input, 'creditTreatment', 'Refund')])
    add('Refund method', 'refundMethod')
  }
  if (slug === 'packing-slip') {
    add('Order reference', 'orderReference')
    add('Shipment reference', 'shipmentReference')
    add('Ship to', 'deliveryAddress')
    add('Shipping method', 'shippingMethod')
  }
  const business = opt(input, 'business', 'Your business'),
    customer = opt(input, 'customer'),
    businessAddress = opt(input, 'businessAddress'),
    customerAddress = opt(input, 'customerAddress'),
    notes = opt(input, 'notes')
  if (opt(input, 'reference', '001').length > 100)
    throw new Error('Use a document number of up to 100 characters.')
  if (
    [business, customer, businessAddress, customerAddress, ...details.flatMap((pair) => pair)].some(
      (value) => value.length > 1000,
    ) ||
    notes.length > 10000
  )
    throw new Error('Keep names and detail fields below 1,000 characters, and notes below 10,000.')
  return {
    kind: slug,
    title: titles[slug]!,
    reference: opt(input, 'reference', '001'),
    date,
    business,
    businessAddress,
    customer,
    customerAddress,
    recipientLabel:
      slug === 'purchase-order' ? 'Supplier' : slug === 'expense-report' ? 'Reimburse to' : 'To',
    currency,
    items,
    details,
    totals: { subtotal, discount, taxable, tax, shipping, total, paid, balance },
    notes,
    quantityLabel: slug === 'invoice-hours' ? 'Hours' : 'Qty',
    priceLabel: slug === 'invoice-hours' ? 'Hourly rate' : 'Unit price',
    totalLabel:
      slug === 'credit-note'
        ? 'Credit issued'
        : slug === 'expense-report'
          ? 'Total expenses'
          : slug === 'receipt-generator'
            ? 'Receipt total'
            : 'Total',
    showPrices: slug !== 'packing-slip',
  }
}
