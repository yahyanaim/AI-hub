'use client'

import { useState } from 'react'
import type { StudioValue } from '@/lib/kits/data-studio'
import styles from './data-studio.module.css'

export function JsonTree({
  value,
  onChange,
  search = '',
  expand = false,
}: {
  value: StudioValue
  onChange: (path: (string | number)[], value: StudioValue) => void
  search?: string
  expand?: boolean
}) {
  return (
    <div className={styles.tree} aria-label="JSON tree">
      <JsonNode
        name="$"
        path={[]}
        value={value}
        onChange={onChange}
        query={search.toLowerCase()}
        depth={0}
        expand={expand}
      />
    </div>
  )
}
function JsonNode({
  name,
  path,
  value,
  onChange,
  query,
  depth,
  expand,
}: {
  name: string
  path: (string | number)[]
  value: StudioValue
  onChange: (path: (string | number)[], value: StudioValue) => void
  query: string
  depth: number
  expand: boolean
}) {
  const [open, setOpen] = useState(depth === 0 || (expand && depth < 3))
  const [limit, setLimit] = useState(100)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [error, setError] = useState('')
  const branch = value !== null && typeof value === 'object'
  const entries = branch ? Object.entries(value) : []
  const shown = query
    ? entries.filter(
        ([key, item]) =>
          key.toLowerCase().includes(query) ||
          (typeof item !== 'object' && String(item).toLowerCase().includes(query)) ||
          (item !== null && typeof item === 'object'),
      )
    : entries
  return (
    <div className={styles.treeNode}>
      <div className={styles.treeLine}>
        {branch ? (
          <button
            type="button"
            aria-label={`${open ? 'Collapse' : 'Expand'} ${name}`}
            aria-expanded={open}
            onClick={() => setOpen((value) => !value)}
          >
            {open ? '▾' : '▸'}
          </button>
        ) : (
          <span className={styles.treeSpacer} />
        )}
        <span className={styles.treeKey}>{name}</span>
        <span className={styles.muted}>:</span>
        {branch ? (
          <span className={styles.muted}>
            {Array.isArray(value) ? `[ ${entries.length} items ]` : `{ ${entries.length} keys }`}
          </span>
        ) : editing ? (
          <form
            onSubmit={(event) => {
              event.preventDefault()
              try {
                const parsed = JSON.parse(draft) as StudioValue
                onChange(path, parsed)
                setEditing(false)
                setError('')
              } catch {
                setError('Use a JSON value, such as "text", 12, true or null.')
              }
            }}
          >
            <input
              autoFocus
              aria-label={`Value at ${path.join('.') || '$'}`}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
            />
            <button>Save</button>
            <button type="button" onClick={() => setEditing(false)}>
              Cancel
            </button>
          </form>
        ) : (
          <button
            type="button"
            className={styles.jsonValue}
            data-type={value === null ? 'null' : typeof value}
            aria-label={`Edit value ${name}`}
            onClick={() => {
              setDraft(JSON.stringify(value))
              setEditing(true)
            }}
          >
            {JSON.stringify(value)}
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
      {branch && open && depth < 25 && (
        <div className={styles.treeChildren}>
          {shown.slice(0, limit).map(([key, item]) => (
            <JsonNode
              key={key}
              name={key}
              path={[...path, Array.isArray(value) ? Number(key) : key]}
              value={item}
              onChange={onChange}
              query={query}
              depth={depth + 1}
              expand={expand}
            />
          ))}
          {shown.length > limit && (
            <button className={styles.button} onClick={() => setLimit((value) => value + 100)}>
              Show next {Math.min(100, shown.length - limit)} items
            </button>
          )}
        </div>
      )}
      {branch && open && depth >= 25 && (
        <p className={styles.note}>Edit deeper values in the source panel.</p>
      )}
    </div>
  )
}
