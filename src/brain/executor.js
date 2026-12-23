// Kompyuter boshqaruvi: Freefallning "decide -> act -> verify" tuzilmasi
// Kora ichida. Hech qanday tashqi jarayon ishlamaydi.

import { parseBrainCommand, describeCommand } from './commands.js'
import { validateDeleteTarget, DELETE_LABEL } from './safety.js'

export function createBrainExecutor({ companion, onNote, onScreen, homeDir, debounceMs = 180 }) {
  let timer = null
  let pendingText = ''
  let busy = false
  let lastKey = ''
  let lastToolAt = 0
  let disposed = false

  const note = (message) => {
    try {
      if (onNote) onNote(message || '')
    } catch {
      // e'tiborsiz
    }
  }

  async function call(method, args, success) {
    const fn = companion && companion[method]
    if (typeof fn !== 'function') {
      const error = 'Bu amal hozircha mavjud emas'
      note(error)
      return { ok: false, error }
    }
    try {
      const res = await fn(...args)
      if (res && res.cancelled) {
        note('Bekor qilindi')
        return res
      }
      if (res && res.ok) {
        note(success)
        return res
      }
      const error = (res && res.error) || "noma'lum xato"
      note('Bajarilmadi: ' + error)
      return res || { ok: false, error }
    } catch (err) {
      const error = err && err.message ? err.message : String(err)
      note('Bajarilmadi: ' + error)
      return { ok: false, error }
    }
  }

  async function runNow(text) {
    // Ctrl+Space bosilganda tinglangan matn to'g'ridan-to'g'ri bajariladi.
    // "kora"/"cora" chaqirig'i ixtiyoriy — transkript xatosi amalni buzmaydi.
    const cmd = parseBrainCommand(text)
    if (!cmd) return null
    const key = describeCommand(cmd) + '|' + String(cmd.raw || '')
    if (key === lastKey) return { skipped: true, command: cmd }

    if (cmd.kind === 'done') {
      lastKey = key
      note('Tayyor')
      return { ok: true, command: cmd }
    }
    // Band bo'lsa buyruq "bajarilgan" deb belgilanmaydi: keyinroq qayta urinish mumkin.
    if (busy) {
      note('Oldingi amal tugayapti')
      return { skipped: true, command: cmd }
    }
    lastKey = key

    busy = true
    try {
      switch (cmd.kind) {
        case 'open':
          return await call('openApp', [cmd.target], 'Ochildi: ' + cmd.target)
        case 'type':
          return await call('typeText', [cmd.text], 'Yozildi: ' + cmd.text.slice(0, 40))
        case 'key': {
          const label = [...(cmd.modifiers || []), cmd.key].join(' + ')
          return await call('pressKey', [cmd.key, cmd.modifiers || []], 'Bosildi: ' + label)
        }
        case 'click':
          return await call('clickAt', [cmd.x, cmd.y, cmd.button], `Bosildi: ${cmd.x}, ${cmd.y}`)
        case 'delete': {
          const check = validateDeleteTarget(
            { kind: cmd.targetKind || 'file', target: cmd.target },
            homeDir,
          )
          if (!check.ok) {
            note(check.reason)
            return { ok: false, error: check.reason, command: cmd }
          }
          const payload = { target: check.target, kind: check.kind }
          return await call('deletePath', [payload], `${DELETE_LABEL[check.kind]} o‘chirildi: ${check.target}`)

        }
        case 'screen': {
          const frame = await companion.screenFrame()
          const b64 = frame && frame.ok ? frame.data : null
          if (!b64) return { ok: false, error: (frame && frame.error) || 'Ekran olinmadi' }
          if (b64) {
            try {
              if (onScreen) onScreen(b64)
            } catch {
              // e'tiborsiz
            }
          }
          note('Ekranga qaradim')
          return { ok: true, command: cmd }
        }
        default:
          return null
      }
    } finally {
      busy = false
    }
  }

  /** Gemini Live tool-call: model tanlagan amalni bajaradi va natijani qaytaradi. */
  async function runTool(name, args = {}) {
    if (disposed) return { ok: false, error: 'disposed' }
    const a = args && typeof args === 'object' ? args : {}
    if (busy) return { ok: false, error: 'Oldingi amal tugayapti' }
    busy = true
    try {
      lastToolAt = Date.now()
      switch (String(name || '')) {
        case 'open_app': {
          const target = String(a.target || '').trim()
          if (!target) return { ok: false, error: 'Ilova nomi yo‘q' }
          return await call('openApp', [target], 'Ochildi: ' + target)
        }
        case 'type_text': {
          const text = String(a.text || '')
          if (!text) return { ok: false, error: 'Matn yo‘q' }
          return await call('typeText', [text], 'Yozildi: ' + text.slice(0, 40))
        }
        case 'press_key': {
          const key = String(a.key || '').trim()
          const modifiers = Array.isArray(a.modifiers) ? a.modifiers.map(String) : []
          if (!key) return { ok: false, error: 'Tugma yo‘q' }
          const label = [...modifiers, key].join(' + ')
          return await call('pressKey', [key, modifiers], 'Bosildi: ' + label)
        }
        case 'list_elements':
          return await call('listElements', [String(a.query || '')], 'Ekran elementlari o‘qildi')
        case 'click_element':
          return await call('clickElement', [Number(a.id)], 'Bosildi')
        case 'click_at': {
          const x = Number(a.x)
          const y = Number(a.y)
          const button = String(a.button || 'left')
          if (!Number.isFinite(x) || !Number.isFinite(y)) return { ok: false, error: 'Koordinata noto‘g‘ri' }
          return await call('clickAt', [x, y, button], `Bosildi: ${x}, ${y}`)
        }
        case 'delete_path': {
          const check = validateDeleteTarget({ kind: a.kind || 'file', target: String(a.target || '') }, homeDir)
          if (!check.ok) {
            note(check.reason)
            return { ok: false, error: check.reason }
          }
          return await call('deletePath', [{ target: check.target, kind: check.kind }], `${DELETE_LABEL[check.kind]} o‘chirildi: ${check.target}`)
        }
        case 'look_screen': {
          const frame = await companion.screenFrame()
          const b64 = frame && frame.ok ? frame.data : null
          if (!b64) return { ok: false, error: (frame && frame.error) || 'Ekran olinmadi' }
          if (b64) {
            try {
              if (onScreen) onScreen(b64)
            } catch {
              // e'tiborsiz
            }
          }
          note('Ekranga qaradim')
          return { ok: true }
        }
        default:
          return { ok: false, error: "Noma'lum tool: " + String(name) }
      }
    } finally {
      busy = false
    }
  }

  /** Transkript yangilanganda chaqiriladi: oxirgi matn bo‘yicha bitta amal. */
  function execute(text) {
    // O'chirildi: amallarni faqat model tool-call orqali bajaradi. Aks holda
    // xom transkript ham yozilib, noto'g'ri yoki takror matn paydo bo'lardi.
    return
    if (disposed) return
    // Gemini Live tool-call amali allaqachon bajargan bo‘lsa, transkriptdan qayta bajarma.
    if (Date.now() - lastToolAt < 4000) return
    pendingText = String(text || '')
    if (timer) clearTimeout(timer)
    if (!pendingText.trim()) return
    timer = setTimeout(() => {
      timer = null
      const latest = pendingText
      pendingText = ''
      runNow(latest).catch((err) => note('Bajarilmadi: ' + (err && err.message ? err.message : String(err))))
    }, debounceMs)
  }

  function reset() {
    lastKey = ''
    if (timer) clearTimeout(timer)
    timer = null
    pendingText = ''
  }

  function dispose() {
    disposed = true
    reset()
  }

  return {
    execute,
    runTool,
    reset,
    dispose,
    get busy() {
      return busy
    },
  }
}
