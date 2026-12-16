export type DocTemplate = 'classic' | 'modern' | 'minimal'
export type DocPaper = 'A4' | 'Letter'
export type DocStamp = 'none' | 'paid' | 'unpaid' | 'partial' | 'overdue'
export type PaymentQrMode = 'none' | 'link' | 'upi'

export interface DocLineItem {
  id: string
  description: string
  qty: number
  price: number
  unit?: string
  discount?: number
  taxRate?: number
}

export interface DocTaxRow {
  id: string
  name: string
  rate: number
}

export interface DocCustomField {
  id: string
  label: string
  value: string
}

export interface DocParty {
  name: string
  address: string
  taxId: string
}

export interface DocDraft {
  id: string
  slug: string
  docNumber: string
  date: string
  dueDate: string
  paymentTerms: string
  reference: string
  currency: string
  locale: string
  stamp: DocStamp
  paper: DocPaper
  template: DocTemplate
  accent: string
  logoDataUrl: string
  qtyLabel: string
  perLineExtras: boolean
  showTotalInWords: boolean
  from: DocParty
  to: DocParty
  items: DocLineItem[]
  taxes: DocTaxRow[]
  pricesIncludeTax: boolean
  discount: number
  discountType: 'percent' | 'amount'
  shipping: number
  amountPaid: number
  paymentDetails: string
  qrMode: PaymentQrMode
  qrLink: string
  upiId: string
  customFields: DocCustomField[]
  signerName: string
  signatureDataUrl: string
  notes: string
  terms: string
  updatedAt: number
}

export interface DocKindConfig {
  slug: string
  proTitle: string
  docTitle: string
  prefix: string
  fromLabel: string
  toLabel: string
  dateLabel: string
  dueLabel: string
  defaultQtyLabel: string
  showPrices: boolean
  showTaxSection: boolean
  showPaymentSection: boolean
  defaultNotes: string
  defaultTerms: string
  sampleItems: Omit<DocLineItem, 'id'>[]
}

