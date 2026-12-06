// Original AIHubTools bridge. The independent upstream worker is unmodified.
importScripts('busytex_worker.js')
const upstreamMessage = self.onmessage
self.onunhandledrejection = (event) => {
  self.postMessage({ exception: event.reason?.message || 'The TeX runtime could not be loaded.' })
}
self.onmessage = async (event) => {
  try {
    if (event.data.files && self.pipeline) {
      const texModule = await self.pipeline.Module
      const response = await fetch(new URL('texlive-union.lsr', self.location.href))
      if (!response.ok) throw new Error('The TeX package index could not be loaded.')
      // kpathsea uses an ls-R database. Replace it only after the basic LZ4
      // filesystem and supplemental files have both finished mounting.
      const filename = '/texlive/texmf-dist/ls-R'
      if (texModule.FS.analyzePath(filename).exists) texModule.FS.unlink(filename)
      texModule.FS.writeFile(filename, await response.text())
    }
    await upstreamMessage(event)
  } catch (error) {
    self.postMessage({ exception: error.message || String(error) })
  }
}
