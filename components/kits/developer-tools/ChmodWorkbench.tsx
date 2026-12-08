'use client'
import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Kit } from '@/lib/kits/types'
import { chmodResult } from '@/lib/kits/developer-tools/utilities'
import styles from './developer-tools.module.css'
export function ChmodWorkbench({
  kit,
  toolbarTarget,
  onStatusChange,
}: {
  kit: Kit
  toolbarTarget?: HTMLElement | null
  onStatusChange?: (message: string) => void
}) {
  const [source, setSource] = useState('755'),
    [base, setBase] = useState('644'),
    [mask, setMask] = useState('022'),
    [directory, setDirectory] = useState(false),
    [operation, setOperation] = useState('permissions'),
    [clipboardError, setClipboardError] = useState(''),
    [copied, setCopied] = useState(false)
  const parsed = useMemo(() => {
    try {
      return {
        result: chmodResult(source, {
          text: source,
          secondary: '',
          files: [],
          options: {
            chmodMode: operation,
            baseMode: base,
            umask: mask,
            directory: String(directory),
          },
        }),
        error: '',
      }
    } catch (error) {
      return { result: null, error: (error as Error).message }
    }
  }, [source, base, mask, directory, operation])
  const result = parsed.result,
    mode = result && 'mode' in result ? parseInt(result.mode || '0', 8) : 0
  useEffect(
    () =>
      onStatusChange?.(
        parsed.error
          ? 'Check the permission values'
          : result && 'mode' in result
            ? `${result.mode} · ${result.permissions}`
            : 'Umask calculation · Local only',
      ),
    [result, parsed.error, onStatusChange],
  )
  function bit(value: number, checked: boolean) {
    setSource(((checked ? mode | value : mode & ~value) & 0o7777).toString(8).padStart(3, '0'))
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(
        result && 'mode' in result ? result.mode || '' : JSON.stringify(result, null, 2),
      )
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      setClipboardError('Clipboard access is unavailable. Select the result to copy it.')
    }
  }
  const toolbar = (
    <div className={styles.toolbar}>
      <button disabled={!result} onClick={() => void copy()}>
        {copied ? 'Copied' : 'Copy result'}
      </button>
      <button
        onClick={() => {
          setSource('755')
          setBase('644')
          setMask('022')
          setOperation('permissions')
          setDirectory(false)
          setClipboardError('')
        }}
      >
        Reset
      </button>
    </div>
  )
  return (
    <section className={styles.workspace} aria-label={`${kit.name} interactive permissions`}>
      {toolbarTarget ? createPortal(toolbar, toolbarTarget) : toolbar}
      <div className={styles.columns}>
        <div className={styles.panel}>
          <div className={styles.toolbar}>
            <button
              aria-pressed={operation === 'permissions'}
              onClick={() => setOperation('permissions')}
            >
              Permissions
            </button>
            <button aria-pressed={operation === 'umask'} onClick={() => setOperation('umask')}>
              Umask
            </button>
          </div>
          {operation === 'permissions' && (
            <>
              <label className={styles.field}>
                Octal, symbolic permissions or change expression
                <input
                  aria-label="Permission mode"
                  value={source}
                  onChange={(event) => setSource(event.target.value)}
                  placeholder="755, rwxr-xr-x or u+rw,g=r,o="
                  spellCheck={false}
                />
              </label>
              <div className={styles.toolbar}>
                {['644', '755', '600', '700', '777', '4755', '1777'].map((value) => (
                  <button key={value} onClick={() => setSource(value)}>
                    {value}
                  </button>
                ))}
              </div>
              <label className={styles.field}>
                Base mode for symbolic changes
                <input value={base} onChange={(event) => setBase(event.target.value)} />
              </label>
            </>
          )}
          <label className={styles.field}>
            Umask
            <input
              aria-label="Umask"
              value={mask}
              onChange={(event) => setMask(event.target.value)}
            />
          </label>
          <label className={styles.checkbox}>
            <input
              type="checkbox"
              checked={directory}
              onChange={(event) => setDirectory(event.target.checked)}
            />
            Directory (conditional X)
          </label>
          {(parsed.error || clipboardError) && (
            <p className={styles.error} role="alert">
              {parsed.error || clipboardError}
            </p>
          )}
          <p className={styles.note}>
            Calculates permission modes without changing any file on your device.
          </p>
        </div>
        <div className={styles.panel}>
          {operation === 'permissions' ? (
            <>
              <output className={styles.code}>
                {result && 'mode' in result ? result.mode : '—'}
              </output>
              <p className={styles.symbolic}>
                {result && 'permissions' in result ? result.permissions : 'rwxrwxrwx'}
              </p>
              <table className={styles.permissions}>
                <thead>
                  <tr>
                    <th>Access</th>
                    <th>Owner</th>
                    <th>Group</th>
                    <th>Others</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    ['Read', 4],
                    ['Write', 2],
                    ['Execute', 1],
                  ].map(([label, value]) => (
                    <tr key={label}>
                      <th>{label}</th>
                      {[6, 3, 0].map((shift, index) => (
                        <td key={shift}>
                          <input
                            type="checkbox"
                            aria-label={`${['Owner', 'Group', 'Others'][index]} ${label}`}
                            disabled={!result}
                            checked={!!(mode & (Number(value) << shift))}
                            onChange={(event) => bit(Number(value) << shift, event.target.checked)}
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className={styles.fields}>
                {[
                  ['Set UID', 0o4000],
                  ['Set GID', 0o2000],
                  ['Sticky', 0o1000],
                ].map(([label, value]) => (
                  <label className={styles.checkbox} key={label}>
                    <input
                      type="checkbox"
                      disabled={!result}
                      checked={!!(mode & Number(value))}
                      onChange={(event) => bit(Number(value), event.target.checked)}
                    />
                    {label}
                  </label>
                ))}
              </div>
            </>
          ) : (
            <>
              <h2>Default creation permissions</h2>
              <dl className={styles.metrics}>
                <dt>New files</dt>
                <dd>{result && 'newFileMode' in result ? result.newFileMode : '—'}</dd>
                <dt>New directories</dt>
                <dd>{result && 'newDirectoryMode' in result ? result.newDirectoryMode : '—'}</dd>
              </dl>
              <p className={styles.note}>
                Calculated from 666 for files and 777 for directories, minus the umask bits.
              </p>
            </>
          )}
        </div>
      </div>
    </section>
  )
}
