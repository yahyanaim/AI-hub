const assert = require('node:assert/strict')
const React = require('react')
const { act, create } = require('react-test-renderer')
const { getKit } = require('../lib/kits/catalog.ts')
const { socialTools } = require('../lib/kits/social-media/catalog.ts')
const Workbench = require('../components/kits/social-media/SocialWorkbench.tsx').default
const Panel = require('../components/admin/MonidPanel.tsx').default
const calls = []
let copied = ''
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
    await act(async () => app.unmount())
  }
  await mount('tiktok-video-search')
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
  await act(async () => {
    app = create(React.createElement(Panel))
  })
  await click('Disable Monid')
  assert.ok(button('Release emergency stop'))
  assert.deepEqual(calls.slice(-2), ['/api/admin/monid', '/api/admin/monid'])
  await act(async () => app.unmount())
  console.log(
    'All 17 tools open without requests. Explicit submit, rendering, local sorting, filter, clipboard, pagination and admin switch passed.',
  )
}
main().catch((err) => {
  console.error(err)
  process.exitCode = 1
})
