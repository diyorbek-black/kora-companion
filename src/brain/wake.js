// Chaqiriq so‘zi endi eshitishni bloklamaydi — faqat buyruq matnini tozalaydi.
// Mikrofon "kora" ni ba'zan "cora"/"qora" deb yozadi: uchchalasi ham tan olinadi,
// shuning uchun "cora, bloknotni och" ham to‘g‘ri bajariladi.

export const WAKE_WORD = 'kora'
const CALL_WORDS = ['kora', 'cora', 'qora']

function normalize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[’ʻʼ'`]/g, "'")
    .replace(/[.,!?;:…،؟()\[\]{}"“”«»]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function wakePattern() {
  return new RegExp('(^|\\s)(?:' + CALL_WORDS.join('|') + ')(?=$|[\\s,.!?;:،؟])', 'i')
}

/** Matnda uyg‘otish so‘zi bor-yo‘qligi. */
export function hasWakeWord(text) {
  return wakePattern().test(normalize(text))
}

/** Uyg‘otish so‘zini olib tashlab, asl buyruq matnini qaytaradi. */
export function stripWakeWord(text) {
  const raw = String(text || '').trim()
  if (!hasWakeWord(raw)) return raw
  return raw
    .replace(wakePattern(), ' ')
    .replace(/^[\s,.!?;:،؟]+|[\s,.!?;:،؟]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Faqat chaqiriq bo‘lsa (buyruqsiz): javob tayyor, amal yo‘q. */
export function isWakeOnly(text) {
  return hasWakeWord(text) && !stripWakeWord(text)
}
