const lower = 'abcdefghijklmnopqrstuvwxyz',
  upper = lower.toUpperCase()
function alphabet(
  text: string,
  lo: number,
  hi: number,
  digits?: number,
  exceptions: Record<string, string> = {},
) {
  return Array.from(
    text,
    (letter) =>
      exceptions[letter] ||
      (/[a-z]/.test(letter)
        ? String.fromCodePoint(lo + letter.charCodeAt(0) - 97)
        : /[A-Z]/.test(letter)
          ? String.fromCodePoint(hi + letter.charCodeAt(0) - 65)
          : digits !== undefined && /[0-9]/.test(letter)
            ? String.fromCodePoint(digits + Number(letter))
            : letter),
  ).join('')
}
function mapped(text: string, from: string, to: string) {
  const values = Array.from(to)
  return Array.from(text, (c) => {
    const at = from.indexOf(c)
    return at < 0 ? c : values[at] || c
  }).join('')
}
export function fancyVariants(text: string): Record<string, string> {
  const combine = (mark: string) => Array.from(text, (c) => (/\s/.test(c) ? c : c + mark)).join('')
  return {
    Bold: alphabet(text, 0x1d41a, 0x1d400, 0x1d7ce),
    Italic: alphabet(text, 0x1d44e, 0x1d434, undefined, { h: 'ℎ' }),
    'Bold italic': alphabet(text, 0x1d482, 0x1d468),
    'Sans serif': alphabet(text, 0x1d5ba, 0x1d5a0, 0x1d7e2),
    'Sans bold': alphabet(text, 0x1d5ee, 0x1d5d4, 0x1d7ec),
    'Sans italic': alphabet(text, 0x1d622, 0x1d608),
    'Sans bold italic': alphabet(text, 0x1d656, 0x1d63c),
    Monospace: alphabet(text, 0x1d68a, 0x1d670, 0x1d7f6),
    Script: alphabet(text, 0x1d4b6, 0x1d49c, undefined, {
      B: 'ℬ',
      E: 'ℰ',
      F: 'ℱ',
      H: 'ℋ',
      I: 'ℐ',
      L: 'ℒ',
      M: 'ℳ',
      R: 'ℛ',
      e: 'ℯ',
      g: 'ℊ',
      o: 'ℴ',
    }),
    'Bold script': alphabet(text, 0x1d4ea, 0x1d4d0),
    Fraktur: alphabet(text, 0x1d51e, 0x1d504, undefined, {
      C: 'ℭ',
      H: 'ℌ',
      I: 'ℑ',
      R: 'ℜ',
      Z: 'ℨ',
    }),
    'Bold Fraktur': alphabet(text, 0x1d586, 0x1d56c),
    'Double struck': alphabet(text, 0x1d552, 0x1d538, 0x1d7d8, {
      C: 'ℂ',
      H: 'ℍ',
      N: 'ℕ',
      P: 'ℙ',
      Q: 'ℚ',
      R: 'ℝ',
      Z: 'ℤ',
    }),
    Circled: alphabet(text, 0x24d0, 0x24b6),
    'Negative circled': mapped(
      text,
      lower + upper,
      Array.from({ length: 26 }, (_, i) => String.fromCodePoint(0x1f150 + i))
        .join('')
        .repeat(2),
    ),
    Fullwidth: Array.from(text, (c) => {
      const code = c.codePointAt(0)!
      return code >= 33 && code <= 126 ? String.fromCodePoint(code + 0xfee0) : c === ' ' ? '　' : c
    }).join(''),
    Squared: mapped(
      text,
      lower + upper,
      Array.from({ length: 26 }, (_, i) => String.fromCodePoint(0x1f130 + i))
        .join('')
        .repeat(2),
    ),
    'Negative squared': mapped(
      text,
      lower + upper,
      Array.from({ length: 26 }, (_, i) => String.fromCodePoint(0x1f170 + i))
        .join('')
        .repeat(2),
    ),
    'Small caps': mapped(text, lower + upper, 'ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘǫʀꜱᴛᴜᴠᴡxʏᴢ'.repeat(2)),
    Superscript: mapped(
      text.toLowerCase(),
      lower + '0123456789',
      'ᵃᵇᶜᵈᵉᶠᵍʰⁱʲᵏˡᵐⁿᵒᵖqʳˢᵗᵘᵛʷˣʸᶻ⁰¹²³⁴⁵⁶⁷⁸⁹',
    ),
    Subscript: mapped(
      text.toLowerCase(),
      'aehijklmnoprstuvx0123456789',
      'ₐₑₕᵢⱼₖₗₘₙₒₚᵣₛₜᵤᵥₓ₀₁₂₃₄₅₆₇₈₉',
    ),
    Strikethrough: combine('\u0336'),
    Underline: combine('\u0332'),
    'Double underline': combine('\u0333'),
    Overline: combine('\u0305'),
    Slash: combine('\u0338'),
    Dotted: combine('\u0307'),
    Spaced: Array.from(text).join(' '),
    'Upside down': Array.from(
      mapped(text.toLowerCase(), lower + '!?', 'ɐqɔpǝɟƃɥıɾʞlɯuodbɹsʇnʌʍxʎz¡¿'),
    )
      .reverse()
      .join(''),
    Alternating: Array.from(text, (c, i) => (i % 2 ? c.toUpperCase() : c.toLowerCase())).join(''),
  }
}
export function camelHashtags(text: string) {
  const phrases = text
    .trim()
    .split(/[\n,;]+|\s+(?=#)/)
    .flatMap((value) => (value.trim().startsWith('#') ? value.trim().split(/\s+/) : [value]))
  // Without phrase separators, each space-separated token is its own hashtag.
  const groups = /[,;\n]/.test(text) ? phrases : phrases.flatMap((value) => value.split(/\s+/))
  return [
    ...new Map(
      groups
        .map((group) => {
          const words =
            group
              .replace(/^#+/, '')
              .replace(/([a-z\d])([A-Z])/g, '$1 $2')
              .match(/[\p{L}\p{N}]+/gu) || []
          const value =
            '#' + words.map((word) => word[0]!.toUpperCase() + word.slice(1).toLowerCase()).join('')
          return [value.toLocaleLowerCase(), value] as const
        })
        .filter(([, value]) => value.length > 1),
    ).values(),
  ].join(' ')
}
const gsm = new Set(
    Array.from(
      '@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà',
    ),
  ),
  extensions = new Set(Array.from('\f^{}\\[~]|€'))
export function socialCounts(text: string) {
  const characters = Array.from(text).length,
    bytes = new TextEncoder().encode(text).length
  let gsmUnits = 0,
    isGsm = true
  for (const c of text) {
    if (gsm.has(c)) gsmUnits++
    else if (extensions.has(c)) gsmUnits += 2
    else isGsm = false
  }
  const units = isGsm ? gsmUnits : text.length,
    single = isGsm ? 160 : 70,
    multi = isGsm ? 153 : 67,
    segments = units === 0 ? 0 : units <= single ? 1 : Math.ceil(units / multi)
  const presets: Record<string, number> = {
    X: 280,
    InstagramCaption: 2200,
    LinkedInPost: 3000,
    TikTokCaption: 4000,
    YouTubeTitle: 100,
    YouTubeDescription: 5000,
    SEOTitle: 60,
    SEODescription: 160,
  }
  return {
    characters,
    utf16Units: text.length,
    utf8Bytes: bytes,
    limits: presets,
    remaining: Object.fromEntries(
      Object.entries(presets).map(([name, limit]) => [name, limit - characters]),
    ),
    platforms: Object.entries(presets).map(([name, limit]) => ({
      name,
      target: limit,
      used: characters,
      remaining: limit - characters,
      over: characters > limit,
      percent: Math.round((characters / limit) * 100),
    })),
    SMS: {
      encoding: isGsm ? 'GSM-7' : 'Unicode (UTF-16)',
      units,
      segments,
      unitsPerSegment: segments > 1 ? multi : single,
      remaining: segments ? segments * (segments > 1 ? multi : single) - units : single,
    },
    note: 'Platform values are preset character targets. SEO targets are guidance; URL weighting and account-specific platform limits can differ.',
  }
}