export const DOC_KINDS: Record<string, DocKindConfig> = {
  'invoice-generator': {
    slug: 'invoice-generator',
    proTitle: 'Invoice Pro',
    docTitle: 'INVOICE',
    prefix: 'INV',
    fromLabel: 'From',
    toLabel: 'Bill to',
    dateLabel: 'Issue date',
    dueLabel: 'Due date',
    defaultQtyLabel: 'Qty',
    showPrices: true,
    showTaxSection: true,
    showPaymentSection: true,
    defaultNotes: 'Thank you for your business.',
    defaultTerms: 'Payment is due within 14 days of invoice date.',
    sampleItems: [
      { description: 'UI/UX Design & Architecture', qty: 1, price: 2400, unit: 'project' },
      { description: 'Brand Identity & Vector Assets', qty: 1, price: 900, unit: 'pack' },
      { description: 'Cloud Hosting & Support (12 months)', qty: 12, price: 25, unit: 'mo' },
    ],
  },
  'receipt-generator': {
    slug: 'receipt-generator',
    proTitle: 'Receipt Pro',
    docTitle: 'PAYMENT RECEIPT',
    prefix: 'RCPT',
    fromLabel: 'Issued by',
    toLabel: 'Received from',
    dateLabel: 'Payment date',
    dueLabel: 'Reference date',
    defaultQtyLabel: 'Qty',
    showPrices: true,
    showTaxSection: true,
    showPaymentSection: true,
    defaultNotes: 'Payment received in full. Thank you!',
    defaultTerms: 'Keep this receipt for your accounting records.',
    sampleItems: [
      { description: 'Consulting Session — Product Strategy', qty: 2, price: 250, unit: 'hrs' },
      { description: 'Monthly Platform Subscription', qty: 1, price: 99, unit: 'mo' },
    ],
  },
  'quote-generator': {
    slug: 'quote-generator',
    proTitle: 'Quote Pro',
    docTitle: 'QUOTE / ESTIMATE',
    prefix: 'QTE',
    fromLabel: 'From',
    toLabel: 'Prepared for',
    dateLabel: 'Quote date',
    dueLabel: 'Valid until',
    defaultQtyLabel: 'Qty',
    showPrices: true,
    showTaxSection: true,
    showPaymentSection: false,
    defaultNotes: 'We look forward to working with you on this project.',
    defaultTerms: 'This quote is valid for 30 days. 50% deposit required to start.',
    sampleItems: [
      { description: 'Custom Web Application Build', qty: 1, price: 3800, unit: 'milestone' },
      { description: 'SEO & Performance Optimization', qty: 1, price: 650, unit: 'package' },
    ],
  },
  'bill-generator': {
    slug: 'bill-generator',
    proTitle: 'Bill Pro',
    docTitle: 'BILL',
    prefix: 'BILL',
    fromLabel: 'Vendor / Biller',
    toLabel: 'Billed to',
    dateLabel: 'Bill date',
    dueLabel: 'Due date',
    defaultQtyLabel: 'Qty',
    showPrices: true,
    showTaxSection: true,
    showPaymentSection: true,
    defaultNotes: 'Please include the bill number on your payment reference.',
    defaultTerms: 'Net 15 payment terms.',
    sampleItems: [
      { description: 'Office Supplies & Equipment', qty: 3, price: 120, unit: 'pcs' },
      { description: 'Monthly Fiber Internet Service', qty: 1, price: 85, unit: 'mo' },
    ],
  },
  'expense-report': {
    slug: 'expense-report',
    proTitle: 'Expense Report Pro',
    docTitle: 'EXPENSE REPORT',
    prefix: 'EXP',
    fromLabel: 'Employee',
    toLabel: 'Submitted to',
    dateLabel: 'Report date',
    dueLabel: 'Period end',
    defaultQtyLabel: 'Qty',
    showPrices: true,
    showTaxSection: false,
    showPaymentSection: true,
    defaultNotes: 'Receipts attached for all listed expenses.',
    defaultTerms: 'Subject to manager approval and company reimbursement policy.',
    sampleItems: [
      { description: 'Travel — Client Meeting Train Ticket', qty: 2, price: 48, unit: 'trip' },
      { description: 'Hotel Accommodation (2 nights)', qty: 2, price: 145, unit: 'night' },
      { description: 'Team Working Lunch', qty: 1, price: 74, unit: 'meal' },
    ],
  },
  'packing-slip': {
    slug: 'packing-slip',
    proTitle: 'Packing Slip Pro',
    docTitle: 'PACKING SLIP',
    prefix: 'PKG',
    fromLabel: 'Ship from',
    toLabel: 'Ship to',
    dateLabel: 'Ship date',
    dueLabel: 'Delivery ETA',
    defaultQtyLabel: 'Qty',
    showPrices: false,
    showTaxSection: false,
    showPaymentSection: false,
    defaultNotes: 'Please inspect all items upon delivery and report damages within 48 hours.',
    defaultTerms: 'Packing slip only — not a tax invoice.',
    sampleItems: [
      { description: 'SKU-1042 · Aluminum Laptop Stand (Matte Black)', qty: 4, price: 0, unit: 'box' },
      { description: 'SKU-2098 · USB-C Docking Hub 11-in-1', qty: 6, price: 0, unit: 'pcs' },
    ],
  },
  'purchase-order': {
    slug: 'purchase-order',
    proTitle: 'Purchase Order Pro',
    docTitle: 'PURCHASE ORDER',
    prefix: 'PO',
    fromLabel: 'Ordered by',
    toLabel: 'Vendor',
    dateLabel: 'Order date',
    dueLabel: 'Required by',
    defaultQtyLabel: 'Qty',
    showPrices: true,
    showTaxSection: true,
    showPaymentSection: true,
    defaultNotes: 'Please confirm order receipt and estimated dispatch date.',
    defaultTerms: 'Goods must match exact SKU specifications. Include PO number on invoice.',
    sampleItems: [
      { description: 'HW-500 · Mechanical Wireless Keyboards', qty: 10, price: 89, unit: 'pcs' },
      { description: 'HW-512 · 27" 4K IPS Monitors', qty: 4, price: 340, unit: 'pcs' },
    ],
  },
  'proforma-invoice': {
    slug: 'proforma-invoice',
    proTitle: 'Proforma Pro',
    docTitle: 'PROFORMA INVOICE',
    prefix: 'PRO',
    fromLabel: 'Exporter / Seller',
    toLabel: 'Importer / Buyer',
    dateLabel: 'Issue date',
    dueLabel: 'Valid until',
    defaultQtyLabel: 'Qty',
    showPrices: true,
    showTaxSection: true,
    showPaymentSection: true,
    defaultNotes: 'Proforma invoice for customs & advance payment approval.',
    defaultTerms: 'Incoterms: FOB. Delivery within 10 business days of wire confirmation.',
    sampleItems: [
      { description: 'Industrial Sensor Units (Model S-40)', qty: 25, price: 64, unit: 'unit' },
      { description: 'Export Packaging & Documentation', qty: 1, price: 180, unit: 'lot' },
    ],
  },
  'credit-note': {
    slug: 'credit-note',
    proTitle: 'Credit Note Pro',
    docTitle: 'CREDIT NOTE',
    prefix: 'CN',
    fromLabel: 'From',
    toLabel: 'Credit to',
    dateLabel: 'Credit date',
    dueLabel: 'Original invoice date',
    defaultQtyLabel: 'Qty',
    showPrices: true,
    showTaxSection: true,
    showPaymentSection: false,
    defaultNotes: 'Credit applied toward your account balance or original payment method.',
    defaultTerms: 'Issued in reference to previous invoice adjustment.',
    sampleItems: [
      { description: 'Returned Item — License Seat Reduction', qty: 2, price: 150, unit: 'seat' },
    ],
  },
  'invoice-hours': {
    slug: 'invoice-hours',
    proTitle: 'Timesheet Invoice Pro',
    docTitle: 'TIMESHEET INVOICE',
    prefix: 'TS',
    fromLabel: 'Freelancer / Studio',
    toLabel: 'Bill to',
    dateLabel: 'Invoice date',
    dueLabel: 'Due date',
    defaultQtyLabel: 'Hours',
    showPrices: true,
    showTaxSection: true,
    showPaymentSection: true,
    defaultNotes: 'Detailed work log for the billing period.',
    defaultTerms: 'Payment due within 14 days via bank transfer.',
    sampleItems: [
      { description: 'Frontend Engineering & UI Polish (Week 1)', qty: 18.5, price: 65, unit: 'hrs' },
      { description: 'Backend API & Performance Tuning (Week 2)', qty: 14, price: 65, unit: 'hrs' },
      { description: 'QA Testing & Production Deployment', qty: 5.5, price: 65, unit: 'hrs' },
    ],
  },
}

