import type { Kit, KitContext, KitInput, KitResult } from './types'

export async function executeKit(
  kit: Kit,
  input: KitInput,
  context: KitContext = {},
): Promise<KitResult> {
  if (context.signal?.aborted) throw new Error('Processing cancelled.')
  switch (kit.engine) {
    case 'text':
      return (await import('./engines/text')).runText(kit.slug, input)
    case 'developer':
      return (await import('./engines/developer')).runDeveloper(kit.slug, input)
    case 'data':
      return (await import('./engines/data')).runData(kit.slug, input)
    case 'calculator':
      return (await import('./engines/calculator')).runCalculator(kit.slug, input)
    case 'security':
      return (await import('./engines/security')).runSecurity(kit.slug, input)
    case 'image':
      return (await import('./engines/image')).runImage(kit.slug, input, context)
    case 'pdf':
      return (await import('./engines/pdf')).runPDF(kit.slug, input, context)
    case 'design':
      return (await import('./engines/design')).runDesign(kit.slug, input)
    case 'files':
      return (await import('./engines/files')).runFiles(kit.slug, input)
    case 'media':
      return (await import('./engines/media')).runMedia(kit.slug, input, context)
    case 'document':
      return (await import('./engines/document')).runDocument(kit.slug, input)
    default:
      throw new Error('This kit uses its interactive workspace.')
  }
}

const browserOperations = new Set(
  'http-client browser-info user-agent keyboard-tester html-playground css-playground javascript-playground code-to-image'.split(
    ' ',
  ),
)
export async function runKit(
  kit: Kit,
  input: KitInput,
  context: KitContext = {},
): Promise<KitResult> {
  if (kit.slug === 'browser-info')
    return {
      text: JSON.stringify(
        {
          userAgent: navigator.userAgent,
          language: navigator.language,
          languages: navigator.languages,
          cookiesEnabled: navigator.cookieEnabled,
          hardwareConcurrency: navigator.hardwareConcurrency,
          online: navigator.onLine,
          viewport: { width: window.innerWidth, height: window.innerHeight },
          screen: { width: screen.width, height: screen.height, pixelRatio: devicePixelRatio },
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        },
        null,
        2,
      ),
    }
  if (kit.slug === 'user-agent') {
    const ua = input.text || navigator.userAgent
    return {
      text: JSON.stringify(
        {
          raw: ua,
          browser:
            /Edg\/([\d.]+)/.exec(ua)?.[0] ||
            /Firefox\/([\d.]+)/.exec(ua)?.[0] ||
            /Chrome\/([\d.]+)/.exec(ua)?.[0] ||
            /Version\/([\d.]+).*Safari/.exec(ua)?.[0] ||
            'Unknown',
          mobile: /Mobile|Android|iPhone/.test(ua),
          platform: /Windows/.test(ua)
            ? 'Windows'
            : /Android/.test(ua)
              ? 'Android'
              : /iPhone|iPad/.test(ua)
                ? 'iOS / iPadOS'
                : /Macintosh/.test(ua)
                  ? 'macOS'
                  : /Linux/.test(ua)
                    ? 'Linux'
                    : 'Unknown',
        },
        null,
        2,
      ),
    }
  }
  if (kit.slug === 'http-client') {
    const url = new URL(input.text.trim())
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && url.hostname === 'localhost'))
      throw new Error('Use an HTTPS endpoint.')
    const method = (input.options.method || 'GET').toUpperCase()
    if (!['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'].includes(method))
      throw new Error('Choose a valid HTTP method.')
    const response = await fetch(url.href, {
      method,
      body: ['GET', 'HEAD'].includes(method) ? undefined : input.secondary || undefined,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: context.signal,
    })
    const reader = response.body?.getReader(),
      decoder = new TextDecoder()
    let size = 0,
      body = ''
    if (reader)
      try {
        while (true) {
          const result = await reader.read()
          if (result.done) break
          size += result.value.length
          if (size > 2 * 1024 * 1024) throw new Error('Response exceeds the 2 MB preview limit.')
          body += decoder.decode(result.value, { stream: true })
        }
        body += decoder.decode()
      } finally {
        await reader.cancel()
      }
    return {
      text: JSON.stringify(
        {
          status: response.status,
          statusText: response.statusText,
          headers: Object.fromEntries(response.headers),
          body,
        },
        null,
        2,
      ),
    }
  }
  if (
    ['text', 'developer', 'data', 'calculator', 'security'].includes(kit.engine) &&
    !browserOperations.has(kit.slug)
  ) {
    return new Promise((resolve, reject) => {
      const worker = new Worker(new URL('./worker.ts', import.meta.url))
      const finish = () => {
        clearTimeout(timeout)
        worker.terminate()
        context.signal?.removeEventListener('abort', abort)
      }
      const abort = () => {
        finish()
        reject(new Error('Processing cancelled.'))
      }
      const timeout = setTimeout(() => {
        finish()
        reject(
          new Error(
            'This operation took too long. Try a smaller input or a simpler regular expression.',
          ),
        )
      }, 45000)
      worker.onmessage = ({ data }) => {
        finish()
        data.error ? reject(new Error(data.error)) : resolve(data.result)
      }
      worker.onerror = () => {
        finish()
        reject(new Error('The tool could not start. Reload the page and try again.'))
      }
      context.signal?.addEventListener('abort', abort, { once: true })
      worker.postMessage({ kit, input })
    })
  }
  return executeKit(kit, input, context)
}
