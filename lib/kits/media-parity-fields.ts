import type { Kit, KitField } from './types'
import { field, number, select } from './catalog'
export function mediaParityFields(
  kit: Kit,
  options: Record<string, string>,
): KitField[] | undefined {
  if (kit.slug === 'tone-generator')
    return [
      select('waveform', 'Waveform', ['sine', 'square', 'sawtooth', 'triangle']),
      number('frequency', 'Frequency (Hz)', 440, 20, 20000),
      number('volume', 'Volume (%)', 30, 0, 100),
      number('duration', 'Duration (seconds)', 10, 0.1, 120, 0.1),
    ]
  if (kit.slug === 'metronome')
    return [
      number('bpm', 'Tempo (quarter notes per minute)', 120, 20, 400, 1),
      number('beatsPerBar', 'Beats per bar', 4, 1, 16, 1),
      select('beatUnit', 'Beat unit', ['4', '8', '2', '16']),
      field('accent', 'Accent the first beat', 'true', 'checkbox'),
      field('accentPattern', 'Custom beat levels (optional)', ''),
      number('duration', 'Duration (seconds)', 10, 0.1, 120, 0.1),
    ]
  if (kit.slug === 'normalize-audio')
    return [number('targetPeak', 'Peak target (dBFS)', -1, -60, 0, 0.1)]
  if (kit.slug === 'remove-silence')
    return [
      select('silenceMode', 'Remove silence', ['all-pauses', 'trim-ends']),
      number('threshold', 'Silence threshold (dB)', -45, -100, 0, 1),
      number('minSilence', 'Minimum pause (seconds)', 0.5, 0.01, 30, 0.05),
      number('keepSilence', 'Keep silence at cuts (seconds)', 0, 0, 5, 0.05),
    ]
  if (kit.slug === 'stereo-to-mono')
    return [
      select('channelMode', 'Channels', [
        'mix-to-mono',
        'duplicate-to-stereo',
        'swap-left-right',
        'extract-left',
        'extract-right',
      ]),
    ]
  if (kit.slug === 'audio-joiner')
    return [
      select('joinMode', 'Join mode', ['concatenate', 'gap', 'crossfade']),
      ...(options.joinMode === 'gap'
        ? [number('gap', 'Gap between files (seconds)', 1, 0, 60, 0.1)]
        : []),
      ...(options.joinMode === 'crossfade'
        ? [number('crossfade', 'Crossfade (seconds)', 1, 0.01, 30, 0.1)]
        : []),
    ]
  if (kit.slug === 'audio-volume')
    return [
      number('volume', 'Volume (%)', 100, 0, 1000, 1),
      field('trim', 'Trim a clip', 'false', 'checkbox'),
      ...(options.trim === 'true'
        ? [
            number('start', 'Start (seconds)', 0, 0, 86400, 0.1),
            number('duration', 'Duration (seconds)', 10, 0.01, 86400, 0.1),
          ]
        : []),
      number('fadeIn', 'Fade in (seconds)', 0, 0, 60, 0.1),
      number('fadeOut', 'Fade out (seconds)', 0, 0, 60, 0.1),
    ]
  return undefined
}
