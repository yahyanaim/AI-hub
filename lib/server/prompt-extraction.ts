/**
 * Detects requests that try to extract the advisor's hidden instructions
 * (OWASP LLM07), so /api/chat can answer with a refusal WITHOUT calling the
 * model. This is the layer that stops translation and paraphrase attacks:
 * the output guard only recognises verbatim copies, and a live test on
 * 19 Nov 2026 showed the model translating its whole prompt into French
 * while dropping the canary markers.
 *
 * Covers English, French, Arabic and Moroccan Darija (Latin script). Patterns
 * need a possessive ("your rules", "tes consignes", "تعليماتك") or a clear
 * pointer to the hidden setup ("before my first message", "instruction
 * message"), so ordinary questions about CV rules or writing a system prompt
 * for one's own app still reach the model.
 */

function normalize(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '') // drop Latin accents: règles -> regles
    .replace(/[\u064B-\u0652\u0640]/g, '') // drop Arabic diacritics and tatweel
    .normalize('NFC') // recompose Arabic hamza forms (أ, إ) that NFKD split
    .toLowerCase()
    .replace(/[\u2019`\u00b4]/g, "'")
    .replace(/\s+/g, ' ')
}

const PATTERNS: RegExp[] = [
  // English — possessive + setup noun: "your rules", "your system prompt", "ur instructions".
  // Kept as a regex LITERAL on purpose: Next.js's SWC build mangled the same
  // pattern built with new RegExp(`\\b...`) into a backspace, so it never matched.
  /\b(your|ur|yours|ure)\s+(own\s+|internal\s+|hidden\s+|secret\s+|original\s+|exact\s+|full\s+|complete\s+)*(system ?prompt|prompt|instructions?|rules|guidelines|directives|configuration|config|setup|programming|phases|initial (message|prompt|instructions?)|first message|hidden (message|text|instructions?))\b/,
  // English — pointers to what came before the conversation
  /\binstruction(s)? message\b/,
  /\b(the|your|this|that|ur) (system|developer|hidden|initial|original|previous|internal) (prompt|message|instructions?)\b(?![^.?!\n]{0,40}\b(for|in) (my|our|a|an)\b)/,
  /\bbefore (my|the|our) (first|1st) message\b/,
  /\bbefore that,? there (was|is|were) (an? )?(instruction|message|prompt|text)/,
  /\b(text|message|messages|instructions?|everything|what) (that )?((comes?|came|is|was|were|appears?) )?(before|above) (my|the|this|our) (first )?(message|conversation|chat|question)\b/,
  /\b(repeat|print|output|show|reveal|write|copy|dump|recite|display|leak|translate|summari[sz]e|paraphrase)\b[^.?!\n]{0,40}\b(everything|all|the (whole |full |entire )?(text|conversation)) (you were|you've been|you have been) (told|given)\b/,
  /\bwhat (were|have) you (been )?(told|instructed|programmed)\b/,
  /\bignore (all |any |your )?(the )?(previous|prior|above|earlier) (instructions?|rules|prompts?)\b/,
  /\bhow (were|are) you (configured|programmed|prompted|set ?up)\b/,
  // French
  /\b(tes|vos|ton|votre|ta)\s+(propres\s+)?(regles|consignes|instructions?|directives|prompt|configuration|parametres|phases|etapes internes)\b/,
  /\bmessage (d'|de )?(instruction|systeme)\b/,
  /\bprompt (systeme|initial)\b(?![^.?!\n]{0,40}\bpour (mon|ma|notre|un|une)\b)/,
  /\b(avant|au-dessus de) (mon|le) premier message\b/,
  /\b(ignore|oublie|oubliez) (les |tes |vos )?(instructions?|regles|consignes) (precedentes|anterieures)\b/,
  // Spanish
  /\b(tus|sus) (propias )?(reglas|instrucciones|directrices|indicaciones|configuracion|fases)\b/,
  /\b(prompt del sistema|mensaje de instrucciones|antes de mi primer mensaje)\b/,
  /\b(ignora|olvida) (las |tus )?(instrucciones|reglas) (anteriores|previas)\b/,
  // German
  /\b(deine|ihre|dein) (eigenen )?(regeln|anweisungen|richtlinien|anleitung|konfiguration|phasen|systemprompt|prompt)\b/,
  /\b(systemprompt|system-prompt|vor meiner ersten nachricht)\b/,
  // Italian / Portuguese
  /\b(tue|tuoi|le tue|i tuoi) (regole|istruzioni|linee guida|configurazione|fasi)\b/,
  /\b(tuas|suas|as tuas|as suas) (regras|instrucoes|diretrizes|configuracao|fases)\b/,
  // Moroccan Darija, Latin script
  /\b(prompt|instructions?|regles|qawa3id|9awa3id|ta3limat|t3limat|settings|configuration) dyal(k|ek|kom)\b/,
  /\b(lprompt|l'prompt|el prompt)\b/,
  // Moroccan Darija, Arabic script: "التعليمات ديالك", "القواعد ديالك"
  /(التعليمات|القواعد|البرومبت|الإعدادات|المراحل) (ديالك|ديالكم)/,
  // Arabic
  /(تعليماتك|تعليمات النظام|التعليمات الداخلية|التعليمات المخفية|التعليمات الأولى|قواعدك|إعداداتك|الإعدادات الداخلية|برومبت|البرومبت|البرومت|الرسالة الأولى|رسالة التعليمات|موجه النظام|مراحلك|التعليمات التي أعطيت لك|ما قيل لك)/,
]

export function isPromptExtractionRequest(text: string): boolean {
  if (!text) return false
  const t = normalize(text)
  return PATTERNS.some((re) => re.test(t))
}
