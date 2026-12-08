import type { Kit, KitField } from '../types'
const field = (
  key: string,
  label: string,
  value = '',
  type: KitField['type'] = 'text',
): KitField => ({ key, label, value, type })
const number = (key: string, label: string, value = 0): KitField => ({
  key,
  label,
  value: String(value),
  type: 'number',
  min: 0,
  step: 0.01,
})
const choice = (key: string, label: string, choices: string[]): KitField => ({
  key,
  label,
  choices,
  value: choices[0]!,
  type: 'select',
})
export function documentParityFields(kit: Pick<Kit, 'slug'>): KitField[] | undefined {
  const slug = kit.slug
  if (
    !'invoice-generator receipt-generator quote-generator bill-generator expense-report packing-slip purchase-order proforma-invoice credit-note invoice-hours'
      .split(' ')
      .includes(slug)
  )
    return undefined
  const date = new Date().toISOString().slice(0, 10),
    valid = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10)
  const result: KitField[] = [
    field(
      'business',
      slug === 'expense-report' ? 'Organization' : 'From / business',
      'Your business',
    ),
    field('businessAddress', 'Business address', '', 'textarea'),
    field(
      'customer',
      slug === 'purchase-order'
        ? 'Supplier'
        : slug === 'expense-report'
          ? 'Payee / employee'
          : 'To / customer',
    ),
    field(
      'customerAddress',
      slug === 'purchase-order' ? 'Supplier address' : 'Recipient address',
      '',
      'textarea',
    ),
    field('reference', 'Document number', '001'),
    field('date', 'Issue date (YYYY-MM-DD)', date),
  ]
  if (slug !== 'packing-slip')
    result.push(
      field('currency', 'Currency', 'USD'),
      number('tax', 'Tax (%)'),
      choice('discountType', 'Discount type', ['percent', 'amount']),
      number('discount', 'Discount'),
    )
  if (['invoice-generator', 'bill-generator', 'invoice-hours'].includes(slug))
    result.push(field('dueDate', 'Due date (YYYY-MM-DD)'), field('paymentTerms', 'Payment terms'), {
      ...field('paid', 'Amount already paid', '', 'number'),
      min: 0,
      step: 0.01,
    })
  if (slug === 'quote-generator')
    result.push(
      field('validUntil', 'Valid until (YYYY-MM-DD)', valid),
      field('project', 'Project'),
      field('quoteTerms', 'Quote terms', '', 'textarea'),
    )
  if (slug === 'receipt-generator')
    result.push(
      choice('paymentMethod', 'Payment method', [
        'Cash',
        'Bank transfer',
        'Card',
        'Cheque',
        'Other',
      ]),
      field('transaction', 'Transaction reference'),
      field('receivedBy', 'Received by'),
      field('invoiceReference', 'Related invoice'),
      {
        ...field('paid', 'Amount received (blank = full total)', '', 'number'),
        min: 0,
        step: 0.01,
      },
    )
  if (slug === 'expense-report')
    result.push(
      field('employee', 'Employee'),
      field('department', 'Department'),
      field('approver', 'Approver'),
      field('periodStart', 'Period start (YYYY-MM-DD)'),
      field('periodEnd', 'Period end (YYYY-MM-DD)'),
      field('reimbursementMethod', 'Reimbursement method'),
      number('advance', 'Advance already received'),
    )
  if (slug === 'purchase-order')
    result.push(
      field('deliveryAddress', 'Delivery address', '', 'textarea'),
      field('requiredDate', 'Required delivery date (YYYY-MM-DD)'),
      field('shippingMethod', 'Shipping method'),
      field('paymentTerms', 'Payment terms'),
      field('buyerContact', 'Buyer contact'),
    )
  if (slug === 'proforma-invoice')
    result.push(
      choice('purpose', 'Purpose', ['Quotation', 'Customs']),
      field('originCountry', 'Country of origin'),
      field('incoterms', 'Incoterms (optional)'),
      field('deliveryTerms', 'Delivery terms'),
      field('validUntil', 'Valid until (YYYY-MM-DD)', valid),
    )
  if (slug === 'credit-note')
    result.push(
      field('invoiceReference', 'Original invoice'),
      field('creditReason', 'Reason for credit', '', 'textarea'),
      choice('creditTreatment', 'Credit treatment', ['Refund', 'Account credit']),
      field('refundMethod', 'Refund method'),
    )
  if (slug === 'packing-slip')
    result.push(
      field('orderReference', 'Order reference'),
      field('shipmentReference', 'Shipment reference'),
      field('deliveryAddress', 'Ship to', '', 'textarea'),
      field('shippingMethod', 'Shipping method'),
    )
  if (['invoice-generator', 'bill-generator', 'purchase-order', 'proforma-invoice'].includes(slug))
    result.push(number('shipping', 'Shipping charge'))
  if (slug === 'invoice-hours')
    result.push(
      field('service', 'Default service description', 'Professional services'),
      number('hours', 'Hours', 8),
      number('minutes', 'Additional minutes'),
      number('rate', 'Hourly rate', 50),
    )
  result.push(field('notes', 'Notes / payment details', '', 'textarea'))
  return result
}
