/** Read the app's SSE protocol, including replacement replies after a retry. */
export async function readChatReply(
  response: Response,
  update: (text: string) => void,
  isCurrent: () => boolean = () => true
): Promise<{ text: string; sig?: string }> {
  if (!response.body) throw new Error('Empty response from AI')
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let text = ''
  let sig: string | undefined
  try {
    while (true) {
      const chunk = await reader.read()
      if (!isCurrent()) throw new DOMException('Request superseded', 'AbortError')
      buffer += chunk.done ? decoder.decode() : decoder.decode(chunk.value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() || ''
      if (chunk.done && buffer) lines.push(buffer)
      for (const line of lines) {
        const trimmed = line.trim()
        if (!trimmed.startsWith('data: ')) continue
        const data = trimmed.slice(6)
        if (data === '[DONE]') {
          if (!text) throw new Error('Empty response from AI')
          return { text, sig }
        }
        let frame: { error?: string; reset?: boolean; sig?: string; choices?: { delta?: { content?: string } }[] }
        try { frame = JSON.parse(data) } catch { continue }
        if (frame.error) throw new Error(frame.error)
        if (frame.reset) {
          text = ''
          sig = undefined
          update('')
        }
        if (typeof frame.sig === 'string') sig = frame.sig
        const content = frame.choices?.[0]?.delta?.content
        if (content) {
          text += content
          update(text)
        }
      }
      if (chunk.done) throw new Error('AI response interrupted. Please try again.')
    }
  } catch (error) {
    // An interrupted or rejected reply must never become saved chat context or
    // an automatically generated calendar. Keep intentionally stopped text.
    if (isCurrent() && !(error instanceof Error && error.name === 'AbortError')) update('')
    throw error
  } finally {
    await reader.cancel().catch(() => {})
  }
}
