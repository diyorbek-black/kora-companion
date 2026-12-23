import test from 'node:test'
import assert from 'node:assert/strict'
import { VoiceClient } from '../src/voice.js'

function makeVisi() {
  const calls = []
  return {
    calls,
    listen: () => calls.push('listen'),
    idle: () => calls.push('idle'),
    think: () => calls.push('think'),
    speak: () => calls.push('speak'),
    voice: (v) => calls.push('voice:' + v),
    accent: () => calls.push('accent'),
  }
}

function fakeWs() {
  return {
    closed: false,
    close() {
      this.closed = true
    },
  }
}

function fakeCtx() {
  return {
    state: 'running',
    suspended: false,
    async suspend() {
      this.suspended = true
      this.state = 'suspended'
    },
  }
}

function makeClient(opts = {}) {
  const visi = makeVisi()
  const activities = []
  const texts = { input: [], output: [] }
  const client = new VoiceClient({
    visi,
    onActivity: (a) => activities.push(a),
    onInputText: (t) => texts.input.push(t),
    onOutputText: (t) => texts.output.push(t),
    idleCloseMs: opts.idleCloseMs,
  })
  return { client, visi, activities, texts }
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms))

test('suhbatdan keyin bo‘sh ulanish belgilangan vaqtda yopiladi va ovoz konteksti uxlaydi', async () => {
  const { client, visi, activities } = makeClient({ idleCloseMs: 25 })
  const ws = fakeWs()
  const ctx = fakeCtx()
  client.ws = ws
  client.setupDone = true
  client.playCtx = ctx
  client.speaking = true
  client.userTranscript = 'Assalomu alaykum'
  client.outputTranscript = 'Salom!'
  client._finishTurn()

  assert.equal(ws.closed, false)
  assert.equal(client.speaking, false)
  assert.ok(client.history.some((h) => h.role === 'model' && h.text === 'Salom!'))
  assert.equal(visi.calls.at(-1), 'idle')
  assert.ok(client.idleTimer)

  await wait(70)
  assert.equal(ws.closed, true)
  assert.equal(client.ws, null)
  assert.equal(client.setupDone, false)
  assert.equal(ctx.suspended, true)
  assert.equal(client.idleTimer, null)
  assert.equal(visi.calls.at(-1), 'idle')
  assert.equal(activities.at(-1), 'idle')
})

test('bo‘sh ulanish taymeri PTT bosib turilganda ulanishni yopmaydi', async () => {
  const { client } = makeClient({ idleCloseMs: 25 })
  const ws = fakeWs()
  client.ws = ws
  client.setupDone = true
  client.pressing = true
  client._scheduleIdleClose()
  await wait(70)
  assert.equal(ws.closed, false)
  assert.equal(client.ws, ws)
})

test('pause() ulanishni yopadi, ovozni uxlatadi va avatarni tinchlantiradi', () => {
  const { client, visi, activities } = makeClient()
  const ws = fakeWs()
  const ctx = fakeCtx()
  client.ws = ws
  client.setupDone = true
  client.playCtx = ctx
  client.speaking = true
  client.outputTranscript = 'Javob'
  client.pause()

  assert.equal(ws.closed, true)
  assert.equal(client.ws, null)
  assert.equal(client.setupDone, false)
  assert.equal(client.speaking, false)
  assert.equal(ctx.suspended, true)
  assert.equal(client.pressing, false)
  assert.equal(client.idleTimer, null)
  assert.equal(visi.calls.at(-1), 'idle')
  assert.equal(activities.at(-1), 'idle')
  assert.ok(client.history.some((h) => h.text === 'Javob'))
})

test('pause() bosib turilgan PTT ni ham xavfsiz qo‘yib yuboradi', () => {
  const { client, activities } = makeClient()
  client.pressing = true
  client.pause()
  assert.equal(client.pressing, false)
  assert.equal(activities.at(-1), 'idle')
})

test('dispose() bo‘sh ulanish taymerini tozalaydi', async () => {
  const { client } = makeClient({ idleCloseMs: 20 })
  client._scheduleIdleClose()
  client.dispose()
  assert.equal(client.idleTimer, null)
  await wait(50)
  assert.equal(client.disposed, true)
})
