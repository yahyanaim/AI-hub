// Allows `import 'server-only'` in Node/tsx test scripts under Next.js 15 + React 18
// without enabling the global `--conditions=react-server` flag (which causes
// react@18's `react.shared-subset.js` to throw when `next/server` imports `react`).
const Module = require('node:module')

const origResolve = Module._resolveFilename
Module._resolveFilename = function resolveServerOnly(request, parent, isMain, options) {
  if (request === 'server-only') return __filename
  return origResolve.call(this, request, parent, isMain, options)
}
