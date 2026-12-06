'use client'

import { useEffect, useRef, useState } from 'react'
import { FacetedGlyph } from '@/components/ui/FacetedGlyph'
import styles from './workbench.module.css'

type Item = { description: string; quantity: string; price: string }
const empty = (): Item => ({ description: '', quantity: '1', price: '0' })
const parse = (text: string) =>
  text.trim()
    ? text
        .split('\n')
        .filter(Boolean)
        .map((line) => {
          const [description = '', quantity = '1', price = '0'] = line
            .split('|')
            .map((value) => value.trim())
          return { description, quantity, price }
        })
    : [empty()]
const serialize = (items: Item[]) =>
  items
    .filter((item) => item.description.trim())
    .map((item) =>
      [item.description.replace(/[|\r\n]/g, ' '), item.quantity || '1', item.price || '0'].join(
        ' | ',
      ),
    )
    .join('\n')
export function KitDocumentItems({
  value,
  onChange,
  disabled,
}: {
  value: string
  onChange: (value: string) => void
  disabled: boolean
}) {
  const [items, setItems] = useState<Item[]>(() => parse(value))
  const last = useRef(value)
  useEffect(() => {
    if (value !== last.current) {
      setItems(parse(value))
      last.current = value
    }
  }, [value])
  function update(next: Item[]) {
    setItems(next)
    const text = serialize(next)
    last.current = text
    onChange(text)
  }
  return (
    <div>
      <h2 className="text-sm font-semibold">Line items</h2>
      <table className={styles.documentTable}>
        <thead>
          <tr>
            <th>Description</th>
            <th>Quantity</th>
            <th>Unit price</th>
            <th>
              <span className="sr-only">Remove item</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((item, index) => (
            <tr key={index}>
              <td>
                <input
                  aria-label={'Item ' + (index + 1) + ' description'}
                  value={item.description}
                  disabled={disabled}
                  onChange={(event) =>
                    update(
                      items.map((row, n) =>
                        n === index ? { ...row, description: event.target.value } : row,
                      ),
                    )
                  }
                  placeholder="Service or product"
                />
              </td>
              <td>
                <input
                  aria-label={'Item ' + (index + 1) + ' quantity'}
                  type="number"
                  min="0"
                  step="any"
                  value={item.quantity}
                  disabled={disabled}
                  onChange={(event) =>
                    update(
                      items.map((row, n) =>
                        n === index ? { ...row, quantity: event.target.value } : row,
                      ),
                    )
                  }
                />
              </td>
              <td>
                <input
                  aria-label={'Item ' + (index + 1) + ' unit price'}
                  type="number"
                  step="any"
                  value={item.price}
                  disabled={disabled}
                  onChange={(event) =>
                    update(
                      items.map((row, n) =>
                        n === index ? { ...row, price: event.target.value } : row,
                      ),
                    )
                  }
                />
              </td>
              <td>
                <button
                  type="button"
                  aria-label={'Remove item ' + (index + 1)}
                  disabled={disabled || items.length === 1}
                  onClick={() => update(items.filter((_, n) => n !== index))}
                  className={styles.iconButton}
                >
                  <FacetedGlyph kind="close" size={12} />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <button
        type="button"
        disabled={disabled || items.length >= 100}
        onClick={() => update([...items, empty()])}
        className="liquid-glass-control inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs"
      >
        <FacetedGlyph kind="plus" size={12} />
        Add item
      </button>
    </div>
  )
}
