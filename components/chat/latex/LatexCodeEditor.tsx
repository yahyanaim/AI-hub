'use client'

import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import { EditorState, Annotation } from '@codemirror/state'
import { EditorView, keymap } from '@codemirror/view'
import { basicSetup } from 'codemirror'
import { HighlightStyle, StreamLanguage, syntaxHighlighting } from '@codemirror/language'
import { tags } from '@lezer/highlight'
import { stex } from '@codemirror/legacy-modes/mode/stex'
import { autocompletion, type CompletionContext } from '@codemirror/autocomplete'
import { MAX_SOURCE_BYTES } from '@/lib/latex/project'

export type LatexSelection = { from: number; to: number }
export type LatexEditorHandle = {
  insert: (before: string, after?: string) => void
  goToLine: (line: number) => void
}
const externalUpdate = Annotation.define<boolean>()
const commands = [
  'documentclass',
  'usepackage',
  'begin',
  'end',
  'section',
  'subsection',
  'textbf',
  'textit',
  'item',
  'includegraphics',
  'label',
  'ref',
  'cite',
  'bibliography',
  'bibliographystyle',
  'newcommand',
  'setmainfont',
  'newfontfamily',
  'href',
  'title',
  'author',
  'maketitle',
]
function complete(context: CompletionContext) {
  const word = context.matchBefore(/\\[A-Za-z]*/)
  if (!word) return null
  return {
    from: word.from,
    options: commands.map((command) => ({ label: '\\' + command, type: 'keyword' })),
  }
}

export const LatexCodeEditor = forwardRef<
  LatexEditorHandle,
  {
    value: string
    onChange: (value: string) => void
    onSelection: (range: LatexSelection) => void
    onCompile: () => void
  }
>(function LatexCodeEditor({ value, onChange, onSelection, onCompile }, ref) {
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  const callbacks = useRef({ onChange, onSelection, onCompile })
  callbacks.current = { onChange, onSelection, onCompile }
  useImperativeHandle(
    ref,
    () => ({
      insert(before, after = '') {
        const editor = view.current
        if (!editor) return
        const { from, to } = editor.state.selection.main
        const selected = editor.state.doc.sliceString(from, to)
        editor.dispatch({
          changes: { from, to, insert: before + selected + after },
          selection: { anchor: from + before.length, head: from + before.length + selected.length },
          userEvent: 'input',
        })
        editor.focus()
      },
      goToLine(line) {
        const editor = view.current
        if (!editor) return
        const position = editor.state.doc.line(
          Math.min(editor.state.doc.lines, Math.max(1, line)),
        ).from
        editor.dispatch({ selection: { anchor: position }, scrollIntoView: true })
        editor.focus()
      },
    }),
    [],
  )
  useEffect(() => {
    if (!host.current) return
    const editor = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: value,
        extensions: [
          basicSetup,
          StreamLanguage.define(stex),
          syntaxHighlighting(
            HighlightStyle.define([
              {
                tag: [tags.keyword, tags.atom, tags.meta, tags.controlKeyword],
                color: 'var(--latex-command)',
              },
              { tag: [tags.string, tags.special(tags.string)], color: 'var(--latex-string)' },
              { tag: [tags.comment], color: 'hsl(var(--muted-foreground))', fontStyle: 'italic' },
              { tag: [tags.number, tags.bool, tags.typeName], color: 'var(--latex-number)' },
              {
                tag: [tags.bracket, tags.operator, tags.punctuation],
                color: 'hsl(var(--foreground))',
              },
              { tag: [tags.invalid], textDecoration: 'underline wavy #e16c5a' },
            ]),
          ),
          autocompletion({ override: [complete] }),
          EditorState.transactionFilter.of((transaction) =>
            transaction.newDoc.length > MAX_SOURCE_BYTES ? [] : transaction,
          ),
          EditorView.contentAttributes.of({
            'aria-label': 'LaTeX source code',
            spellcheck: 'false',
            autocapitalize: 'off',
            dir: 'ltr',
          }),
          keymap.of([
            {
              key: 'Mod-s',
              run: () => {
                callbacks.current.onCompile()
                return true
              },
            },
          ]),
          EditorView.theme({
            '&': {
              height: '100%',
              backgroundColor: 'transparent',
              color: 'hsl(var(--foreground))',
              fontSize: '12px',
            },
            '.cm-scroller': {
              overflow: 'auto',
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
              lineHeight: '1.8',
            },
            '.cm-content': { padding: '16px 8px', minHeight: '100%' },
            '.cm-gutters': {
              backgroundColor: 'transparent',
              border: 'none',
              color: 'hsl(var(--muted-foreground))',
            },
            '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: 'rgba(249,115,22,.045)' },
            '.cm-cursor': { borderLeftColor: '#f97316' },
            '&.cm-focused': { outline: 'none' },
            '.cm-selectionBackground, &.cm-focused .cm-selectionBackground': {
              backgroundColor: 'rgba(249,115,22,.19)',
            },
            '.cm-panels, .cm-tooltip': {
              backgroundColor: 'hsl(var(--background))',
              color: 'hsl(var(--foreground))',
              borderColor: 'hsl(var(--border))',
            },
          }),
          EditorView.updateListener.of((update) => {
            if (
              update.docChanged &&
              !update.transactions.some((transaction) => transaction.annotation(externalUpdate))
            )
              callbacks.current.onChange(update.state.doc.toString())
            if (update.selectionSet || update.docChanged) {
              const { from, to } = update.state.selection.main
              callbacks.current.onSelection({ from, to })
            }
          }),
        ],
      }),
    })
    view.current = editor
    return () => {
      editor.destroy()
      view.current = null
    }
    // A file remount owns its editor state; external text changes are synchronized below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    const editor = view.current
    if (!editor || editor.state.doc.toString() === value) return
    const anchor = Math.min(editor.state.selection.main.anchor, value.length)
    editor.dispatch({
      changes: { from: 0, to: editor.state.doc.length, insert: value },
      selection: { anchor },
      annotations: externalUpdate.of(true),
    })
  }, [value])
  return <div ref={host} className="h-full min-h-0 min-w-0" />
})
