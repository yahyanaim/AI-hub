import type { KitInput, KitResult } from './types'

export const textResult = (text: unknown): KitResult => ({
  text: typeof text === 'string' ? text : JSON.stringify(text, null, 2),
})
export const fileResult = (
  name: string,
  data: BlobPart,
  type: string,
  preview?: KitResult['preview'],
): KitResult => ({ files: [{ name, blob: new Blob([data], { type }) }], preview })
export const opt = (input: KitInput, key: string, fallback = '') => input.options[key] ?? fallback
export function num(input: KitInput, key: string, fallback = 0) {
  const raw = input.options[key]
  const value = raw === undefined || raw === '' ? fallback : Number(raw)
  if (!Number.isFinite(value)) throw new Error(`Enter a valid number for ${key}.`)
  return value
}
export function requireFile(input: KitInput): File {
  if (!input.files[0]) throw new Error('Choose a file first.')
  return input.files[0]
}
export function numbers(text: string): number[] {
  const values = text
    .trim()
    .split(/[\s,;]+/)
    .filter(Boolean)
    .map(Number)
  if (!values.length || values.some((v) => !Number.isFinite(v)))
    throw new Error('Enter numbers separated by spaces, commas or new lines.')
  return values
}
export const escapeHtml = (text: string) =>
  text.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  )
export const utf8 = (text: string) => new TextEncoder().encode(text)
export const bytesToHex = (bytes: Uint8Array) =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
export const bytesToBase64 = (bytes: Uint8Array) => {
  let s = ''
  for (let i = 0; i < bytes.length; i += 8192)
    s += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return btoa(s)
}
export const base64ToBytes = (text: string) =>
  Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
export const base64url = (bytes: Uint8Array) =>
  bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
export async function hash(data: BufferSource, algorithm = 'SHA-256') {
  return bytesToHex(new Uint8Array(await crypto.subtle.digest(algorithm, data)))
}
export function randomInt(max: number): number {
  if (!Number.isSafeInteger(max) || max < 1 || max > 0x100000000)
    throw new Error('Random range must be between 1 and 4,294,967,296.')
  const limit = Math.floor(0x100000000 / max) * max
  const bytes = new Uint32Array(1)
  do {
    crypto.getRandomValues(bytes)
  } while (bytes[0]! >= limit)
  return bytes[0]! % max
}
export function shuffle<T>(values: T[]): T[] {
  const result = [...values]
  for (let i = result.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    ;[result[i], result[j]] = [result[j]!, result[i]!]
  }
  return result
}
export const filename = (name: string, extension: string) =>
  name.replace(/\.[^.]+$/, '').replace(/[^\p{L}\p{N}_. -]/gu, '_') + extension
export async function inputText(input: KitInput) {
  return input.files[0] ? input.files[0].text() : input.text
}
