// Freefall buyruq grammatikasi endi shu yerda yashaydi: press / click X Y /
// type ... / open ... / done / delete / screen. Kora ularni o‘z transkriptidan
// ajratadi va bajaradi — alohida Freefall jarayoni kerak emas.

import {
  extractOpenTarget,
  validateOpenTarget,
  extractTypeText,
  validateTypeText,
  extractKeyCommand,
  validateKeyCommand,
} from '../control.js'
import { normalizeCommandText, detectDeleteIntent } from './safety.js'
import { stripWakeWord, isWakeOnly, hasWakeWord } from './wake.js'

const DONE_RE = /^(tayyor|bo'ldi|boldi|done|tugadi|yakunla|yetarli|tamom|endi\s+yetar)\b/i
const SCREEN_RE = /(ekranga?\s+(qara|qarang|ko'rsat|suratga ol)|ekranda\s+nima|ekran\s+surati|screen\s+(view|capture|shot)|ekranni\s+ko'rsat)/i

/** "click 400 300", "721 399 ni bos" kabi koordinatali bosish. */
export function extractClick(text) {
  const raw = String(text || '').replace(/\s+/g, ' ').trim()
  const t = normalizeCommandText(raw)
  let m = /\b(?:click|bos|bosing|tugmani|tugma)\s*[:(]?\s*(\d{1,5})\s*[ ,;x×]+(\d{1,5})\b/.exec(t)
  if (!m) {
    m = /\b(\d{1,5})\s*[ ,;x×]+(\d{1,5})\s+(?:ni\s+)?(?:bos|bosing|click)\b/.exec(t)
  }
  if (!m) return null
  const x = Number(m[1])
  const y = Number(m[2])
  if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x > 8000 || y > 8000) return null
  const button = /\b(o'ng|right)\b/.test(t) ? 'right' : 'left'
  return { kind: 'click', x, y, button, raw }
}

export function extractDone(text) {
  const cleaned = normalizeCommandText(stripWakeWord(text))
  if (!cleaned || !DONE_RE.test(cleaned)) return null
  return { kind: 'done', raw: text }
}

export function extractScreen(text) {
  const cleaned = normalizeCommandText(stripWakeWord(text))
  if (!SCREEN_RE.test(cleaned)) return null
  return { kind: 'screen', raw: text }
}

/**
 * Ovoz transkriptini bitta bajariladigan buyruqqa aylantiradi.
 * @returns {object|null}
 */
export function parseBrainCommand(text) {
  const raw = String(text || '').replace(/\s+/g, ' ').trim()
  if (!raw) return null
  // Ixtiyoriy chaqiriq so'zi (kora/cora/qora) olib tashlanadi — aks holda
  // "cora, bloknot" butun ilova nomi deb o'qilib qoladi.
  const cleaned = stripWakeWord(raw)
  const forControl = cleaned || raw

  const done = extractDone(raw)
  if (done) return done

  const del = detectDeleteIntent(cleaned)
  if (del) return { kind: 'delete', targetKind: del.kind, target: del.target, raw: del.raw }

  const click = extractClick(cleaned)
  if (click) return click

  const screen = extractScreen(cleaned)
  if (screen) return screen

  const open = extractOpenTarget(forControl)
  // "faylni o'chir" tarkibida "ochir" bor — ochish deb adashmaslik uchun
  // o'chirish niyati allaqachon yuqorida tekshirilgan.
  if (open && validateOpenTarget(open.target).ok) return { kind: 'open', ...open }

  const type = extractTypeText(forControl)
  if (type && validateTypeText(type.text).ok) return { kind: 'type', ...type }

  const key = extractKeyCommand(forControl)
  if (key && validateKeyCommand(key).ok) return { kind: 'key', ...key }

  return null
}

/** Qisqa xabar: nima qilishni aytdingiz (ekranda ko‘rsatish uchun). */
export function describeCommand(cmd) {
  if (!cmd) return ''
  switch (cmd.kind) {
    case 'open': return cmd.target + ' ni ochish'
    case 'type': return 'yozish: ' + cmd.text.slice(0, 40)
    case 'key': return [...(cmd.modifiers || []), cmd.key].join(' + ') + ' bosish'
    case 'click': return `${cmd.x},${cmd.y} ${cmd.button === 'right' ? 'o‘ng' : 'chap'} bosish`
    case 'delete': return cmd.target + ' ni o‘chirish'
    case 'screen': return 'ekranga qarash'
    case 'done': return 'tayyor'
    default: return cmd.kind
  }
}

export { stripWakeWord, isWakeOnly, hasWakeWord }