export const CURRENCIES = [
  { code: 'USD', name: 'US Dollar', symbol: '$' },
  { code: 'EUR', name: 'Euro', symbol: '€' },
  { code: 'MAD', name: 'Moroccan Dirham', symbol: 'MAD' },
  { code: 'GBP', name: 'British Pound', symbol: '£' },
  { code: 'AED', name: 'UAE Dirham', symbol: 'AED' },
  { code: 'SAR', name: 'Saudi Riyal', symbol: 'SAR' },
  { code: 'CAD', name: 'Canadian Dollar', symbol: 'CA$' },
  { code: 'AUD', name: 'Australian Dollar', symbol: 'A$' },
  { code: 'CHF', name: 'Swiss Franc', symbol: 'CHF' },
  { code: 'JPY', name: 'Japanese Yen', symbol: '¥' },
  { code: 'INR', name: 'Indian Rupee', symbol: '₹' },
  { code: 'CNY', name: 'Chinese Yuan', symbol: '¥' },
  { code: 'BRL', name: 'Brazilian Real', symbol: 'R$' },
  { code: 'MXN', name: 'Mexican Peso', symbol: 'MX$' },
  { code: 'SGD', name: 'Singapore Dollar', symbol: 'S$' },
  { code: 'HKD', name: 'Hong Kong Dollar', symbol: 'HK$' },
  { code: 'SEK', name: 'Swedish Krona', symbol: 'kr' },
  { code: 'NOK', name: 'Norwegian Krone', symbol: 'kr' },
  { code: 'DKK', name: 'Danish Krone', symbol: 'kr' },
  { code: 'PLN', name: 'Polish Zloty', symbol: 'zł' },
  { code: 'TRY', name: 'Turkish Lira', symbol: '₺' },
  { code: 'EGP', name: 'Egyptian Pound', symbol: 'EGP' },
  { code: 'TND', name: 'Tunisian Dinar', symbol: 'TND' },
  { code: 'DZD', name: 'Algerian Dinar', symbol: 'DZD' },
  { code: 'QAR', name: 'Qatari Riyal', symbol: 'QAR' },
  { code: 'KWD', name: 'Kuwaiti Dinar', symbol: 'KWD' },
  { code: 'ZAR', name: 'South African Rand', symbol: 'R' },
  { code: 'NGN', name: 'Nigerian Naira', symbol: '₦' },
  { code: 'KRW', name: 'South Korean Won', symbol: '₩' },
  { code: 'NZD', name: 'New Zealand Dollar', symbol: 'NZ$' },
] as const

export const LOCALE_PRESETS = [
  { code: 'en-US', label: '1,234.56 · Dec 16, 2026 (US)' },
  { code: 'en-GB', label: '1,234.56 · 16 Dec 2026 (UK)' },
  { code: 'fr-FR', label: '1 234,56 · 16 déc. 2026 (France)' },
  { code: 'fr-MA', label: '1 234,56 · 16/12/2026 (Morocco)' },
  { code: 'ar-MA', label: '1,234.56 · 16/12/2026 (AR-MA)' },
  { code: 'de-DE', label: '1.234,56 · 16.12.2026 (Germany)' },
  { code: 'es-ES', label: '1.234,56 · 16 dic 2026 (Spain)' },
  { code: 'it-IT', label: '1.234,56 · 16 dic 2026 (Italy)' },
  { code: 'nl-NL', label: '1.234,56 · 16 dec 2026 (Netherlands)' },
  { code: 'de-CH', label: "1'234.56 · 16.12.2026 (Switzerland)" },
  { code: 'en-IN', label: '1,23,456.78 · 16 Dec 2026 (India)' },
  { code: 'pt-BR', label: '1.234,56 · 16/12/2026 (Brazil)' },
  { code: 'ja-JP', label: '1,234.56 · 2026/12/16 (Japan)' },
  { code: 'ar-AE', label: '1,234.56 · 16/12/2026 (UAE)' },
] as const

export const PAYMENT_TERMS = [
  { id: 'custom', label: 'Custom date', days: null },
  { id: 'receipt', label: 'Due on receipt', days: 0 },
  { id: 'net7', label: 'Net 7', days: 7 },
  { id: 'net14', label: 'Net 14', days: 14 },
  { id: 'net15', label: 'Net 15', days: 15 },
  { id: 'net30', label: 'Net 30', days: 30 },
  { id: 'net45', label: 'Net 45', days: 45 },
  { id: 'net60', label: 'Net 60', days: 60 },
  { id: 'net90', label: 'Net 90', days: 90 },
] as const

export const TAX_PRESETS = [
  { id: 'none', label: 'No tax', rows: [] },
  { id: 'tva20', label: 'TVA 20% (Morocco / FR)', rows: [{ name: 'TVA', rate: 20 }] },
  { id: 'vat20', label: 'VAT 20% (UK / EU)', rows: [{ name: 'VAT', rate: 20 }] },
  {
    id: 'gst18',
    label: 'GST 18% (CGST 9% + SGST 9%)',
    rows: [
      { name: 'CGST', rate: 9 },
      { name: 'SGST', rate: 9 },
    ],
  },
  { id: 'igst18', label: 'IGST 18%', rows: [{ name: 'IGST', rate: 18 }] },
  { id: 'sales85', label: 'Sales tax 8.5%', rows: [{ name: 'Sales tax', rate: 8.5 }] },
] as const

export function uid(): string {
  return Math.random().toString(36).slice(2, 10)
}

export function addDaysIso(isoDate: string, days: number): string {
  const base = isoDate ? new Date(`${isoDate}T00:00:00Z`) : new Date()
  if (Number.isNaN(base.valueOf())) return new Date().toISOString().slice(0, 10)
  base.setUTCDate(base.getUTCDate() + days)
  return base.toISOString().slice(0, 10)
}

export function createDefaultDraft(slug: string, seq = 1): DocDraft {
  const cfg = DOC_KINDS[slug] ?? DOC_KINDS['invoice-generator']!
  const today = new Date().toISOString().slice(0, 10)
  const year = today.slice(0, 4)
  return {
    id: uid(),
    slug: cfg.slug,
    docNumber: `${cfg.prefix}-${year}-${String(seq).padStart(3, '0')}`,
    date: today,
    dueDate: addDaysIso(today, 14),
    paymentTerms: 'net14',
    reference: '',
    currency: 'USD',
    locale: 'en-US',
    stamp: slug === 'receipt-generator' ? 'paid' : 'none',
    paper: 'A4',
    template: 'modern',
    accent: '#ff6b00',
    logoDataUrl: '',
    qtyLabel: cfg.defaultQtyLabel,
    perLineExtras: false,
    showTotalInWords: false,
    from: {
      name: 'Your Studio LLC',
      address: '123 Innovation Ave\nCasablanca, Morocco\nhello@yourstudio.com',
      taxId: '',
    },
    to: {
      name: 'Client Company Inc.',
      address: '500 Partner Street\nRabat, Morocco\nbilling@client.com',
      taxId: '',
    },
    items: cfg.sampleItems.map((item) => ({ ...item, id: uid() })),
    taxes: cfg.showTaxSection ? [{ id: uid(), name: 'VAT', rate: 20 }] : [],
    pricesIncludeTax: false,
    discount: 0,
    discountType: 'percent',
    shipping: 0,
    amountPaid: 0,
    paymentDetails: 'Bank transfer · RIB / IBAN: MA64 0000 0000 0000 0000 0000 000',
    qrMode: 'none',
    qrLink: '',
    upiId: '',
    customFields: [],
    signerName: '',
    signatureDataUrl: '',
    notes: cfg.defaultNotes,
    terms: cfg.defaultTerms,
    updatedAt: Date.now(),
  }
}

