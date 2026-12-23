// Xavfsizlik qoidasi: oddiy amallar (ochish/yozish/bosish) tasdiqsiz,
// faqat fayl / papka / ilova o‘chirish oldidan tasdiq so‘raladi.
// Terminal, tizim papkalari va uy papkasi ildizi hech qachon o‘chirilmaydi.

// E'tibor: apostrof o'chirilmaydi — aks holda "o'chir" -> "ochir" bo'lib,
// ochish/o'chirish farqi yo'qoladi. Faqat bezakli apostroflar oddiyga almashtiriladi.
export function normalizeCommandText(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[‘’‚‛ʻʼ`´]/g, "'")
    .replace(/[“”"«»]/g, '')
    .replace(/[!?;:…،؟]+/g, ' ')
    .replace(/\s*,\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

const DELETE_RE = /(o'chir(?:ib|ish|moqchi|man)?|uchir(?:ib|ish|moqchi|man)?|delete|remove|uninstall|yo'q\s+qil)/i

const KIND_PATTERNS = [
  [/(fayl|file|hujjat|dokument|txt|pdf|docx|xlsx)/i, 'file'],
  [/(papka|folder|direktoriya|directory|katalog)/i, 'dir'],
  [/(ilova|dastur|programma|program|app|application)/i, 'app'],
]

const FILLER_RE = /^(bu|shu|u|the|this|that|menga|iltimos|please|aniq|endi)\s+/i

function trimTarget(raw) {
  let out = String(raw || '')
    .replace(/^[:\-–—\s]+/, '')
    .replace(/[?!,،:]+$/g, '')
    .trim()
  out = out.replace(FILLER_RE, '').trim()
  const words = out.split(/\s+/).filter(Boolean)
  if (!words.length) return ''
  const last = words[words.length - 1]
  const lowerLast = last.toLowerCase()
  if (last.length > 3 && lowerLast.endsWith('ni') && !lowerLast.endsWith("ni'")) {
    words[words.length - 1] = last.slice(0, -2)
  }
  return words.join(' ').replace(FILLER_RE, '').trim()
}

/**
 * Gapdan o‘chirish niyatini va nishonni ajratadi.
 * @returns {{kind:'file'|'dir'|'app', target:string, raw:string} | null}
 */
export function detectDeleteIntent(text) {
  const raw = String(text || '').replace(/\s+/g, ' ').trim()
  if (!raw) return null
  const t = normalizeCommandText(raw)
  const m = DELETE_RE.exec(t)
  if (!m) return null

  const before = t.slice(0, m.index)
  // "uninstall" Har doim ilova o'chirishni anglatadi.
  let kind = /uninstall/.test(m[0]) ? 'app' : 'file'
  for (const [pattern, candidate] of KIND_PATTERNS) {
    if (pattern.test(before) || pattern.test(t.slice(m.index + m[0].length))) {
      kind = candidate
      break
    }
  }

  // Iqtibos ichidagi aniq nom/yol eng ishonchli.
  const quoted = /["'«»]([^"'«»]{1,240})["'«»]/.exec(raw)
  let target = quoted ? quoted[1] : ''
  if (!target) {
    const after = t.slice(m.index + m[0].length)
    target = trimTarget(after) || trimTarget(before)
  }
  if (!target || target.length < 2) return null
  if (normalizeCommandText(target) === 'bu' || normalizeCommandText(target) === 'shu') return null
  return { kind, target, raw }
}

/** Tizim uchun xavfli yo‘llar — tasdiq bilan ham bloklanadi. */
export function isProtectedPath(target, homeDir) {
  const raw = String(target || '').trim()
  if (!raw) return true
  if (/^[a-z]:[\\/]?$/i.test(raw)) return true
  const t = raw.toLowerCase().replace(/[’ʻʼ`]/g, "'").replace(/\//g, '\\').replace(/\\+$/, '')
  const segments = t.split('\\').filter(Boolean)
  for (const s of ['windows', 'system32', 'program files', 'program files (x86)', 'programdata', '$recycle.bin', '.git']) {
    if (segments.includes(s)) return true
  }
  if (homeDir) {
    const home = String(homeDir).toLowerCase().replace(/\//g, '\\').replace(/\\+$/, '')
    if (home && (t === home || t === home + '\\')) return true
  }
  // Oddiy fayl/papka nomi yoki nisbiy yo'l himoyalangan hisoblanmaydi.
  // Faqat disk ildizi yoki yuqoridagi tizim papkalari bloklanadi.
  return false
}

/** O‘chirish amali oldidan renderer tomonidagi tekshiruv. */
export function validateDeleteTarget(cmd, homeDir) {
  if (!cmd || !cmd.target || !String(cmd.target).trim()) {
    return { ok: false, reason: "Nima o‘chirishni aniq ayting (masalan: 'test.txt ni o‘chir')." }
  }
  const target = String(cmd.target).trim()
  if (target.length > 240) return { ok: false, reason: 'Nishon nomi juda uzun.' }
  if (/[&|;><^%\n\r]/.test(target)) return { ok: false, reason: "Xavfsiz bo‘lmagan belgilar aniqlandi." }
  if (cmd.kind !== 'app' && isProtectedPath(target, homeDir)) {
    return { ok: false, reason: 'Bu yo‘l himoyalangan — o‘chirib bo‘lmaydi.' }
  }
  return { ok: true, target, kind: cmd.kind }
}

export const DELETE_LABEL = { file: 'faylni', dir: 'papkani', app: 'ilovani' }
