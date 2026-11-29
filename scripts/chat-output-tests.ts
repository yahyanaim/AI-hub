import assert from 'node:assert/strict'
import { ChatOutputGuard, detectChatOutputIssue } from '../lib/server/chat-output'
import { buildModelConversation, signAssistantReply } from '../lib/server/chat-context'
import { readChatReply } from '../lib/chat/stream'

let passed = 0
async function test(name: string, run: () => unknown | Promise<unknown>) {
  await run()
  passed++
  console.log(`ok    ${name}`)
}

const enc = new TextEncoder()
const frame = (value: unknown) => `data: ${JSON.stringify(value)}\n\n`
const content = (text: string) => frame({ choices: [{ delta: { content: text } }] })
function response(data: string, size = 7) {
  return new Response(new ReadableStream({
    start(controller) {
      const bytes = enc.encode(data)
      for (let i = 0; i < bytes.length; i += size) controller.enqueue(bytes.slice(i, i + size))
      controller.close()
    },
  }))
}

async function main() {
  for (const size of [1, 7, 64, 4096]) {
    for (const bad of [
      'garbled text.\n\n'.repeat(40),
      'SaaS multi-10\n'.repeat(8),
      ']<]minimax[>[</content>]<]minimax[>[</invoke>',
      '</invoke> '.repeat(15),
      'نص مكرر.\n'.repeat(10),
    ]) {
      await test(`rejects reported corruption with ${size}-character chunks: ${bad.slice(0, 30)}`, () => {
        const guard = new ChatOutputGuard()
        let visible = ''
        assert.throws(() => {
          for (let i = 0; i < bad.length; i += size) visible += guard.push(bad.slice(i, i + size))
          visible += guard.end()
        }, /Invalid AI output/)
        assert.doesNotMatch(visible, /minimax|invoke|garbled text/)
      })
    }
  }
  await test('normal numbered lessons, code, tables, emoji and Arabic remain intact', () => {
    const text = '# MERN Plan 🎯\n' + Array.from({ length: 30 }, (_, i) => `- Lesson ${i + 1}: Build feature ${i + 1} using React and MongoDB.\n`).join('') + '\nمرحبًا! ما التطبيق الذي ترغب في بنائه؟\n```js\nfor (let i = 0; i < 5; i++) console.log(i)\n```'
    const guard = new ChatOutputGuard()
    let visible = ''
    for (let i = 0; i < text.length; i += 7) visible += guard.push(text.slice(i, i + 7))
    visible += guard.end()
    assert.equal(visible, text)
    assert.equal(detectChatOutputIssue('A course about MiniMax, OpenAI or invoking a function.'), null)
    assert.equal(detectChatOutputIssue('An XML example: <invoke>run</invoke>'), null)
  })
  await test('previously signed corrupt replies are removed from model context', () => {
    const bad = 'garbled text.\n'.repeat(12)
    const turns = buildModelConversation([
      { role: 'user', content: 'MERN Stack / SaaS / free courses' },
      { role: 'assistant', content: bad, sig: signAssistantReply(bad) },
      { role: 'user', content: 'Please continue' },
    ])
    assert(!JSON.stringify(turns).includes('garbled text'))
    assert(JSON.stringify(turns).includes('MERN Stack'))
  })
  await test('reset clears old content and signatures before accepting replacement', async () => {
    const updates: string[] = []
    const data = content('Rejected prefix') + frame({ sig: 'old-signature' }) + frame({ reset: true }) + content('Clean replacement 🎯') + frame({ sig: 'new-signature' }) + 'data: [DONE]\n\n'
    const reply = await readChatReply(response(data, 1), text => updates.push(text))
    assert.deepEqual(reply, { text: 'Clean replacement 🎯', sig: 'new-signature' })
    assert(updates.includes(''))
    assert.equal(updates.at(-1), 'Clean replacement 🎯')
  })
  await test('EOF without DONE clears partial reply and fails', async () => {
    let visible = ''
    await assert.rejects(readChatReply(response(content('Incomplete plan')), text => { visible = text }), /interrupted/)
    assert.equal(visible, '')
  })
  await test('error after reset never becomes a saved reply', async () => {
    let visible = ''
    await assert.rejects(readChatReply(response(content('Partial') + frame({ reset: true }) + frame({ error: 'temporarily busy' })), text => { visible = text }), /temporarily busy/)
    assert.equal(visible, '')
  })
  await test('DONE without trailing newline is accepted', async () => {
    assert.equal((await readChatReply(response(content('Done') + 'data: [DONE]'), () => {})).text, 'Done')
  })
  await test('superseded requests abort without replacing the new chat', async () => {
    let updates = 0
    await assert.rejects(readChatReply(response(content('Old reply')), () => { updates++ }, () => false), { name: 'AbortError' })
    assert.equal(updates, 0)
  })
  console.log(`\n${passed} passed, 0 failed`)
}
main().catch(error => { console.error(error); process.exitCode = 1 })