export interface ComputedLine {
  id: string
  gross: number
  discountAmount: number
  net: number
  taxAmount: number
  total: number
}

export interface ComputedTotals {
  lines: ComputedLine[]
  subtotal: number
  docDiscount: number
  taxable: number
  taxBreakdown: { name: string; rate: number; amount: number }[]
  totalTax: number
  shipping: number
  total: number
  paid: number
  balance: number
  totalUnits: number
}

export function computeDocTotals(draft: DocDraft): ComputedTotals {
  const cfg = DOC_KINDS[draft.slug] ?? DOC_KINDS['invoice-generator']!
  const docTaxRateSum = cfg.showTaxSection
    ? draft.taxes.reduce((s, r) => s + Math.max(0, Number(r.rate) || 0), 0)
    : 0

  const lines: ComputedLine[] = draft.items.map((item) => {
    const qty = Math.max(0, Number(item.qty) || 0)
    const price = Math.max(0, Number(item.price) || 0)
    const gross = qty * price
    const lineDiscPct = draft.perLineExtras ? Math.min(100, Math.max(0, Number(item.discount) || 0)) : 0
    const discountAmount = (gross * lineDiscPct) / 100
    const net = Math.max(0, gross - discountAmount)
    const lineTaxRate =
      cfg.showTaxSection && draft.perLineExtras && typeof item.taxRate === 'number' && !Number.isNaN(item.taxRate)
        ? Math.max(0, item.taxRate)
        : docTaxRateSum
    const taxAmount = draft.pricesIncludeTax
      ? net - net / (1 + lineTaxRate / 100)
      : (net * lineTaxRate) / 100
    return {
      id: item.id,
      gross,
      discountAmount,
      net,
      taxAmount,
      total: draft.pricesIncludeTax ? net : net + taxAmount,
    }
  })

  const subtotal = lines.reduce((sum, l) => sum + l.net, 0)
  const totalUnits = draft.items.reduce((sum, i) => sum + Math.max(0, Number(i.qty) || 0), 0)

  const rawDiscount = Math.max(0, Number(draft.discount) || 0)
  const docDiscount = cfg.showTaxSection
    ? draft.discountType === 'percent'
      ? (subtotal * Math.min(100, rawDiscount)) / 100
      : Math.min(subtotal, rawDiscount)
    : 0

  const taxable = Math.max(0, subtotal - docDiscount)

  const taxBreakdown: { name: string; rate: number; amount: number }[] = []
  let totalTax = 0

  if (cfg.showTaxSection) {
    if (draft.perLineExtras && draft.items.some((i) => typeof i.taxRate === 'number')) {
      totalTax = lines.reduce((s, l) => s + l.taxAmount, 0)
      if (totalTax > 0) taxBreakdown.push({ name: 'Tax', rate: 0, amount: totalTax })
    } else {
      for (const t of draft.taxes) {
        const rate = Math.max(0, Number(t.rate) || 0)
        if (rate <= 0) continue
        const amount = draft.pricesIncludeTax
          ? taxable - taxable / (1 + rate / 100)
          : (taxable * rate) / 100
        taxBreakdown.push({ name: t.name || 'Tax', rate, amount })
        totalTax += amount
      }
    }
  }

  const shipping = cfg.showTaxSection ? Math.max(0, Number(draft.shipping) || 0) : 0
  const total = draft.pricesIncludeTax ? taxable + shipping : taxable + totalTax + shipping
  const paid = Math.max(0, Number(draft.amountPaid) || 0)
  const balance = Math.max(0, total - paid)

  return {
    lines,
    subtotal,
    docDiscount,
    taxable,
    taxBreakdown,
    totalTax,
    shipping,
    total,
    paid,
    balance,
    totalUnits,
  }
}

export function formatMoney(amount: number, currency: string, locale: string): string {
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount)
  } catch {
    return `${amount.toFixed(2)} ${currency}`
  }
}

export function formatDocDate(iso: string, locale: string): string {
  if (!iso) return '—'
  const d = new Date(`${iso}T00:00:00`)
  if (Number.isNaN(d.valueOf())) return iso
  try {
    return new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'short', day: 'numeric' }).format(d)
  } catch {
    return iso
  }
}

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen']
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety']
const SCALES = ['', 'Thousand', 'Million', 'Billion']

function chunkToWords(n: number): string {
  if (n === 0) return ''
  if (n < 20) return ONES[n]!
  if (n < 100) return `${TENS[Math.floor(n / 10)]}${n % 10 ? `-${ONES[n % 10]}` : ''}`
  return `${ONES[Math.floor(n / 100)]} Hundred${n % 100 ? ` ${chunkToWords(n % 100)}` : ''}`
}

export function amountToWords(value: number, currency: string): string {
  if (!Number.isFinite(value) || value < 0) return ''
  const whole = Math.floor(value)
  const cents = Math.round((value - whole) * 100)
  if (whole === 0 && cents === 0) return `Zero ${currency}`
  let rem = whole
  let scale = 0
  const parts: string[] = []
  while (rem > 0 && scale < SCALES.length) {
    const chunk = rem % 1000
    if (chunk > 0) {
      parts.unshift(`${chunkToWords(chunk)}${SCALES[scale] ? ` ${SCALES[scale]}` : ''}`)
    }
    rem = Math.floor(rem / 1000)
    scale++
  }
  const main = parts.length ? parts.join(' ') : 'Zero'
  return cents > 0 ? `${main} ${currency} and ${String(cents).padStart(2, '0')}/100` : `${main} ${currency} Only`
}

