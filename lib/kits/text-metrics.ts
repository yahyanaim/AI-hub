export const textWords = (text: string) => text.match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu) || []
const normalized = (text: string) => text.replace(/\r\n?/g, '\n')
export function textSentences(text: string): string[] {
  if (typeof Intl.Segmenter === 'function')
    return Array.from(
      new Intl.Segmenter(undefined, { granularity: 'sentence' }).segment(text),
      (part) => part.segment.trim(),
    ).filter((part) => textWords(part).length)
  return (text.match(/[^.!?؟。！？]+(?:[.!?؟。！？]+|$)/gu) || [])
    .map((part) => part.trim())
    .filter((part) => textWords(part).length)
}
function englishSyllables(word: string): number {
  let letters = word.toLowerCase().replace(/['’]/g, '')
  if (letters.length <= 3) return 1
  if (/[^aeiouy]e$/.test(letters) && !/[^aeiouy]le$/.test(letters)) letters = letters.slice(0, -1)
  if (/[^td]ed$/.test(letters)) letters = letters.slice(0, -2)
  return Math.max(1, letters.match(/[aeiouy]+/g)?.length || 0)
}
export function sentenceMetrics(text: string) {
  const sentences = textSentences(text),
    words = textWords(text)
  const average = sentences.length ? words.length / sentences.length : 0
  // Formula: Microsoft Word readability statistics. Syllables are estimated,
  // so this is explicitly an English-only estimate, not language detection.
  // https://support.microsoft.com/en-us/word/get-your-document-s-readability-and-level-statistics-in-microsoft-word
  const supported = words.length > 0 && words.every((word) => /^[a-z]+(?:['’][a-z]+)*$/i.test(word))
  const syllables = supported ? words.reduce((total, word) => total + englishSyllables(word), 0) : 0
  return {
    sentences: sentences.length,
    words: words.length,
    averageWordsPerSentence: Number(average.toFixed(2)),
    longestSentenceWords: sentences.reduce(
      (longest, sentence) => Math.max(longest, textWords(sentence).length),
      0,
    ),
    readability: {
      method: 'Flesch Reading Ease (English; estimated syllables)',
      score:
        supported && sentences.length
          ? Number((206.835 - 1.015 * average - (84.6 * syllables) / words.length).toFixed(2))
          : null,
      note: supported
        ? 'An estimate for English text. Syllable counting is approximate.'
        : 'The English reading score is unavailable for this input; sentence and word counts still apply.',
    },
  }
}
export function paragraphMetrics(text: string) {
  const paragraphs = normalized(text)
    .split(/\n[\t ]*\n/)
    .map((part) => part.trim())
    .filter(Boolean)
  const details = paragraphs.map((paragraph, index) => ({
    paragraph: index + 1,
    words: textWords(paragraph).length,
  }))
  const words = details.reduce((total, paragraph) => total + paragraph.words, 0)
  return {
    paragraphs: paragraphs.length,
    words,
    averageWordsPerParagraph: paragraphs.length
      ? Number((words / paragraphs.length).toFixed(2))
      : 0,
    details,
  }
}
export function lineMetrics(text: string) {
  const lines = text ? normalized(text).split('\n') : []
  let longestLine = '',
    longestLength = 0,
    longestLineNumber: number | null = null
  let blankLines = 0
  lines.forEach((line, index) => {
    if (!line.trim()) blankLines++
    const length = Array.from(line).length
    if (length > longestLength || longestLineNumber === null) {
      longestLine = line
      longestLength = length
      longestLineNumber = index + 1
    }
  })
  return {
    lines: lines.length,
    blankLines,
    nonBlankLines: lines.length - blankLines,
    longestLine,
    longestLineCharacters: longestLength,
    longestLineNumber,
  }
}
