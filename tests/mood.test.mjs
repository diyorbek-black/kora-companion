import test from 'node:test'
import assert from 'node:assert/strict'
import { EXPRESSION_TO_FEELING, MoodTracker, MOOD_LABELS, pickExpression } from '../src/mood.js'

const face = (name, p = 0.9, rest = 0.02) => {
  const out = { neutral: rest, happy: rest, sad: rest, angry: rest, fearful: rest, disgusted: rest, surprised: rest }
  out[name] = p
  return out
}

test('pickExpression eng katta ehtimolli ifodani tanlaydi', () => {
  const r = pickExpression(face('happy'))
  assert.equal(r.expression, 'happy')
  assert.equal(r.feeling, 'delighted')
})

test('pickExpression past ishonchni rad etadi', () => {
  assert.equal(pickExpression(face('happy', 0.3)), null)
  assert.equal(pickExpression(null), null)
  assert.equal(pickExpression(undefined), null)
})

test('barcha ifodalar mavjud visi hislariga moslanadi', () => {
  const valid = new Set(['calm', 'warm', 'curious', 'unsure', 'delighted', 'startled', 'angry', 'deflated', 'docile', 'disdainful', 'neutral'])
  for (const feeling of Object.values(EXPRESSION_TO_FEELING)) {
    assert.ok(valid.has(feeling), `noto‘g‘ri his: ${feeling}`)
  }
})

test('MoodTracker bitta kadrda kayfiyatni o‘zgartirmaydi, ikkitasida o‘zgartiradi', () => {
  const t = new MoodTracker()
  const first = t.update(face('happy'))
  assert.equal(first.changed, false)
  const second = t.update(face('happy'))
  assert.equal(second.changed, true)
  assert.equal(second.feeling, 'delighted')
  assert.equal(t.current, 'delighted')
})

test('MoodTracker ketma-ket turli ifodalarda barqarorlikni talab qiladi', () => {
  const t = new MoodTracker()
  t.update(face('happy'))
  const r = t.update(face('sad'))
  assert.equal(r.changed, false)
  const r2 = t.update(face('sad'))
  assert.equal(r2.changed, true)
  assert.equal(r2.feeling, 'deflated')
})

test('MoodTracker yuz yo‘qolsa bir necha kadrdan keyin neytralga qaytadi', () => {
  const t = new MoodTracker({ faceLostFrames: 3 })
  t.update(face('surprised'))
  t.update(face('surprised'))
  assert.equal(t.current, 'startled')
  assert.equal(t.update(null).changed, false)
  assert.equal(t.update(null).changed, false)
  const lost = t.update(null)
  assert.equal(lost.changed, true)
  assert.equal(lost.feeling, null)
  assert.equal(t.current, 'neutral')
})

test('MoodTracker ishonchsiz kadrlarni hisobga olmaydi', () => {
  const t = new MoodTracker()
  t.update(face('happy'))
  t.update(face('happy', 0.2))
  t.update(face('happy'))
  assert.equal(t.current, 'neutral')
  const r = t.update(face('happy'))
  assert.equal(r.changed, true)
  assert.equal(r.feeling, 'delighted')
})

test('har bir ifoda o‘z hissini beradi', () => {
  for (const [expr, feeling] of Object.entries(EXPRESSION_TO_FEELING)) {
    const t = new MoodTracker({ stableFrames: 1 })
    const r = t.update(face(expr))
    assert.equal(r.changed, true, expr)
    assert.equal(r.feeling, feeling, expr)
  }
})

test('MOOD_LABELS barcha hislarni qamrab oladi', () => {
  for (const name of ['neutral', 'calm', 'warm', 'curious', 'unsure', 'delighted', 'startled', 'angry', 'deflated', 'docile', 'disdainful']) {
    assert.ok(MOOD_LABELS[name], name)
  }
})

test('MoodTracker reset kayfiyatni neytralga qaytaradi', () => {
  const t = new MoodTracker({ stableFrames: 1 })
  t.update(face('happy'))
  assert.equal(t.current, 'delighted')
  t.reset()
  assert.equal(t.current, 'neutral')
  const r = t.update(face('happy'))
  assert.equal(r.changed, true)
  assert.equal(r.feeling, 'delighted')
})
