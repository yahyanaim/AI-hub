// Decode the independent 2 KB LZ4 blocks in Emscripten's file-packager output.
// This runs at build time; browsers keep using the upstream basic data package.
export function readPackageMetadata(source) {
  const start = source.indexOf('loadPackage({"files":')
  if (start < 0) throw new Error('Unexpected TeX package metadata.')
  return JSON.parse(source.slice(start + 'loadPackage('.length).split(');')[0])
}

export function readCompressedMetadata(source) {
  const match = source.match(/var compressedData = (\{[^\n]+\})/)
  if (!match) throw new Error('Unexpected TeX compression metadata.')
  return JSON.parse(match[1])
}

export function decodeLz4Block(input, expectedSize) {
  const output = new Uint8Array(expectedSize)
  let from = 0,
    to = 0
  while (from < input.length) {
    const token = input[from++]
    let literals = token >>> 4
    if (literals === 15) {
      let extra
      do {
        extra = input[from++]
        literals += extra
      } while (extra === 255 && from < input.length)
    }
    if (from + literals > input.length || to + literals > output.length)
      throw new Error('Invalid LZ4 literal length.')
    output.set(input.subarray(from, from + literals), to)
    from += literals
    to += literals
    if (from === input.length) break
    if (from + 2 > input.length) throw new Error('Invalid LZ4 match offset.')
    const offset = input[from++] | (input[from++] << 8)
    let length = (token & 15) + 4
    if ((token & 15) === 15) {
      let extra
      do {
        extra = input[from++]
        length += extra
      } while (extra === 255 && from < input.length)
    }
    if (!offset || offset > to || to + length > output.length)
      throw new Error('Invalid LZ4 match length.')
    for (let i = 0; i < length; i++) {
      output[to] = output[to - offset]
      to++
    }
  }
  if (to !== expectedSize) throw new Error('Truncated LZ4 block.')
  return output
}

export function unpackData(source, compressed) {
  const metadata = readPackageMetadata(source)
  const index = readCompressedMetadata(source)
  const size = Math.max(...metadata.files.map((file) => file.end))
  const output = new Uint8Array(size)
  for (let block = 0; block < index.offsets.length; block++) {
    const start = index.offsets[block]
    const bytes = compressed.subarray(start, start + index.sizes[block])
    const count = Math.min(2048, size - block * 2048)
    if (count <= 0) break
    output.set(index.successes[block] ? decodeLz4Block(bytes, count) : bytes, block * 2048)
  }
  return { files: metadata.files, bytes: output }
}

export async function unpackSelectedFiles(source, read, predicate) {
  const metadata = readPackageMetadata(source)
  const index = readCompressedMetadata(source)
  const total = Math.max(...metadata.files.map((file) => file.end))
  const files = []
  for (const file of metadata.files.filter(predicate)) {
    const bytes = new Uint8Array(file.end - file.start)
    for (let block = Math.floor(file.start / 2048); block * 2048 < file.end; block++) {
      const compressed = await read(index.offsets[block], index.sizes[block])
      const decoded = index.successes[block]
        ? decodeLz4Block(compressed, Math.min(2048, total - block * 2048))
        : compressed
      const from = Math.max(file.start, block * 2048)
      const to = Math.min(file.end, (block + 1) * 2048)
      bytes.set(decoded.subarray(from - block * 2048, to - block * 2048), from - file.start)
    }
    files.push({ filename: file.filename, bytes })
  }
  return files
}
