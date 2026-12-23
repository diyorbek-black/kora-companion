import test from 'node:test'
import assert from 'node:assert/strict'
import { hasWakeWord, stripWakeWord, isWakeOnly } from '../src/brain/wake.js'
import {
  detectDeleteIntent,
  isProtectedPath,
  validateDeleteTarget,
  normalizeCommandText,
} from '../src/brain/safety.js'
import { parseBrainCommand, extractClick, extractDone } from '../src/brain/commands.js'
import { createBrainExecutor } from '../src/brain/executor.js'
import { dataUrlToBase64 } from '../src/brain/screen.js'

test('faqat kora chaqiriq sifatida tan olinadi', () => {
  assert.equal(hasWakeWord('kora, bloknotni och'), true)
  assert.equal(hasWakeWord('KORA!'), true)
  assert.equal(hasWakeWord('kora... salom'), true)
  assert.equal(hasWakeWord("Kora, nima qilayapsan?"), true)
  assert.equal(hasWakeWord('cora, bloknotni och'), true)
  assert.equal(hasWakeWord('QORA!'), true)
  assert.equal(hasWakeWord('salom qalaysan'), false)
  assert.equal(hasWakeWord('korab', false), false)
  assert.equal(hasWakeWord('koralar haqida'), false)
  assert.equal(stripWakeWord('kora, bloknotni och'), 'bloknotni och')
  assert.equal(stripWakeWord('cora, bloknotni och'), 'bloknotni och')
  assert.equal(stripWakeWord('qora, och'), 'och')
  assert.equal(stripWakeWord('salom'), 'salom')
  assert.equal(isWakeOnly('Kora...'), true)
  assert.equal(isWakeOnly('kora, och'), false)
})

test('o‘chirish niyati va nishoni ajratiladi', () => {
  assert.deepEqual(pick(detectDeleteIntent('shu faylni o‘chir')), { kind: 'file', target: 'fayl' })
  assert.deepEqual(pick(detectDeleteIntent('papkani uchir')), { kind: 'dir', target: 'papka' })
  assert.deepEqual(pick(detectDeleteIntent('ilovani o‘chir')), { kind: 'app', target: 'ilova' })
  assert.deepEqual(pick(detectDeleteIntent('delete test.txt')), { kind: 'file', target: 'test.txt' })
  assert.deepEqual(pick(detectDeleteIntent('uninstall Chrome')), { kind: 'app', target: 'chrome' })
  assert.equal(detectDeleteIntent('bloknotni och'), null)
})

function pick(v) {
  return v ? { kind: v.kind, target: v.target } : null
}

test('himoyalangan yo‘llar rad etiladi', () => {
  assert.equal(isProtectedPath('C:\\Windows', 'C:\\Users\\user'), true)
  assert.equal(isProtectedPath('C:\\Windows\\System32', 'C:\\Users\\user'), true)
  assert.equal(isProtectedPath('C:\\Program Files', 'C:\\Users\\user'), true)
  assert.equal(isProtectedPath('C:\\Users\\user', 'C:\\Users\\user'), true)
  assert.equal(isProtectedPath('D:\\', null), true)
  assert.equal(isProtectedPath('C:\\Users\\user\\Documents\\test.txt', 'C:\\Users\\user'), false)
  assert.equal(validateDeleteTarget({ kind: 'file', target: 'test.txt' }, 'C:\\Users\\user').ok, true)
  assert.equal(validateDeleteTarget({ kind: 'file', target: '' }, 'C:\\Users\\user').ok, false)
  assert.equal(validateDeleteTarget({ kind: 'file', target: 'a & b' }, 'C:\\Users\\user').ok, false)
})

test('Freefall grammatikasi Kora transkriptida ishlaydi', () => {
  assert.deepEqual(pickCmd(parseBrainCommand('kora, bloknotni och')), { kind: 'open', target: 'bloknot' })
  assert.deepEqual(pickCmd(parseBrainCommand('kora, salom deb yoz')), { kind: 'type' })
  assert.deepEqual(pickCmd(parseBrainCommand('kora, enter bosing')), { kind: 'key' })
  assert.deepEqual(pickCmd(parseBrainCommand('kora, click 721 399')), { kind: 'click', x: 721, y: 399 })
  assert.deepEqual(pickCmd(parseBrainCommand('kora, 12 34 ni bos')), { kind: 'click', x: 12, y: 34 })
  assert.deepEqual(pickCmd(parseBrainCommand('kora, tayyor')), { kind: 'done' })
  assert.deepEqual(pickCmd(parseBrainCommand('kora, shu faylni o‘chir')), { kind: 'delete', targetKind: 'file', target: 'fayl' })
  assert.deepEqual(pickCmd(parseBrainCommand('kora, ekranga qara')), { kind: 'screen' })
  assert.equal(parseBrainCommand('salom qalaysan'), null)
  assert.equal(parseBrainCommand(''), null)
})