function esc(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function nl2br(value: string): string {
  return esc(value).replace(/\n/g, '<br/>')
}

export function buildPaymentQrPayload(draft: DocDraft, total: number): string {
  if (draft.qrMode === 'link' && draft.qrLink.trim()) {
    return draft.qrLink.trim()
  }
  if (draft.qrMode === 'upi' && draft.upiId.trim()) {
    const params = new URLSearchParams({
      pa: draft.upiId.trim(),
      pn: draft.from.name || 'Merchant',
      tn: draft.docNumber,
    })
    if (draft.currency === 'INR' && total > 0) {
      params.set('am', total.toFixed(2))
      params.set('cu', 'INR')
    }
    return `upi://pay?${params.toString()}`
  }
  return ''
}

export function buildDocumentHtml(draft: DocDraft, qrSvg = ''): string {
  const cfg = DOC_KINDS[draft.slug] ?? DOC_KINDS['invoice-generator']!
  const totals = computeDocTotals(draft)
  const fmt = (n: number) => formatMoney(n, draft.currency, draft.locale)
  const accent = /^#[0-9a-f]{3,8}$/i.test(draft.accent) ? draft.accent : '#ff6b00'
  const stampMeta: Record<DocStamp, { label: string; color: string } | null> = {
    none: null,
    paid: { label: 'PAID', color: '#16a34a' },
    unpaid: { label: 'UNPAID', color: '#dc2626' },
    partial: { label: 'PARTIALLY PAID', color: '#d97706' },
    overdue: { label: 'OVERDUE', color: '#dc2626' },
  }
  const stamp = stampMeta[draft.stamp]
  const pageSize = draft.paper === 'Letter' ? '8.5in 11in' : '210mm 297mm'

  const headerBg = draft.template === 'modern' ? `${accent}12` : 'transparent'
  const tableHeadBg =
    draft.template === 'classic'
      ? '#18181b'
      : draft.template === 'modern'
        ? accent
        : '#f4f6fa'
  const tableHeadColor = draft.template === 'minimal' ? '#18181b' : '#ffffff'

  const rowsHtml = draft.items
    .map((item, idx) => {
      const line = totals.lines[idx]!
      const unitCell = draft.perLineExtras ? `<td class="num">${esc(item.unit || '—')}</td>` : ''
      const discCell = draft.perLineExtras ? `<td class="num">${item.discount ? `${item.discount}%` : '—'}</td>` : ''
      const taxCell =
        draft.perLineExtras && cfg.showTaxSection
          ? `<td class="num">${typeof item.taxRate === 'number' ? `${item.taxRate}%` : 'Doc'}</td>`
          : ''
      const priceCells = cfg.showPrices
        ? `<td class="num">${esc(fmt(item.price))}</td>${discCell}${taxCell}<td class="num strong">${esc(fmt(line.net))}</td>`
        : ''
      return `<tr>
        <td>${nl2br(item.description || 'Item')}</td>
        <td class="num">${Number(item.qty || 0)}</td>
        ${unitCell}
        ${priceCells}
      </tr>`
    })
    .join('')

  const taxRowsHtml = totals.taxBreakdown
    .map(
      (t) =>
        `<div class="tot-row"><span>${esc(t.name)}${t.rate ? ` (${t.rate}%)` : ''}${draft.pricesIncludeTax ? ' incl.' : ''}</span><span>${esc(fmt(t.amount))}</span></div>`,
    )
    .join('')

  const customFieldsHtml = draft.customFields
    .filter((f) => f.label.trim() || f.value.trim())
    .map(
      (f) => `<div class="meta-row"><span>${esc(f.label)}</span><strong>${esc(f.value)}</strong></div>`,
    )
    .join('')

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${esc(cfg.docTitle)} ${esc(draft.docNumber)}</title>
<style>
  @page { size: ${pageSize}; margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #ffffff; color: #18181b; font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; font-size: 12.5px; line-height: 1.5; }
  .sheet { position: relative; width: 100%; min-height: 100%; padding: 38px 42px; background: #fff; }
  .accent-bar { position: absolute; top: 0; left: 0; right: 0; height: ${draft.template === 'minimal' ? '3px' : '6px'}; background: ${accent}; }
  .top { display: flex; justify-content: space-between; align-items: flex-start; gap: 24px; padding: ${draft.template === 'modern' ? '20px 22px' : '0 0 18px'}; border-radius: ${draft.template === 'modern' ? '14px' : '0'}; background: ${headerBg}; border-bottom: ${draft.template === 'modern' ? 'none' : '1px solid #e4e7ef'}; margin-bottom: 24px; }
  .brand { display: flex; flex-direction: column; gap: 8px; max-width: 55%; }
  .brand img { max-height: 52px; max-width: 180px; object-fit: contain; object-position: left; }
  .doc-title { margin: 0; font-size: ${draft.template === 'minimal' ? '22px' : '27px'}; font-weight: 800; letter-spacing: -0.025em; color: ${draft.template === 'classic' ? '#18181b' : accent}; }
  .doc-num { font-size: 12px; font-weight: 600; color: #525866; }
  .from-block { text-align: right; max-width: 45%; font-size: 12px; color: #3f4552; }
  .from-block strong { display: block; font-size: 14px; color: #18181b; margin-bottom: 2px; }
  .stamp { position: absolute; top: 34px; left: 50%; transform: translateX(-50%) rotate(-8deg); border: 3px solid currentColor; padding: 4px 16px; border-radius: 8px; font-size: 18px; font-weight: 900; letter-spacing: 0.12em; opacity: 0.22; pointer-events: none; }
  .grid { display: flex; justify-content: space-between; gap: 24px; margin-bottom: 24px; }
  .party { flex: 1; }
  .label { font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: #717787; margin-bottom: 5px; }
  .party strong { display: block; font-size: 14px; color: #18181b; margin-bottom: 3px; }
  .party .addr { color: #474d5c; white-space: pre-line; }
  .tax-id { margin-top: 4px; font-size: 11px; color: #646a79; }
  .meta { width: 240px; flex-shrink: 0; display: flex; flex-direction: column; gap: 5px; font-size: 12px; }
  .meta-row { display: flex; justify-content: space-between; gap: 12px; }
  .meta-row span { color: #646a79; }
  .meta-row strong { color: #18181b; font-weight: 600; text-align: right; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
  thead th { background: ${tableHeadBg}; color: ${tableHeadColor}; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; padding: 10px 10px; text-align: left; }
  thead th:first-child { border-radius: ${draft.template === 'minimal' ? '0' : '8px 0 0 8px'}; }
  thead th:last-child { border-radius: ${draft.template === 'minimal' ? '0' : '0 8px 8px 0'}; }
  tbody td { padding: 11px 10px; border-bottom: 1px solid #eceff5; vertical-align: top; color: #272b36; }
  .num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
  .strong { font-weight: 700; color: #18181b; }
  .summary-wrap { display: flex; justify-content: space-between; align-items: flex-start; gap: 24px; margin-bottom: 24px; }
  .left-extra { flex: 1; display: flex; flex-direction: column; gap: 12px; }
  .totals { width: 270px; flex-shrink: 0; display: flex; flex-direction: column; gap: 6px; }
  .tot-row { display: flex; justify-content: space-between; gap: 12px; font-size: 12.5px; color: #474d5c; padding: 2px 4px; font-variant-numeric: tabular-nums; }
  .tot-grand { display: flex; justify-content: space-between; gap: 12px; padding: 10px 12px; margin-top: 6px; border-radius: 10px; background: ${accent}18; border: 1px solid ${accent}45; font-size: 15px; font-weight: 800; color: #18181b; font-variant-numeric: tabular-nums; }
  .tot-grand .val { color: ${accent}; }
  .words { font-size: 11px; color: #525866; font-style: italic; padding: 6px 10px; border-left: 3px solid ${accent}; background: #f8f9fc; border-radius: 0 6px 6px 0; }
  .pay-box { display: flex; gap: 14px; align-items: flex-start; padding: 12px 14px; border-radius: 10px; background: #f8f9fc; border: 1px solid #e6e9f2; font-size: 11.5px; color: #3f4552; }
  .qr { width: 78px; height: 78px; flex-shrink: 0; background: #fff; padding: 4px; border-radius: 8px; border: 1px solid #e2e6f0; }
  .qr svg { width: 100%; height: 100%; display: block; }
  .footer-grid { display: flex; justify-content: space-between; align-items: flex-end; gap: 24px; padding-top: 16px; border-top: 1px solid #eceff5; }
  .notes { flex: 1; display: flex; flex-direction: column; gap: 8px; font-size: 11.5px; color: #525866; }
  .sig-box { width: 200px; text-align: center; }
  .sig-box img { max-height: 54px; max-width: 180px; object-fit: contain; display: block; margin: 0 auto 4px; }
  .sig-script { font-family: Georgia, "Times New Roman", serif; font-style: italic; font-size: 22px; color: #1e293b; margin-bottom: 4px; }
  .sig-line { border-top: 1px solid #cbd2e1; padding-top: 4px; font-size: 11px; color: #646a79; }
</style>
</head>
<body>
<div class="sheet">
  <div class="accent-bar"></div>
  ${stamp ? `<div class="stamp" style="color:${stamp.color}">${stamp.label}</div>` : ''}
  <div class="top">
    <div class="brand">
      ${draft.logoDataUrl ? `<img src="${draft.logoDataUrl}" alt="Logo" />` : ''}
      <h1 class="doc-title">${esc(cfg.docTitle)}</h1>
      <div class="doc-num"># ${esc(draft.docNumber)}</div>
    </div>
    <div class="from-block">
      <div class="label">${esc(cfg.fromLabel)}</div>
      <strong>${esc(draft.from.name || 'Your Business')}</strong>
      <div>${nl2br(draft.from.address)}</div>
      ${draft.from.taxId ? `<div class="tax-id">Tax ID: ${esc(draft.from.taxId)}</div>` : ''}
    </div>
  </div>

  <div class="grid">
    <div class="party">
      <div class="label">${esc(cfg.toLabel)}</div>
      <strong>${esc(draft.to.name || '—')}</strong>
      <div class="addr">${nl2br(draft.to.address)}</div>
      ${draft.to.taxId ? `<div class="tax-id">Tax ID: ${esc(draft.to.taxId)}</div>` : ''}
    </div>
    <div class="meta">
      <div class="meta-row"><span>${esc(cfg.dateLabel)}</span><strong>${esc(formatDocDate(draft.date, draft.locale))}</strong></div>
      ${draft.dueDate ? `<div class="meta-row"><span>${esc(cfg.dueLabel)}</span><strong>${esc(formatDocDate(draft.dueDate, draft.locale))}</strong></div>` : ''}
      ${draft.reference ? `<div class="meta-row"><span>Reference / PO</span><strong>${esc(draft.reference)}</strong></div>` : ''}
      <div class="meta-row"><span>Currency</span><strong>${esc(draft.currency)}</strong></div>
      ${customFieldsHtml}
    </div>
  </div>

  <table>
    <thead>
      <tr>
        <th>Description</th>
        <th class="num">${esc(draft.qtyLabel || 'Qty')}</th>
        ${draft.perLineExtras ? '<th class="num">Unit</th>' : ''}
        ${cfg.showPrices ? '<th class="num">Price</th>' : ''}
        ${cfg.showPrices && draft.perLineExtras ? '<th class="num">Disc.</th>' : ''}
        ${cfg.showPrices && draft.perLineExtras && cfg.showTaxSection ? '<th class="num">Tax</th>' : ''}
        ${cfg.showPrices ? '<th class="num">Amount</th>' : ''}
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>

  <div class="summary-wrap">
    <div class="left-extra">
      ${draft.showTotalInWords && cfg.showPrices ? `<div class="words"><strong>Amount in words:</strong> ${esc(amountToWords(totals.total, draft.currency))}</div>` : ''}
      ${
        cfg.showPaymentSection && (draft.paymentDetails.trim() || qrSvg)
          ? `<div class="pay-box">
              ${qrSvg ? `<div class="qr">${qrSvg}</div>` : ''}
              <div>
                <div class="label">Payment details</div>
                <div>${nl2br(draft.paymentDetails)}</div>
              </div>
            </div>`
          : ''
      }
    </div>
    ${
      cfg.showPrices
        ? `<div class="totals">
            <div class="tot-row"><span>Subtotal</span><span>${esc(fmt(totals.subtotal))}</span></div>
            ${totals.docDiscount > 0 ? `<div class="tot-row"><span>Discount${draft.discountType === 'percent' ? ` (${draft.discount}%)` : ''}</span><span>−${esc(fmt(totals.docDiscount))}</span></div>` : ''}
            ${taxRowsHtml}
            ${totals.shipping > 0 ? `<div class="tot-row"><span>Shipping</span><span>${esc(fmt(totals.shipping))}</span></div>` : ''}
            <div class="tot-grand"><span>Total</span><span class="val">${esc(fmt(totals.total))}</span></div>
            ${totals.paid > 0 ? `<div class="tot-row"><span>Amount paid</span><span>−${esc(fmt(totals.paid))}</span></div><div class="tot-row strong"><span>Balance due</span><span>${esc(fmt(totals.balance))}</span></div>` : ''}
          </div>`
        : `<div class="totals"><div class="tot-grand"><span>Total units</span><span class="val">${totals.totalUnits}</span></div></div>`
    }
  </div>

  <div class="footer-grid">
    <div class="notes">
      ${draft.notes.trim() ? `<div><div class="label">Notes</div><div>${nl2br(draft.notes)}</div></div>` : ''}
      ${draft.terms.trim() ? `<div><div class="label">Terms &amp; Conditions</div><div>${nl2br(draft.terms)}</div></div>` : ''}
    </div>
    ${
      draft.signatureDataUrl || draft.signerName.trim()
        ? `<div class="sig-box">
            ${draft.signatureDataUrl ? `<img src="${draft.signatureDataUrl}" alt="Signature" />` : `<div class="sig-script">${esc(draft.signerName)}</div>`}
            <div class="sig-line">${esc(draft.signerName || 'Authorized Signature')}</div>
          </div>`
        : ''
    }
  </div>
</div>
</body>
</html>`
}

export async function exportDraftToPdf(draft: DocDraft): Promise<Blob> {
  const { jsPDF } = await import('jspdf')
  const cfg = DOC_KINDS[draft.slug] ?? DOC_KINDS['invoice-generator']!
  const totals = computeDocTotals(draft)
  const doc = new jsPDF({
    unit: 'pt',
    format: draft.paper === 'Letter' ? 'letter' : 'a4',
  })
  const w = doc.internal.pageSize.getWidth()
  const h = doc.internal.pageSize.getHeight()
  const left = 40
  const right = w - 40

  const hex = /^#?([0-9a-f]{6})$/i.exec(draft.accent)?.[1] ?? 'ff6b00'
  const ar = parseInt(hex.slice(0, 2), 16)
  const ag = parseInt(hex.slice(2, 4), 16)
  const ab = parseInt(hex.slice(4, 6), 16)
  const fmt = (n: number) => `${n.toFixed(2)} ${draft.currency}`

  // Top accent bar
  doc.setFillColor(ar, ag, ab)
  doc.rect(0, 0, w, 6, 'F')

  let y = 42
  if (draft.logoDataUrl && draft.logoDataUrl.startsWith('data:image/')) {
    try {
      const kind = draft.logoDataUrl.includes('png') ? 'PNG' : 'JPEG'
      doc.addImage(draft.logoDataUrl, kind, left, y - 10, 84, 34, undefined, 'FAST')
      y += 38
    } catch {
      // Skip unsupported image formats (e.g. SVG) safely
    }
  }

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(22)
  doc.setTextColor(draft.template === 'classic' ? 24 : ar, draft.template === 'classic' ? 24 : ag, draft.template === 'classic' ? 27 : ab)
  doc.text(cfg.docTitle, left, y)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10)
  doc.setTextColor(82, 88, 102)
  doc.text(`# ${draft.docNumber}`, left, y + 16)

  // From block on right
  let ry = 42
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(11)
  doc.setTextColor(24, 24, 27)
  doc.text(draft.from.name || 'Your Business', right, ry, { align: 'right' })
  ry += 14
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  doc.setTextColor(71, 77, 92)
  for (const line of (draft.from.address || '').split('\n').slice(0, 5)) {
    if (line.trim()) {
      doc.text(line.trim(), right, ry, { align: 'right' })
      ry += 12
    }
  }
  if (draft.from.taxId) {
    doc.text(`Tax ID: ${draft.from.taxId}`, right, ry, { align: 'right' })
    ry += 12
  }

  y = Math.max(y + 34, ry + 14)
  doc.setDrawColor(226, 232, 240)
  doc.line(left, y, right, y)
  y += 20

  // Bill To + Meta
  const blockStart = y
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(8.5)
  doc.setTextColor(113, 119, 135)
  doc.text(cfg.toLabel.toUpperCase(), left, y)
  y += 14
  doc.setFontSize(11)
  doc.setTextColor(24, 24, 27)
  doc.text(draft.to.name || '—', left, y)
  y += 14
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  doc.setTextColor(71, 77, 92)
  for (const line of (draft.to.address || '').split('\n').slice(0, 5)) {
    if (line.trim()) {
      doc.text(line.trim(), left, y)
      y += 12
    }
  }
  if (draft.to.taxId) {
    doc.text(`Tax ID: ${draft.to.taxId}`, left, y)
    y += 12
  }

  let my = blockStart
  const metaRows: [string, string][] = [
    [cfg.dateLabel, draft.date],
    ...(draft.dueDate ? ([[cfg.dueLabel, draft.dueDate]] as [string, string][]) : []),
    ...(draft.reference ? ([['Reference / PO', draft.reference]] as [string, string][]) : []),
    ['Currency', draft.currency],
    ...draft.customFields
      .filter((f) => f.label.trim() && f.value.trim())
      .map((f): [string, string] => [f.label.trim(), f.value.trim()]),
  ]
  for (const [k, v] of metaRows) {
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(9)
    doc.setTextColor(100, 106, 121)
    doc.text(k, right - 150, my)
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(24, 24, 27)
    doc.text(v, right, my, { align: 'right' })
    my += 14
  }

  y = Math.max(y, my) + 18

  // Table header
  const drawHead = () => {
    doc.setFillColor(draft.template === 'classic' ? 24 : ar, draft.template === 'classic' ? 24 : ag, draft.template === 'classic' ? 27 : ab)
    doc.roundedRect(left, y - 13, right - left, 24, 4, 4, 'F')
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(9)
    doc.setTextColor(255, 255, 255)
    doc.text('DESCRIPTION', left + 8, y + 2)
    doc.text((draft.qtyLabel || 'QTY').toUpperCase(), right - (cfg.showPrices ? 170 : 8), y + 2, { align: 'right' })
    if (cfg.showPrices) {
      doc.text('PRICE', right - 90, y + 2, { align: 'right' })
      doc.text('AMOUNT', right - 8, y + 2, { align: 'right' })
    }
    y += 24
  }
  drawHead()

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9.5)
  for (let i = 0; i < draft.items.length; i++) {
    const item = draft.items[i]!
    const line = totals.lines[i]!
    const descLines = doc.splitTextToSize(item.description || 'Item', cfg.showPrices ? 280 : 410) as string[]
    const rowH = Math.max(24, descLines.length * 13 + 10)
    if (y + rowH > h - 90) {
      doc.addPage()
      y = 48
      drawHead()
    }
    doc.setTextColor(39, 43, 54)
    doc.text(descLines, left + 8, y)
    doc.text(String(Number(item.qty || 0)), right - (cfg.showPrices ? 170 : 8), y, { align: 'right' })
    if (cfg.showPrices) {
      doc.text(fmt(item.price), right - 90, y, { align: 'right' })
      doc.setFont('helvetica', 'bold')
      doc.text(fmt(line.net), right - 8, y, { align: 'right' })
      doc.setFont('helvetica', 'normal')
    }
    y += rowH
    doc.setDrawColor(236, 239, 245)
    doc.line(left, y - 10, right, y - 10)
  }

  y += 10
  if (y > h - 180) {
    doc.addPage()
    y = 50
  }

  if (cfg.showPrices) {
    const totRow = (label: string, val: string, bold = false) => {
      doc.setFont('helvetica', bold ? 'bold' : 'normal')
      doc.setFontSize(bold ? 12 : 9.5)
      doc.setTextColor(bold ? 24 : 71, bold ? 24 : 77, bold ? 27 : 92)
      doc.text(label, right - 180, y)
      if (bold) doc.setTextColor(ar, ag, ab)
      doc.text(val, right, y, { align: 'right' })
      y += bold ? 22 : 16
    }
    totRow('Subtotal', fmt(totals.subtotal))
    if (totals.docDiscount > 0) totRow('Discount', `-${fmt(totals.docDiscount)}`)
    for (const t of totals.taxBreakdown) totRow(`${t.name}${t.rate ? ` (${t.rate}%)` : ''}`, fmt(t.amount))
    if (totals.shipping > 0) totRow('Shipping', fmt(totals.shipping))
    totRow('Total', fmt(totals.total), true)
    if (totals.paid > 0) {
      totRow('Amount paid', `-${fmt(totals.paid)}`)
      totRow('Balance due', fmt(totals.balance), true)
    }
    if (draft.showTotalInWords) {
      doc.setFont('helvetica', 'italic')
      doc.setFontSize(8.5)
      doc.setTextColor(82, 88, 102)
      doc.text(`Amount in words: ${amountToWords(totals.total, draft.currency)}`, left, y)
      y += 18
    }
  }

  // Payment details & Notes
  if (cfg.showPaymentSection && draft.paymentDetails.trim()) {
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(8.5)
    doc.setTextColor(113, 119, 135)
    doc.text('PAYMENT DETAILS', left, y)
    y += 13
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(9)
    doc.setTextColor(63, 69, 82)
    const payLines = doc.splitTextToSize(draft.paymentDetails.trim(), 320) as string[]
    doc.text(payLines, left, y)
    y += payLines.length * 12 + 12
  }

  if (draft.notes.trim()) {
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(8.5)
    doc.setTextColor(113, 119, 135)
    doc.text('NOTES', left, y)
    y += 12
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(9)
    doc.setTextColor(82, 88, 102)
    const noteLines = doc.splitTextToSize(draft.notes.trim(), 320) as string[]
    doc.text(noteLines, left, y)
    y += noteLines.length * 12 + 8
  }

  if (draft.signatureDataUrl && draft.signatureDataUrl.startsWith('data:image/')) {
    try {
      const kind = draft.signatureDataUrl.includes('png') ? 'PNG' : 'JPEG'
      doc.addImage(draft.signatureDataUrl, kind, right - 140, Math.min(y, h - 100), 130, 44, undefined, 'FAST')
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(8.5)
      doc.setTextColor(100, 106, 121)
      doc.text(draft.signerName || 'Authorized Signature', right - 75, Math.min(y + 56, h - 44), { align: 'center' })
    } catch {}
  }

  return doc.output('blob')
}
