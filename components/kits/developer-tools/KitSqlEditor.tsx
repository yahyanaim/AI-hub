'use client'
import { useEffect, useRef } from 'react'
import { Annotation, EditorState } from '@codemirror/state'
import { EditorView, placeholder as editorPlaceholder } from '@codemirror/view'
import { basicSetup } from 'codemirror'
import { HighlightStyle, StreamLanguage, syntaxHighlighting } from '@codemirror/language'
import { tags } from '@lezer/highlight'
import {
  standardSQL,
  pgSQL,
  mySQL,
  mariaDB,
  sqlite,
  msSQL,
  plSQL,
  hive,
  sparkSQL,
} from '@codemirror/legacy-modes/mode/sql'
import styles from './developer-tools.module.css'
const external = Annotation.define<boolean>()
export function KitSqlEditor({
  value,
  onChange,
  disabled = false,
  dialect = 'sql',
  id = 'kit-primary-input',
  ariaLabel = 'SQL source',
  placeholder = 'Paste a SQL query',
}: {
  value: string
  onChange: (value: string) => void
  disabled?: boolean
  dialect?: string
  id?: string
  ariaLabel?: string
  placeholder?: string
}) {
  const host = useRef<HTMLDivElement>(null),
    view = useRef<EditorView | null>(null),
    current = useRef({ value, onChange })
  current.current = { value, onChange }
  const large = value.length > 2000000
  useEffect(() => {
    if (!host.current || large) return
    const languages: Record<string, typeof standardSQL> = {
      postgresql: pgSQL,
      mysql: mySQL,
      mariadb: mariaDB,
      sqlite,
      transactsql: msSQL,
      plsql: plSQL,
      hive,
      spark: sparkSQL,
    }
    const editor = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: current.current.value,
        extensions: [
          basicSetup,
          StreamLanguage.define(languages[dialect] || standardSQL),
          editorPlaceholder(placeholder),
          EditorState.readOnly.of(disabled),
          EditorView.editable.of(!disabled),
          EditorView.contentAttributes.of({ 'aria-label': ariaLabel, id, spellcheck: 'false' }),
          syntaxHighlighting(
            HighlightStyle.define([
              { tag: [tags.keyword, tags.operatorKeyword, tags.typeName], color: '#f97316' },
              { tag: [tags.string, tags.special(tags.string)], color: '#16a34a' },
              { tag: [tags.number, tags.bool, tags.null], color: '#8b5cf6' },
              { tag: tags.comment, color: '#94a3b8', fontStyle: 'italic' },
            ]),
          ),
          EditorView.theme({
            '&': { height: '100%', fontSize: '13px', backgroundColor: 'transparent' },
            '.cm-scroller': {
              overflow: 'auto',
              fontFamily: 'ui-monospace, SFMono-Regular, monospace',
            },
            '.cm-content': { padding: '16px' },
            '.cm-gutters': {
              backgroundColor: 'transparent',
              borderRight: '1px solid hsl(var(--border))',
              color: 'hsl(var(--muted-foreground))',
            },
            '&.cm-focused': { outline: 'none' },
          }),
          EditorView.updateListener.of((update) => {
            if (
              update.docChanged &&
              !update.transactions.some((transaction) => transaction.annotation(external))
            )
              current.current.onChange(update.state.doc.toString())
          }),
        ],
      }),
    })
    view.current = editor
    return () => {
      view.current = null
      editor.destroy()
    }
  }, [dialect, disabled, id, ariaLabel, placeholder, large])
  useEffect(() => {
    const editor = view.current
    if (editor && editor.state.doc.toString() !== value)
      editor.dispatch({
        changes: { from: 0, to: editor.state.doc.length, insert: value },
        annotations: external.of(true),
      })
  }, [value])
  return large ? (
    <textarea
      className={styles.sqlFallback}
      id={id}
      aria-label={ariaLabel}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      disabled={disabled}
      spellCheck={false}
    />
  ) : (
    <div ref={host} className={styles.sqlEditor} />
  )
}
