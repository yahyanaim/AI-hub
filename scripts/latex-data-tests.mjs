import assert from 'node:assert/strict'
import { decodeLz4Block, readPackageMetadata, unpackSelectedFiles } from './latex-data.mjs'

assert.deepEqual(
  decodeLz4Block(new Uint8Array([0x30, 97, 98, 99]), 3),
  new TextEncoder().encode('abc'),
)
assert.deepEqual(
  decodeLz4Block(new Uint8Array([0x32, 97, 98, 99, 3, 0]), 9),
  new TextEncoder().encode('abcabcabc'),
)
assert.throws(() => decodeLz4Block(new Uint8Array([0x30, 97]), 3), /literal/)
assert.throws(() => decodeLz4Block(new Uint8Array([0, 0, 0]), 4), /match/)
assert.throws(() => decodeLz4Block(new Uint8Array([0x10, 97]), 3), /Truncated/)
assert.throws(() => readPackageMetadata('unexpected'), /metadata/)
// Select a file spanning two blocks without reading the rest of the archive.
const bytes = new Uint8Array(4096).map((_, index) => index % 251)
const metadata = {
  files: [
    { filename: '/texlive/test.sty', start: 2040, end: 2060 },
    { filename: '/unused', start: 2060, end: 4096 },
  ],
}
const source = `var compressedData = ${JSON.stringify({ offsets: [0, 2048], sizes: [2048, 2048], successes: [0, 0] })}\nloadPackage(${JSON.stringify(metadata)});`
const files = await unpackSelectedFiles(
  source,
  async (offset, size) => bytes.slice(offset, offset + size),
  (file) => file.filename.endsWith('.sty'),
)
assert.equal(files.length, 1)
assert.deepEqual(files[0].bytes, bytes.slice(2040, 2060))
console.log('LaTeX assets: 8 decoding, corruption and selective extraction checks passed.')
