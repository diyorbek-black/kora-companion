import test from 'node:test'
import assert from 'node:assert/strict'
import {
  extractOpenTarget,
  validateOpenTarget,
  isTerminalTarget,
  resolveAlias,
  extractTypeText,
  validateTypeText,
  extractKeyCommand,
  parseControlCommand,
  matchControlCommand,
} from '../src/control.js'

test('ilova ochish buyruqidan nomni ajratadi', () => {
  assert.equal(extractOpenTarget('bloknotni och')?.target, 'bloknot')
  assert.equal(extractOpenTarget('Word ochib ber')?.target, 'word')
  assert.equal(extractOpenTarget('open notepad')?.target, 'notepad')
  assert.equal(extractOpenTarget('chrome ishga tushir')?.target, 'chrome')
})

test('ochish niyati bo lmaysa hech narsa qaytarmaydi', () => {
  assert.equal(extractOpenTarget('word haqida gapir'), null)
  assert.equal(extractOpenTarget('salom qalaysan'), null)
})

test('terminal nomlari bloklanadi', () => {
  for (const name of ['cmd', 'powershell', 'pwsh', 'wt', 'Windows Terminal', 'bash', 'wsl']) {
    assert.equal(isTerminalTarget(name), true, name)
    const v = validateOpenTarget(name)
    assert.equal(v.ok, false, name)
    assert.match(v.reason, /Terminal/i)
  }
})

test('oddiy ilovalar terminal emas', () => {
  for (const name of ['notepad', 'word', 'excel', 'chrome', 'mspaint', 'calc']) {
    assert.equal(isTerminalTarget(name), false, name)
    assert.equal(validateOpenTarget(name).ok, true, name)
  }
})

test('xavfsiz bo lmagan belgilar rad etiladi', () => {
  assert.equal(validateOpenTarget('notepad & del *').ok, false)
  assert.equal(validateOpenTarget('word|calc').ok, false)
})

test('word/windowsterminal farqi: word ochiladi, terminal yoq', () => {
  assert.equal(resolveAlias('word'), 'winword')
  assert.equal(resolveAlias('excel'), 'excel')
  assert.equal(parseControlCommand('word och')?.kind, 'open')
  assert.equal(parseControlCommand('word och')?.target, 'word')
  assert.equal(parseControlCommand('terminal och'), null)
})

test('matn yozish buyrug‘i ajratiladi', () => {
  assert.equal(extractTypeText('salom dunyo deb yoz')?.text, 'salom dunyo')
  assert.equal(extractTypeText('yoz: Visi hamroh')?.text, 'Visi hamroh')
  assert.match(extractTypeText("o'zing haqida yozib ber")?.text, /Kora/)
  assert.equal(validateTypeText('').ok, false)
  assert.equal(validateTypeText('salom').ok, true)
  assert.equal(parseControlCommand('salom deb yoz')?.kind, 'type')
})

test('tugma bosish buyrug‘i ajratiladi', () => {
  const a = extractKeyCommand('ctrl s bos')
  assert.equal(a?.key, 'S')
  assert.deepEqual(a?.modifiers, ['Ctrl'])
  assert.equal(extractKeyCommand('enter bos')?.key, 'Enter')
  assert.equal(parseControlCommand('ctrl s bos')?.kind, 'key')
})

test('eski matchControlCommand terminalni tan olmaydi', () => {
  assert.equal(matchControlCommand('terminal och'), null)
})
