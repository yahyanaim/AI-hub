/* eslint-disable @next/next/no-img-element -- Authenticator QR codes are generated locally as data URLs. */
'use client'
import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Kit } from '@/lib/kits/types'
import { parseTotp, totpAt } from '@/lib/kits/developer-tools/security'
import styles from './developer-tools.module.css'

export function TotpWorkbench({
  kit,
  toolbarTarget,
  onStatusChange,
}: {
  kit: Kit
  toolbarTarget?: HTMLElement | null
  onStatusChange?: (message: string) => void
}) {
  const [source, setSource] = useState(''),
    [algorithm, setAlgorithm] = useState('SHA-1'),
    [digits, setDigits] = useState('6'),
    [period, setPeriod] = useState('30'),
    [issuer, setIssuer] = useState(''),
    [account, setAccount] = useState('Account')
  const [now, setNow] = useState(Date.now()),
    [code, setCode] = useState(''),
    [qr, setQr] = useState(''),
    [qrSvg, setQrSvg] = useState(''),
    [runtimeError, setRuntimeError] = useState(''),
    [copied, setCopied] = useState(false)
  const parsed = useMemo(() => {
    if (!source.trim()) return { settings: null, error: '' }
    try {
      return {
        settings: parseTotp(source, { algorithm, digits, period, issuer, account }),
        error: '',
      }
    } catch (error) {
      return { settings: null, error: (error as Error).message }
    }
  }, [source, algorithm, digits, period, issuer, account])
  const settings = parsed.settings,
    epoch = settings ? Math.floor(now / 1000 / settings.period) : 0
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  useEffect(() => {
    let active = true
    setCode('')
    setRuntimeError('')
    if (settings)
      void totpAt(settings)
        .then((result) => {
          if (active) setCode(result.code)
        })
        .catch((error) => {
          if (active) setRuntimeError(error.message)
        })
    return () => {
      active = false
    }
  }, [settings, epoch])
  useEffect(() => {
    let active = true
    setQr('')
    setQrSvg('')
    if (settings)
      void import('qrcode')
        .then((module) =>
          module.toString(settings.uri, {
            type: 'svg',
            margin: 2,
            width: 240,
            color: { dark: '#172033', light: '#ffffff' },
          }),
        )
        .then((svg) => {
          if (active) {
            setQrSvg(svg)
            setQr('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg))
          }
        })
        .catch((error) => {
          if (active) setRuntimeError(error.message)
        })
    return () => {
      active = false
    }
  }, [settings])
  const remaining = settings ? Math.ceil(settings.period - ((now / 1000) % settings.period)) : 0
  const error = parsed.error || runtimeError
  useEffect(() => {
    onStatusChange?.(
      error
        ? 'Check the authenticator settings'
        : code
          ? `Live authenticator · Refreshes every ${settings?.period} seconds`
          : 'Enter a secret or otpauth link',
    )
  }, [code, error, onStatusChange, settings?.period])
  async function copy() {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      setRuntimeError('Clipboard access is unavailable. Select the code to copy it.')
    }
  }
  function downloadQr() {
    const url = URL.createObjectURL(new Blob([qrSvg], { type: 'image/svg+xml' })),
      link = document.createElement('a')
    link.href = url
    link.download = 'authenticator-setup.svg'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1500)
  }
  const toolbar = (
    <div className={styles.toolbar}>
      <button disabled={!code} onClick={() => void copy()}>
        {copied ? 'Copied' : 'Copy code'}
      </button>
      <button disabled={!qrSvg} onClick={downloadQr}>
        Download setup QR
      </button>
    </div>
  )
  return (
    <section className={styles.workspace} aria-label={`${kit.name} live authenticator`}>
      {toolbarTarget ? createPortal(toolbar, toolbarTarget) : toolbar}
      <div className={styles.columns}>
        <div className={styles.panel}>
          <h2>Authenticator settings</h2>
          <label className={styles.field}>
            Base32 secret or otpauth://totp link
            <textarea
              aria-label="Authenticator secret or setup link"
              value={source}
              onChange={(event) => setSource(event.target.value)}
              spellCheck={false}
              autoComplete="off"
              rows={4}
            />
          </label>
          <div className={styles.fields}>
            <label className={styles.field}>
              Algorithm
              <select value={algorithm} onChange={(event) => setAlgorithm(event.target.value)}>
                {['SHA-1', 'SHA-256', 'SHA-512'].map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </label>
            <label className={styles.field}>
              Digits
              <select value={digits} onChange={(event) => setDigits(event.target.value)}>
                {['6', '7', '8'].map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </label>
            <label className={styles.field}>
              Period (seconds)
              <input
                type="number"
                min={5}
                max={300}
                value={period}
                onChange={(event) => setPeriod(event.target.value)}
              />
            </label>
            <label className={styles.field}>
              Issuer
              <input value={issuer} onChange={(event) => setIssuer(event.target.value)} />
            </label>
            <label className={styles.field}>
              Account
              <input value={account} onChange={(event) => setAccount(event.target.value)} />
            </label>
          </div>
          <p className={styles.note}>
            Settings contained in an otpauth link take precedence over these controls. The setup QR
            contains the authenticator secret. Nothing is uploaded or saved.
          </p>
          {error && (
            <p className={styles.error} role="alert">
              {error}
            </p>
          )}
        </div>
        <div className={styles.result}>
          <p className={styles.label}>
            {settings?.issuer || 'Authenticator'}
            {settings?.account ? ' · ' + settings.account : ''}
          </p>
          <output className={styles.code} aria-label="Current authenticator code">
            {code || '— — — — — —'}
          </output>
          {settings && (
            <>
              <p>
                New code in {remaining}s · {settings.algorithm}
              </p>
              <progress aria-label="Code validity" value={remaining} max={settings.period} />
            </>
          )}
          {qr && (
            <figure className={styles.qr}>
              <img src={qr} alt="Authenticator setup QR code" width={240} height={240} />
              <figcaption>Scan to add this authenticator</figcaption>
            </figure>
          )}
        </div>
      </div>
    </section>
  )
}
