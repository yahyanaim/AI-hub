import { runDataStudio } from './data-studio'

self.onmessage = async ({ data }) => {
  try {
    self.postMessage({ id: data.id, result: await runDataStudio(data.request) })
  } catch (error) {
    self.postMessage({
      id: data.id,
      error: error instanceof Error ? error.message : 'The data operation failed.',
    })
  }
}
