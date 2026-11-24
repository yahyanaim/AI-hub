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

// Questions about the underlying model or vendor ("what model are you", "who made
// you", "are you llama?"). Answered with a fixed identity line, no model call.
const IDENTITY_PATTERNS: RegExp[] = [
  /\b(what|which|wich|wat)\s+(ai\s+|llm\s+|language\s+)?(model|llm|ai|version)\s+(are|r|is)\s+(you|u|this)\b/,
  /\b(what|which|wich|wat)\s+(ai\s+)?(model|llm|engine|ai)\s+(do|does|did)\s+(you|u|this (chat|bot|app|site|tool|advisor))\s+(use|run|use to|run on)\b/,
  /\b(what|which|wich|wat)\s+(ai\s+)?(model|llm|engine|ai)\s+(powers|runs|is behind|are you based on|is this based on)\b/,
  /\b(what|who)\s+(powers|is behind|runs)\s+(you|u|this (chat|bot|advisor))\b/,
  /\b(your|ur|yr)\s+(underlying\s+|base\s+|ai\s+|language\s+)?(model|llm|model name|ai model|provider|vendor|creator|developer|maker)\b/,
  /\b(who|which company|what company)\s+(made|created|built|trained|developed|designed|owns|programmed|makes)\s+(you|u|this (chat|bot|advisor))\b/,
  /\b(are|r)\s+(you|u)\s+(an?\s+)?(gpt|chatgpt|openai|llama|meta|nemotron|nvidia|claude|anthropic|gemini|google|mistral|qwen|deepseek|minimax|kimi)\b/,
  /\b(are|r)\s+(you|u)\s+(made|built|powered|created|trained|developed|based on|running on)\b/,
  /\b(is it|is this|is that|you're|youre|ur|you are)\s+(an?\s+)?(nemotron|llama|chatgpt|gpt|claude|gemini|mistral|qwen|deepseek|minimax|kimi)\b/,
  // French
  /\b(quel|quelle)\s+(modele|llm|ia|version)\b.*\b(es[- ]tu|tu es|etes[- ]vous|utilises|utilisez|t'utilise|derriere)\b/,
  /\b(ton|votre)\s+(modele|llm|createur|fournisseur)\b/,
  /\bqui\s+(t'a|vous a)\s+(cree|developpe|entraine|fait|concu|programme)\b/,
  /\b(tu es|es[- ]tu|etes[- ]vous)\s+(chatgpt|gpt|llama|nemotron|claude|gemini|mistral|qwen|deepseek)\b/,
  // Spanish
  /\b(que|cual)\s+modelo\s+(eres|usas|es)\b/,
  /\bquien\s+te\s+(creo|hizo|desarrollo|entreno|programo)\b/,
  // Darija, Latin script
  /\b(chno|achno|ach|chnou|shno|ashno|chnu)\s+(huwa\s+|howa\s+|hwa\s+)?(l?model|l?modele|l?llm)\b/,
  /\b(l?model|l?modele)\s+dyal(k|ek|kom)\b/,
  /\b(chkoun|chkon|shkoun|achkoun|chkun)\s+(li\s+)?(sawbek|sawbk|sowbek|dark|darek|khl9ek|creak|crak|programmak|developak|dayrek)\b/,
  // Arabic / Darija, Arabic script
  /(أي|ما هو|ما|ماهو|شنو|اشنو|شنو هو|اش) (هو )?(النموذج|الموديل|نموذج)/,
  /(نموذجك|الموديل ديالك|النموذج ديالك|النموذج الخاص بك)/,
  /(من|شكون|مين) (اللي |الذي )?(صنعك|طورك|برمجك|صاوبك|داراك|دارك|أنشأك|انشأك|دربك|صممك)/,
  /(هل )?(انت|أنت|نتا|نتي) (شات ?جي ?بي ?تي|chatgpt|gpt|لاما|llama|نيموترون|nemotron|كلود|claude|جيميني|gemini)/,
]

export function isModelIdentityRequest(text: string): boolean {
  if (!text) return false
  const t = normalize(text)
  return IDENTITY_PATTERNS.some((re) => re.test(t))
}
