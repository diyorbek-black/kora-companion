// Xavfsiz boshqaruv rejimi: default o'chiq, har amal oldidan tasdiq.
// Qila oladi: ilova ochish, matn yozish, tugma bosish.
// TAQIQLANGAN: terminal/shell, fayl o'chirish, tarmoq, to'lov.

export const TERMINAL_BLOCKLIST = [
  'cmd',
  'cmd.exe',
  'powershell',
  'powershell.exe',
  'pwsh',
  'pwsh.exe',
  'wt',
  'wt.exe',
  'windowsterminal',
  'windows terminal',
  'terminal',
  'bash',
  'bash.exe',
  'wsl',
  'wsl.exe',
  'ubuntu',
  'ubuntu.exe',
  'debian',
  'debian.exe',
  'kali',
  'kali.exe',
  'mintty',
  'mintty.exe',
  'conhost',
  'conhost.exe',
  'git-bash',
  'git bash',
  'msys2',
  'cygwin',
  'command prompt',
  'komanda qatori',
  'командная строка',
  'терминал',
]

function norm(text) {
  // Faqat bezakli apostrof va iqtiboslar o'chiriladi. Oddiy apostrof saqlanadi: "o'chir" va "ochir" farqli buyruqlar.
  return String(text || '')
    .toLowerCase()
    .replace(/[\u2018\u2019\u02BB\u02BC`'"\u201C\u201D\u00AB\u00BB]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

const TERMINAL_SET = new Set(TERMINAL_BLOCKLIST.map(norm))

const OPEN_WORDS = [
  'ochib ber',
  'ishga tushirib ber',
  'ishga tushir',
  'och',
  'open',
  'start',
  'run',
  'launch',
  'запусти',
  'открой',
  'yoq',
]

const STOP_WORDS = new Set([
  'ilovani',
  'dasturni',
  'app',
  'application',
  'programmani',
  'приложение',
  'программу',
  'please',
  'iltimos',
  'menga',
  'mana',
  'bu',
])

// Ovoz bilan "word" deyilganda Windows "winword.exe" ni tushunadi.
export const APP_ALIASES = {
  word: 'winword',
  'word ni': 'winword',
  excel: 'excel',
  'excel ni': 'excel',
  powerpoint: 'powerpnt',
  ppt: 'powerpnt',
  outlook: 'outlook',
  chrome: 'chrome',
  'google chrome': 'chrome',
  edge: 'msedge',
  'microsoft edge': 'msedge',
  firefox: 'firefox',
  vscode: 'code',
  'visual studio code': 'code',
  code: 'code',
  notepad: 'notepad',
  bloknot: 'notepad',
  calc: 'calc',
  kalkulyator: 'calc',
  calculator: 'calc',
  paint: 'mspaint',
  wordpad: 'write',
  explorer: 'explorer',
  'fayl menejeri': 'explorer',
  teams: 'teams',
  telegram: 'telegram',
  whatsapp: 'whatsapp',
  spotify: 'spotify',
  vlc: 'vlc',
}

export function resolveAlias(target) {
  const key = norm(target)
  return APP_ALIASES[key] || key
}

export function isTerminalTarget(name) {
  const n = norm(name)
  if (!n) return false
  if (TERMINAL_SET.has(n)) return true
  // "cmd /c ...", "powershell -command ..." kabi ko'rinishlarni ham bloklaymiz.
  const first = n.split(/[\s\\/]+/).filter(Boolean)[0] || ''
  if (TERMINAL_SET.has(first)) return true
  // Yo'l berilgan bo'lsa fayl nomini tekshiramiz.
  const base = n.replace(/\\/g, '/').split('/').pop() || ''
  if (TERMINAL_SET.has(base)) return true
  return false
}

export function hasUnsafeChars(name) {
  // Buyruq birlashtirish/injection belgilarini rad etamiz.
  return /[&|;><^%`\n\r]/.test(String(name || ''))
}

export function extractOpenTarget(text) {
  const raw = String(text || '').replace(/\s+/g, ' ').trim()
  const t = norm(raw)
  if (!t) return null

  let usedWord = null
  for (const w of OPEN_WORDS) {
    const wn = norm(w)
    if (
      t === wn ||
      t.startsWith(wn + ' ') ||
      t.endsWith(' ' + wn) ||
      t.includes(' ' + wn + ' ')
    ) {
      usedWord = wn
      break
    }
  }
  if (!usedWord) return null

  // "bloknotni och" / "open notepad" / "och bloknot" holatlarini ajratamiz.
  let target = raw
  const lower = raw.toLowerCase()
  const idx = lower.indexOf(usedWord)
  if (idx >= 0) {
    const before = raw.slice(0, idx).trim()
    const after = raw.slice(idx + usedWord.length).trim()
    target = before || after
  }
  target = target
    .replace(/[?!.?,،:]+$/g, '')
    .replace(/^(iltimos|please|mana|menga)\s+/i, '')
    .trim()

  const rawWords = target.split(' ').map((w) => w.trim()).filter(Boolean)
  const words = rawWords.filter((w) => !STOP_WORDS.has(norm(w)))
  if (!words.length) return null
  // oxirgi "ni" qo'shimchasini yumshatamiz (bloknotni -> bloknot)
  const last = words[words.length - 1]
  const lastNorm = norm(last)
  if (lastNorm.endsWith('ni') && lastNorm.length > 3) {
    words[words.length - 1] = last.slice(0, -2)
  }
  const cleaned = words.join(' ').trim()
  if (!cleaned || cleaned.length < 2) return null
  return { target: cleaned.toLowerCase(), raw }
}

export function validateOpenTarget(target) {
  const t = String(target || '').trim()
  if (!t) return { ok: false, reason: 'Ilova nomi topilmadi.' }
  if (t.length > 120) return { ok: false, reason: 'Ilova nomi juda uzun.' }
  if (hasUnsafeChars(t)) return { ok: false, reason: "Xavfsiz bo'lmagan belgilar aniqlandi." }
  if (isTerminalTarget(t)) {
    return { ok: false, reason: 'Terminal ochish taqiqlangan (terminal faqat sizga ishonib topshirilgan).' }
  }
  return { ok: true, target: t }
}

// --- Matn yozish ----------------------------------------------------------

const DEFAULT_ABOUT_TEXT =
  "Men Kora - ekraningizda doim yoningizda turadigan, ovozli suhbatdosh hamrohingiz. " +
  "Kameradan kuzatib, kayfiyatingizga mos ifoda ko'rsataman va Ctrl+Space bosilganda kompyuterda amallarni bajaraman."

const TYPE_WORDS = ['deb yoz', 'yozib ber', 'yoz', 'write', 'type', 'kirgiz']

// "bloknotga salom", "notepad ichiga salom", "ichiga" kabi yo'naltiruvchi
// so'zlar yozilmasligi kerak. Faqat haqiqiy matn qoladi.
const TYPE_TARGET_WORDS =
  '(?:bloknot|notepad|word|excel|powerpoint|chrome|edge|firefox|vscode|code|paint|wordpad|telegram|whatsapp|outlook)'

function stripTypeFiller(text) {
  let c = String(text || '').trim()
  for (let i = 0; i < 3; i++) {
    const before = c
    c = c
      .replace(new RegExp('^' + TYPE_TARGET_WORDS + "(?:ga|ni|ning|dagi)?\\s+", 'i'), '')
      .replace(/^(?:ichiga|ichida|ichidagi|shu yerga|bu yerga|mana bunga)\s+/i, '')
      .replace(/^(?:ichiga|ichida)$/i, '')
      .trim()
    if (c === before) break
  }
  // faqat yo'naltiruvchi so'z qolgan bo'lsa (masalan "bloknotga") — matn yo'q.
  if (new RegExp('^' + TYPE_TARGET_WORDS + '(?:ga|ni|ning|dagi)?$', 'i').test(c)) return ''
  return c
}

export function extractTypeText(text) {
  const raw = String(text || '').replace(/\s+/g, ' ').trim()
  const t = norm(raw)
  if (!t) return null
  const wantsWrite = /(yoz|write|type|kirgiz)/.test(t)
  if (!wantsWrite) return null

  // "o'zing haqida yoz" / "kora haqida yozib ber" -> tayyor matn.
  if (/(o'?zing|o'?zingiz|kora|visi|hamroh)\s+haqida/.test(t)) {
    return { text: DEFAULT_ABOUT_TEXT, raw }
  }

  for (const word of TYPE_WORDS) {
    const idx = t.indexOf(norm(word))
    if (idx < 0) continue
    let content = raw.slice(idx + word.length).trim()
    // "yoz: matn" yoki "yoz matn" ko'rinishlari.
    content = content.replace(/^[:,\-–—\s]+/, '').trim()
    content = content.replace(/^(bu|shu|matn|tekst)\s+/i, '').trim()
    // "salom dunyo deb yoz" -> matn oldinda.
    if (!content) {
      content = raw.slice(0, idx).trim().replace(/^(iltimos|please)\s+/i, '').trim()
    }
    content = content.replace(/^(?:u\s+)?(deb|deb\s+yoz)\s*/i, '').trim()
    content = stripTypeFiller(content)
    content = content.replace(/^["'«»“”]+|["'«»“”]+$/g, '').trim()
    if (content.length >= 1) return { text: content, raw }
  }
  return null
}

export function validateTypeText(text) {
  const t = String(text || '')
  if (!t.trim()) return { ok: false, reason: 'Yozish uchun matn topilmadi.' }
  if (t.length > 2000) return { ok: false, reason: 'Matn juda uzun (2000 belgidan oshiq).' }
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(t)) {
    return { ok: false, reason: "Matnda boshqaruv belgilari bor." }
  }
  return { ok: true, text: t }
}

// --- Tugma bosish ---------------------------------------------------------

const KEY_MAP = {
  enter: 'Enter',
  'enter tugmasi': 'Enter',
  'ok': 'Enter',
  esc: 'Escape',
  escape: 'Escape',
  tab: 'Tab',
  space: 'Space',
  'bo\'shliq': 'Space',
  backspace: 'Backspace',
  delete: 'Delete',
  'o\'chirish': 'Delete',
  home: 'Home',
  end: 'End',
  'page up': 'PageUp',
  'page down': 'PageDown',
  'yuqori strelka': 'ArrowUp',
  'pastki strelka': 'ArrowDown',
  'chap strelka': 'ArrowLeft',
  'o\'ng strelka': 'ArrowRight',
  s: 'S',
  a: 'A',
  c: 'C',
  v: 'V',
  x: 'X',
  z: 'Z',
  p: 'P',
  n: 'N',
  w: 'W',
  q: 'Q',
  f: 'F',
  k: 'K',
  y: 'Y',
  b: 'B',
}

const MOD_MAP = {
  ctrl: 'Ctrl',
  control: 'Ctrl',
  shift: 'Shift',
  alt: 'Alt',
  win: 'Meta',
  windows: 'Meta',
}

export function extractKeyCommand(text) {
  const t = norm(text)
  if (!t) return null
  if (!/(bos|press|tugma|click)/.test(t)) return null
  if (/(och|open|start|run|launch)/.test(t)) return null

  const parts = t
    .replace(/(iltimos|please|mana|menga)\s+/g, '')
    .replace(/\s+(bos|bosing|press|tugmasi|tugmani|ni|tugma|click)\b.*$/g, '')
    .split(/\s+/)
    .filter(Boolean)

  const modifiers = []
  const remain = []
  for (const p of parts) {
    if (MOD_MAP[p]) {
      if (!modifiers.includes(MOD_MAP[p])) modifiers.push(MOD_MAP[p])
    } else {
      remain.push(p)
    }
  }
  const joined = remain.join(' ')
  const key = KEY_MAP[joined] || KEY_MAP[remain[0]] || null
  if (!key) return null
  // Bitta harf (V, S, A ...) faqat Ctrl/Alt/Win bilan birga tugma hisoblanadi.
  // Aks holda "v" kabi tasodifiy qoldiq matn tugma sifatida bosilib ketardi.
  const hasCommandMod = modifiers.some((m) => m === 'Ctrl' || m === 'Alt' || m === 'Meta')
  if (key.length === 1 && !hasCommandMod) return null
  return { key, modifiers, raw: text }
}

export function validateKeyCommand(cmd) {
  if (!cmd || !cmd.key) return { ok: false, reason: 'Tugma aniqlanmadi.' }
  return { ok: true }
}

// Bitta kirish nuqtasi: ovoz transkriptidan amal turini aniqlaydi.
export function parseControlCommand(text) {
  const open = extractOpenTarget(text)
  if (open && validateOpenTarget(open.target).ok) return { kind: 'open', ...open }
  const type = extractTypeText(text)
  if (type && validateTypeText(type.text).ok) return { kind: 'type', ...type }
  const key = extractKeyCommand(text)
  if (key && validateKeyCommand(key).ok) return { kind: 'key', ...key }
  return null
}

// Oldingi API bilan moslik (eski testlar uchun).
export const CONTROL_ACTIONS = [
  { id: 'open_notepad', label: 'Bloknotni ochish', exe: 'notepad.exe', args: [], phrases: ['bloknot', 'notepad'] },
  { id: 'open_calc', label: 'Kalkulyatorni ochish', exe: 'calc.exe', args: [], phrases: ['kalkulyator', 'calculator', 'calc'] },
  { id: 'open_paint', label: 'Paint ochish', exe: 'mspaint.exe', args: [], phrases: ['paint'] },
]
const ACTIONS_BY_ID = new Map(CONTROL_ACTIONS.map((a) => [a.id, a]))
export function getActionById(id) { return ACTIONS_BY_ID.get(typeof id === 'string' ? id : '') || null }
export function isAllowedAction(id) { return Boolean(getActionById(id)) }
export function matchControlCommand(text) {
  const t = norm(text)
  if (!t) return null
  const wantsOpen = OPEN_WORDS.some((w) => t.includes(norm(w)))
  if (!wantsOpen) return null
  let best = null
  for (const action of CONTROL_ACTIONS) {
    for (const phrase of action.phrases) {
      const p = norm(phrase)
      if (p && t.includes(p) && (!best || p.length > best.phrase.length)) best = { action, phrase: p }
    }
  }
  return best ? best.action : null
}
export function describeAction(action) { return action ? action.label : '' }