function pickCmd(v) {
  if (!v) return null
  const out = { kind: v.kind }
  if (v.targetKind !== undefined) out.targetKind = v.targetKind
  if (v.target !== undefined) out.target = v.target
  if (v.x !== undefined) out.x = v.x
  if (v.y !== undefined) out.y = v.y
  return out
}

test('koordinatalar va oddiy amallar noto‘g‘ri tahlil qilinmaydi', () => {
  assert.deepEqual(extractClick('click 721 399 left'), { kind: 'click', x: 721, y: 399, button: 'left', raw: 'click 721 399 left' })
  assert.equal(extractClick('click abc 399'), null)
  assert.equal(extractDone('tayyor')?.kind, 'done')
  assert.equal(extractDone('salom'), null)
  assert.equal(normalizeCommandText('  KORA,  Bloknotni   och! '), 'kora bloknotni och')
})

test('ijrochi faqat tan olingan buyruqni bajaradi', async () => {
  const calls = []
  const notes = []
  const executor = createBrainExecutor({
    companion: {
      async openApp(t) { calls.push(['open', t]); return { ok: true } },
      async typeText(t) { calls.push(['type', t]); return { ok: true } },
      async pressKey(k, m) { calls.push(['key', k, m]); return { ok: true } },
      async clickAt(x, y, b) { calls.push(['click', x, y, b]); return { ok: true } },
      async deletePath(p) { calls.push(['delete', p]); return { ok: true, cancelled: true } },
      async screenFrame() { calls.push(['screen']); return 'AAA' },
    },
    onNote: (n) => notes.push(n),
    homeDir: 'C:\\Users\\user',
    debounceMs: 1,
  })
  const run = async (text) => {
    executor.execute(text)
    await new Promise((r) => setTimeout(r, 30))
  }
  await run('kora, bloknotni och')
  await run('kora, salom deb yoz')
  await run('kora, 40 60 ni bos')
  await run('kora, tayyor')
  await run('kora, ekranga qara')
  await run('kora, salad faylni o‘chir')
  await run('salom')
  executor.dispose()

  assert.deepEqual(calls, [
    ['open', 'bloknot'],
    ['type', 'salom'],
    ['click', 40, 60, 'left'],
    ['screen'],
    ['delete', { target: 'salad fayl', kind: 'file' }],
  ])
  assert.ok(notes.some((n) => n.includes('Ochildi')))
  assert.ok(notes.some((n) => n.includes('Bekor')))
})

test('wake so‘zi shart emas, “cora” xatosi ham buyruqni buzmaydi', async () => {
  const calls = []
  const executor = createBrainExecutor({
    companion: {
      async openApp(t) { calls.push(['open', t]); return { ok: true } },
      async typeText(t) { calls.push(['type', t]); return { ok: true } },
      async pressKey(k, m) { calls.push(['key', k, m]); return { ok: true } },
      async clickAt(x, y, b) { calls.push(['click', x, y, b]); return { ok: true } },
      async screenFrame() { return null },
    },
    debounceMs: 1,
  })
  const run = async (text) => {
    executor.execute(text)
    await new Promise((r) => setTimeout(r, 30))
  }
  await run('bloknotni och')
  await run('cora, salom deb yoz')
  await run('qora, enter bosing')
  await run('cora, 40 60 ni bos')
  executor.dispose()

  assert.deepEqual(calls, [
    ['open', 'bloknot'],
    ['type', 'salom'],
    ['key', 'Enter', []],
    ['click', 40, 60, 'left'],
  ])
})

test('data URL dan base64 olinadi', () => {
  assert.equal(dataUrlToBase64('data:image/jpeg;base64,AAAA'), 'AAAA')
  assert.equal(dataUrlToBase64('AAAA'), 'AAAA')
})
