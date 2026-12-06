// Real single-thread WebAssembly regression checks; all fixtures are generated in memory.
const assert = require('node:assert/strict'),
  fs = require('node:fs')
global.self = globalThis
global.location = { href: 'file:///fixture-worker.js' }
global.window = { location: { href: 'http://127.0.0.1:3015/kits' } }
const { runMedia, MEDIA_SLUGS } = require('../lib/kits/engines/media.ts')
const { KITS } = require('../lib/kits/catalog.ts')
const { workspaceFields } = require('../lib/kits/workspace-config.ts')
;(async () => {
  try {
    const create = require('@ffmpeg/core')
    const core = await create({
      wasmBinary: fs.readFileSync(
        require('node:path').join(
          require('node:path').dirname(require.resolve('@ffmpeg/core')),
          'ffmpeg-core.wasm',
        ),
      ),
    })
    core.exec(
      '-y',
      '-f',
      'lavfi',
      '-i',
      'color=c=orange:s=160x120:d=1',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=440:duration=1',
      '-shortest',
      '-c:v',
      'libx264',
      '-c:a',
      'aac',
      '-pix_fmt',
      'yuv420p',
      'fixture.mp4',
    )
    const video = core.FS.readFile('fixture.mp4').slice()
    core.reset()
    core.exec('-i', 'fixture.mp4', '-t', '1', 'fixture.gif')
    const gif = core.FS.readFile('fixture.gif').slice()
    core.reset()
    const png = fs.readFileSync('public/logos/grok.png')
    const generated = await runMedia('tone-generator', {
      text: '',
      secondary: '',
      options: { duration: '1', frequency: '440' },
      files: [],
    })
    const wav = await generated.files[0].blob.arrayBuffer()
    const factory = async () => ({
      on: (type, fn) => {
        if (type === 'log') core.setLogger(fn)
        else if (type === 'progress') core.setProgress(fn)
      },
      load: async () => true,
      terminate: () => {
        core.reset()
      },
      writeFile: async (name, data) => {
        core.FS.writeFile(name, data)
      },
      readFile: async (name, encoding) => {
        const data = core.FS.readFile(name)
        return encoding === 'utf8' ? new TextDecoder().decode(data) : data.slice()
      },
      exec: async (args, timeout) => {
        core.setTimeout(timeout || 180000)
        const exit = core.exec(...args)
        core.reset()
        return exit
      },
      listDir: async (path) =>
        core.FS.readdir(path).map((name) => ({
          name,
          isDir: core.FS.isDir(core.FS.stat(path + '/' + name).mode),
        })),
    })
    let checks = 0
    for (const slug of MEDIA_SLUGS.filter((s) => s !== 'audio-spectrogram')) {
      const kit = KITS.find((k) => k.slug === slug),
        options = {
          ...Object.fromEntries(workspaceFields(kit).map((f) => [f.key, f.value])),
          duration: '0.5',
          width: '96',
          height: '64',
          frames: '2',
          frequency: '440',
          endFrequency: '10',
          speed: '1.5',
        }
      let files =
        slug.startsWith('audio-') ||
        ['reverse-audio', 'normalize-audio', 'remove-silence', 'stereo-to-mono'].includes(slug)
          ? [new File([wav], 'tone.wav', { type: 'audio/wav' })]
          : [new File([video], 'clip.mp4', { type: 'video/mp4' })]
      if (slug === 'gif-frames') files = [new File([gif], 'clip.gif', { type: 'image/gif' })]
      if (slug === 'gif-maker-media')
        files = [new File([png], 'one.png'), new File([png], 'two.png')]
      if (slug === 'audio-joiner') files = [...files, ...files]
      if (process.env.KITS_TEST_VERBOSE) console.log('Checking', slug)
      try {
        const result = await runMedia(
          slug,
          { text: '1234', secondary: '', options, files },
          {},
          factory,
        )
        assert.ok(result.text || result.files?.length)
        if (result.files) assert.ok(result.files.every((f) => f.blob.size > 44))
        if (slug === 'audio-inspector') assert.equal(JSON.parse(result.text).streams.length, 1)
        if (slug === 'video-inspector') assert.equal(JSON.parse(result.text).streams.length, 2)
        checks++
      } catch (e) {
        throw new Error(slug + ': ' + e.message)
      }
    }
    console.log('Media WASM:', checks, 'operations passed using real audio/video fixtures.')
  } catch (e) {
    console.error(e.message)
    process.exitCode = 1
  }
})()
