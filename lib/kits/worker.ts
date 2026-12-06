import type { Kit, KitInput } from './types'

self.onmessage = async ({ data }) => {
  try {
    const kit = data.kit as Kit,
      input = data.input as KitInput
    const result =
      kit.engine === 'text'
        ? await (await import('./engines/text')).runText(kit.slug, input)
        : kit.engine === 'developer'
          ? await (await import('./engines/developer')).runDeveloper(kit.slug, input)
          : kit.engine === 'data'
            ? await (await import('./engines/data')).runData(kit.slug, input)
            : kit.engine === 'calculator'
              ? await (await import('./engines/calculator')).runCalculator(kit.slug, input)
              : await (await import('./engines/security')).runSecurity(kit.slug, input)
    self.postMessage({ result })
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : 'Processing failed.' })
  }
}
