/* OCR Studio offline support. Registered by the OCR Studio page only, scope /kits/pdf/ocr-studio.
 * It keeps the page, its scripts and the OCR runtime in Cache Storage so OCR Studio opens without a network after
 * the models were downloaded once. It never caches or sends documents: only GET requests for the app's own files.
 */
const SHELL = 'aihub-ocr-shell-v1'
const PAGE = '/kits/pdf/ocr-studio'
const STATIC = [/^\/_next\/static\//, /^\/ocr-studio\//, /^\/kits-assets\/ocr\//, /^\/kits-assets\/pdf\.worker\.min\.mjs$/, /^\/kits-assets\/(cmaps|standard_fonts)\//, /^\/fonts\//]

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) if (name.startsWith('aihub-ocr-shell-') && name !== SHELL) await caches.delete(name)
    await self.clients.claim()
  })())
})

self.addEventListener('message', (event) => {
  const data = event.data || {}
  if (data.type !== 'precache' || !Array.isArray(data.urls)) return
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL)
    for (const raw of data.urls.slice(0, 400)) {
      try {
        const url = new URL(raw, self.location.origin)
        if (url.origin !== self.location.origin) continue
        if (url.pathname !== PAGE && !STATIC.some((re) => re.test(url.pathname))) continue
        if (await cache.match(url.href)) continue
        const response = await fetch(url.href, { credentials: 'same-origin' })
        if (response.ok) await cache.put(url.href, response)
      } catch {
        // offline or blocked: skip this file
      }
    }
  })())
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  if (request.mode === 'navigate' && (url.pathname === PAGE || url.pathname === PAGE + '/')) {
    event.respondWith((async () => {
      const cache = await caches.open(SHELL)
      try {
        const fresh = await fetch(request)
        if (fresh.ok) await cache.put(PAGE, fresh.clone())
        return fresh
      } catch {
        return (await cache.match(PAGE)) || Response.error()
      }
    })())
    return
  }
  if (!STATIC.some((re) => re.test(url.pathname))) return
  event.respondWith((async () => {
    const cache = await caches.open(SHELL)
    const cached = await cache.match(request.url)
    const network = fetch(request).then(async (response) => {
      if (response.ok && response.type === 'basic') await cache.put(request.url, response.clone())
      return response
    })
    if (cached) {
      if (!url.pathname.startsWith('/_next/static/')) event.waitUntil(network.catch(() => undefined))
      return cached
    }
    return network
  })())
})
