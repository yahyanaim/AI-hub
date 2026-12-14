global.self = globalThis
const assert = require('node:assert/strict')
const React = require('react')
const { act, create } = require('react-test-renderer')
const { getKit } = require('../lib/kits/catalog.ts')
const { socialTools } = require('../lib/kits/social-media/catalog.ts')
require.extensions['.css'] = (module) => {
  module.exports = { __esModule: true, default: new Proxy({}, { get: (_, key) => String(key) }) }
}
const Workbench = require('../components/kits/social-media/SocialWorkbench.tsx').default
const Panel = require('../components/admin/MonidPanel.tsx').default
const calls = []
const requests = []
let copied = ''
let fixture
Object.defineProperty(global, 'navigator', {
  configurable: true,
  value: {
    onLine: true,
    clipboard: {
      writeText: async (text) => {
        copied = text
      },
    },
  },
})
global.fetch = async (url, init) => {
  calls.push(url)
  if (url === '/api/admin/monid') {
    const disabled = init.method === 'POST' && JSON.parse(init.body).disabled
    return Response.json({
      hour: 1,
      day: 1,
      all: 1,
      limits: { hour: 45, day: 180, all: 300 },
      enabled: true,
      disabled,
      platforms: { YouTube: 1 },
      tools: { 'youtube-video-search': 1 },
      breaker: 0,
      average: null,
      ratio: null,
    })
  }
  assert.equal(url, '/api/kits/social-media')
  assert.deepEqual(Object.keys(JSON.parse(init.body)).sort(), ['slug', 'value'])
  requests.push(JSON.parse(init.body))
  if (fixture) return fixture
  return Response.json({
    result: {
      rows: [
        { title: 'First', metrics: { Views: 1 } },
        { title: 'Second', metrics: { Views: 8 } },
        ...Array.from({ length: 8 }, (_, i) => ({ title: 'Row ' + i, metrics: {} })),
        { title: 'Last', metrics: {} },
      ],
      fetchedAt: '2026-01-01T00:00:00Z',
    },
    cached: false,
  })
}
async function main() {
  let app
  const mount = async (slug) =>
    act(async () => {
      app = create(React.createElement(Workbench, { kit: getKit(slug), onStatus: () => {} }))
    })
  const all = (type) => app.root.findAllByType(type)
  const button = (text) => all('button').find((b) => b.children.includes(text))
  const click = async (text) =>
    act(async () => {
      await button(text).props.onClick()
    })
  const change = async (node, value) =>
    act(async () => {
      node.props.onChange({ target: { value } })
    })
  for (const slug of Object.keys(socialTools)) {
    await mount(slug)
    assert.equal(all('form').length, 1)
    assert.ok(all('input')[0].props.required)
    assert.ok(all('input')[0].props.placeholder)
    const samePlatform = Object.keys(socialTools).filter(
      (id) => id !== slug && socialTools[id].platform === socialTools[slug].platform,
    )
    assert.deepEqual(
      all('a')
        .slice(1)
        .map((link) => link.props.href),
      samePlatform.map((id) => '/kits/social-media/' + id),
    )
    assert.equal(all('button').find((b) => b.props.type === 'submit').props.disabled, true)
    await act(async () => app.unmount())
  }
  await mount('tiktok-video-search')
  await click('Home studio')
  assert.equal(all('input')[0].props.value, 'Home studio')
  await change(all('input')[0], 'testing')
  assert.equal(calls.length, 0)
  await act(async () => all('form')[0].props.onSubmit({ preventDefault() {} }))
  assert.equal(calls.length, 1)
  assert.equal(all('article').length, 10)
  await change(all('select')[0], 'Views')
  assert.equal(all('h3')[0].children[0], 'Second')
  await change(all('input')[1], 'First')
  assert.equal(all('article').length, 1)
  await click('Copy')
  assert.match(copied, /First/)
  assert.doesNotMatch(copied, /Second/)
  assert.equal(calls.length, 1)
  await change(all('input')[1], '')
  await click('Next')
  assert.equal(all('h3')[0].children[0], 'Last')
  await click('Previous')
  assert.equal(all('article').length, 10)
  assert.equal(calls.length, 1)
  await act(async () => app.unmount())
  const submit = async () => act(async () => all('form')[0].props.onSubmit({ preventDefault() {} }))
  const success = (rows) =>
    Response.json({ result: { rows, fetchedAt: '2026-01-01T00:00:00Z' }, cached: true })
  await mount('reddit-search')
  await click('AI tools')
  fixture = Response.json({ error: 'timeout' }, { status: 504 })
  await submit()
  assert.match(app.root.findByProps({ role: 'alert' }).findByType('p').children[0], /too long/)
  assert.equal(all('input')[0].props.value, 'AI tools')
  fixture = success([
    { title: 'Public post', text: 'long text '.repeat(100), metrics: { Score: 0 } },
  ])
  await submit()
  assert.equal(all('dd')[0].children[0], '0')
  await click('Read more')
  assert.equal(button('Show less').props['aria-expanded'], true)
  await change(all('input')[1], 'missing')
  assert.ok(button('Copy').props.disabled)
  await click('Clear filter')
  assert.equal(all('article').length, 1)
  await submit()
  assert.equal(calls.length, 3)
  await act(async () => app.root.findByProps({ 'aria-label': 'Clear input' }).props.onClick())
  assert.equal(all('article').length, 0)
  assert.ok(button('AI tools'))
  await change(all('input')[0], 'no matches')
  fixture = success([])
  await submit()
  await click('New lookup')
  assert.equal(all('input')[0].props.value, '')
  await act(async () => app.unmount())
  await mount('youtube-transcript-extractor')
  await change(all('input')[0], 'sample12345')
  fixture = success([{ timestamp: '01:23', text: 'Spoken words', metrics: {} }])
  await submit()
  assert.ok(button('TXT') && button('PDF'))
  await click('Copy')
  assert.equal(copied, '01:23 Spoken words')
  assert.equal(calls.length, 5)
  await act(async () => app.unmount())
  await mount('reddit-search')
  await click('AI tools')
  const partial = {
    title: 'Post A',
    community: 'design',
    url: 'https://www.reddit.com/r/design/comments/abcd123/item/',
    metrics: {},
  }
  const second = {
    title: 'Post B',
    url: 'https://www.reddit.com/comments/newpost/',
    metrics: { Score: 8 },
  }
  fixture = success([partial, second])
  await submit()
  assert.equal(calls.length, 6)
  assert.equal(all('select').length, 1)
  assert.equal(all('dd').length, 1)
  fixture = Response.json({ error: 'rate' }, { status: 429 })
  await click('Load post details')
  assert.equal(all('article').length, 2)
  assert.match(app.root.findByProps({ role: 'alert' }).children[0], /limit/)
  const details = {
    url: 'https://www.reddit.com/comments/abcd123/',
    title: 'Detail',
    creator: 'designer',
    published: '2026-12-01T10:03:00Z',
    text: 'A new description',
    metrics: { Score: 0, Comments: 7 },
  }
  fixture = success([details])
  await click('Load post details')
  assert.deepEqual(requests.at(-1), { slug: 'reddit-post-analyzer', value: 'abcd123' })
  assert.equal(all('button').filter((b) => b.children.includes('Load post details')).length, 1)
  assert.ok(all('span').some((s) => s.children[0] === 'u/designer'))
  assert.ok(all('span').some((s) => s.children[0] === '2026-12-01'))
  await change(all('select')[0], 'Score')
  assert.equal(all('h3')[0].children[0], 'Post B')
  await change(all('input')[1], 'new description')
  await click('Copy')
  assert.match(copied, /Post A/)
  assert.match(copied, /A new description/)
  assert.match(copied, /Score 0/)
  assert.match(copied, /Comments 7/)
  assert.doesNotMatch(copied, /Post B/)
  assert.equal(calls.length, 8)
  await act(async () => app.root.findByProps({ 'aria-label': 'Clear input' }).props.onClick())
  await click('AI tools')
  fixture = success([partial])
  await submit()
  let resolveDetail
  fixture = new Promise((resolve) => {
    resolveDetail = resolve
  })
  let pending
  await act(async () => {
    pending = button('Load post details').props.onClick()
  })
  await act(async () => app.root.findByProps({ 'aria-label': 'Clear input' }).props.onClick())
  await act(async () => {
    resolveDetail(success([details]))
    await pending
  })
  assert.ok(button('AI tools'))
  assert.equal(all('article').length, 0)
  await click('AI tools')
  fixture = success([partial])
  await submit()
  fixture = success([partial])
  await click('Load post details')
  assert.equal(button('Load post details'), undefined)
  assert.ok(
    all('p').some((p) => p.children.includes('No further details are available for this post.')),
  )
  await act(async () => app.unmount())
  await act(async () => {
    app = create(React.createElement(Panel))
  })
  await click('Disable Monid')
  assert.ok(button('Release emergency stop'))
  assert.deepEqual(calls.slice(-2), ['/api/admin/monid', '/api/admin/monid'])
  await act(async () => app.unmount())
  console.log(
    'All 17 tools open without requests. Platform links, suggestions, submit, timeout recovery, transcript, sorting, filter, clipboard, pagination and admin switch passed.',
  )
}
main().catch((err) => {
  console.error(err)
  process.exitCode = 1
})
