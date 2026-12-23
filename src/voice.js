// Gemini Live (OpenCode voice tokeni orqali) bilan real vaqtli ovozli suhbat.
// Yagona oqim â€” Ctrl+Space push-to-talk: bosilganda 16 kHz PCM mikrofon oqimi,
// qoâ€˜yilganda activityEnd. Wake word yoâ€˜q: transkriptdagi "cora/kora" farqi muhim emas.

const INPUT_RATE = 16000
const CHUNK_SAMPLES = 1600 // 100 ms @ 16 kHz

function int16ToBase64(int16) {
  const bytes = new Uint8Array(int16.buffer, int16.byteOffset, int16.byteLength)
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000))
  }
  return btoa(bin)
}

function base64ToFloat32(b64) {
  const bin = atob(b64)
  const count = bin.length >> 1
  const out = new Float32Array(count)
  for (let i = 0; i < count; i++) {
    let v = bin.charCodeAt(i * 2) | (bin.charCodeAt(i * 2 + 1) << 8)
    if (v & 0x8000) v -= 0x10000
    out[i] = v / 32768
  }
  return out
}

function downsampleTo16k(input, inRate) {
  if (inRate === INPUT_RATE) return input.slice()
  const ratio = inRate / INPUT_RATE
  const outLen = Math.floor(input.length / ratio)
  const out = new Float32Array(outLen)
  for (let i = 0; i < outLen; i++) {
    const pos = i * ratio
    const i0 = Math.floor(pos)
    const frac = pos - i0
    const a = input[i0] || 0
    const b = input[i0 + 1] ?? a
    out[i] = a + (b - a) * frac
  }
  return out
}

export class VoiceClient {
  constructor({ visi, onActivity, onInputText, onOutputText, onError, onToolCall, idleCloseMs }) {
    this.visi = visi
    this.onActivity = onActivity || (() => {})
    this.onInputText = onInputText || (() => {})
    this.onOutputText = onOutputText || (() => {})
    this.onError = onError || (() => {})
    this.onToolCall = onToolCall || null
    // Noutbukni asrash: suhbatdan keyin boâ€˜sh turgan ulanish shu vaqtdan keyin yopiladi.
    this.idleCloseMs = Number(idleCloseMs) > 0 ? Number(idleCloseMs) : 180000
    this.idleTimer = null

    this.ws = null
    this.setupDone = false
    this.connecting = null
    this.pressing = false
    this.activityStarted = false
    this.sendQueue = []
    this.mic = null
    this.micPending = new Int16Array(0)
    this.micError = false

    this.playCtx = null
    this.analyser = null
    this.analyserBuf = null
    this.activeSources = new Set()
    this.playhead = 0
    this.turnComplete = false
    this.turnRecorded = false
    this.discardTurn = false
    this.speaking = false
    this.levelTimer = null
    this.lastAccent = 0
    this.level = 0

    this.resumeHandle = null
    this.history = []
    this.userTranscript = ''
    this.outputTranscript = ''
    this.model = null
    this.goAway = false
    this.disposed = false

    this._tick = this._tick.bind(this)
  }

  get connected() {
    return Boolean(this.ws && this.ws.readyState === WebSocket.OPEN && this.setupDone)
  }

  get wsState() {
    if (!this.ws) return 'closed'
    if (this.ws.readyState === WebSocket.OPEN) return this.setupDone ? 'ready' : 'setup'
    if (this.ws.readyState === WebSocket.CONNECTING) return 'connecting'
    return 'closed'
  }

  // -------------------------------------------------------------------------
  // Ulanish
  // -------------------------------------------------------------------------

  connect() {
    if (this.connected) return Promise.resolve()
    if (this.connecting) return this.connecting
    this.connecting = this._connect().finally(() => {
      this.connecting = null
    })
    return this.connecting
  }

  async _connect(allowResume = true) {
    if (this.disposed) throw new Error('VOICE_DISPOSED')
    const session = await window.companion.voiceSession({
      resumeHandle: allowResume ? this.resumeHandle : null,
    })
    this.model = session.model
    const url = session.url + '?access_token=' + encodeURIComponent(session.token)

    try {
      await new Promise((resolve, reject) => {
        let settled = false
        const ws = new WebSocket(url)
        this.ws = ws
        this.setupDone = false

        const fail = (err) => {
          if (settled) return
          settled = true
          clearTimeout(timer)
          try {
            ws.close()
          } catch {
            // yopilgan
          }
          if (this.ws === ws) {
            this.ws = null
            this.setupDone = false
          }
          reject(err)
        }

        const timer = setTimeout(() => fail(new Error('VOICE_TIMEOUT')), 12000)

        ws.onopen = () => {
          const setup = { model: 'models/' + session.model }
          if (allowResume && this.resumeHandle) setup.sessionResumption = { handle: this.resumeHandle }
          try {
            ws.send(JSON.stringify({ setup }))
          } catch (err) {
            fail(err)
          }
        }

        ws.onmessage = async (ev) => {
          const text = typeof ev.data === 'string' ? ev.data : await ev.data.text()
          let msg
          try {
            msg = JSON.parse(text)
          } catch {
            return
          }
          if (msg.setupComplete) {
            if (this.ws !== ws) return
            this.setupDone = true
            if (!settled) {
              settled = true
              clearTimeout(timer)
              const resumed = Boolean(allowResume && this.resumeHandle)
              if (!resumed && this.history.length) this._sendHistory()
              resolve()
            }
            return
          }
          if (this.ws === ws) this._handleMessage(msg)
        }

        ws.onerror = () => {
          if (!settled) fail(new Error('VOICE_WS_ERROR'))
        }

        ws.onclose = (ev) => {
          if (this.ws !== ws) return
          const wasSetup = this.setupDone
          this.ws = null
          this.setupDone = false
          this.activityStarted = false
          this.sendQueue = []
          if (!settled) {
            fail(new Error(ev && ev.code === 1008 ? 'VOICE_REJECTED' : 'VOICE_CLOSED'))
            return
          }
          if (wasSetup) this._onDisconnected()
        }
      })
    } catch (err) {
      // Session resumption ishlamasa yoki handle eskirgan boâ€˜lsa â€” yangi sessiya.
      if (allowResume && this.resumeHandle) {
        this.resumeHandle = null
        return this._connect(false)
      }
      throw err
    }
  }

  _sendHistory() {
    const turns = this.history
      .slice(-12)
      .filter((h) => h.text)
      .map((h) => ({ role: h.role === 'model' ? 'model' : 'user', parts: [{ text: h.text }] }))
    if (!turns.length || !this.ws || this.ws.readyState !== WebSocket.OPEN) return
    try {
      this.ws.send(JSON.stringify({ clientContent: { turns, turnComplete: false } }))
    } catch {
      // yuborilmadi
    }
  }

  _onDisconnected() {
    this.goAway = false
    if (this.speaking) {
      this._recordTurn()
      this._stopPlayback()
    }
    this.sendQueue = []
    this.activityStarted = false
    if (this.pressing) {
      this._stopMic()
      this.pressing = false
      this.micError = false
    }
    this.turnComplete = false
    this.discardTurn = false
    try {
      this.visi.idle()
    } catch {
      // e'tiborsiz
    }
    this.onActivity('idle')
    this._scheduleIdleClose()
  }

  // -------------------------------------------------------------------------
  // Server xabarlari
  // -------------------------------------------------------------------------

  _handleMessage(msg) {
    if (msg.serverContent) {
      this._handleServerContent(msg.serverContent)
      return
    }
    if (msg.toolCall) {
      this._handleToolCall(msg.toolCall)
      return
    }
    if (msg.sessionResumptionUpdate) {
      const u = msg.sessionResumptionUpdate
      if (u && u.resumable && u.newHandle) this.resumeHandle = u.newHandle
      return
    }
    if (msg.goAway) {
      this.goAway = true
      return
    }
    if (msg.error) {
      const m = msg.error.message || msg.error.code || 'VOICE_ERROR'
      this.onError('Ovoz xizmatida xatolik: ' + String(m).slice(0, 80))
    }
  }

  async _handleToolCall(toolCall) {
    const calls = Array.isArray(toolCall && toolCall.functionCalls) ? toolCall.functionCalls : []
    if (!calls.length || !this.onToolCall) return
    const responses = []
    for (const fc of calls) {
      const name = String((fc && fc.name) || '')
      const args = (fc && fc.args) || {}
      let result
      try {
        result = await this.onToolCall(name, args)
      } catch (err) {
        result = { ok: false, error: err && err.message ? err.message : String(err) }
      }
      // Amaldan keyin ekran yangilanishini kutib, yangi kadr yuboramiz.
      await new Promise((r) => setTimeout(r, 700))
      await this._sendScreen()
      this._watchScreen()
      const safe = result && typeof result === 'object' ? result : { ok: Boolean(result) }
      responses.push({ id: fc.id, name, response: { result: safe } })
    }
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return
    try {
      this.ws.send(JSON.stringify({ toolResponse: { functionResponses: responses } }))
    } catch {
      // ulanish uzilgan
    }
  }

  _handleServerContent(sc) {
    if (sc.interrupted) {
      const keepDiscard = this.discardTurn
      this._stopPlayback()
      this.discardTurn = keepDiscard
      if (this.pressing) {
        this.visi.listen()
        this.onActivity('listening')
      } else if (!keepDiscard) {
        this.visi.idle()
        this.onActivity('idle')
      }
    }

    const inText = sc.inputTranscription && sc.inputTranscription.text
    if (inText) {
      this.userTranscript += inText
      this.onInputText(this.userTranscript)
    }

    const outText = sc.outputTranscription && sc.outputTranscription.text
    if (outText) {
      this.outputTranscript += outText
      this.onOutputText(this.outputTranscript)
    }

    const parts = sc.modelTurn && sc.modelTurn.parts
    if (Array.isArray(parts)) {
      for (const part of parts) {
        const inline = part.inlineData || part.inline_data
        const mime = (inline && (inline.mimeType || inline.mime_type)) || ''
        if (inline && typeof inline.data === 'string' && String(mime).startsWith('audio/')) {
          this._enqueueAudio(String(mime), inline.data)
        }
      }
    }

    if (sc.turnComplete) {
      if (this.discardTurn) {
        // Eski (biz toâ€˜xtatgan) javobning oxiri â€” yangi javobni kutyapmiz.
        this.discardTurn = false
        this.turnComplete = false
        return
      }
      this.turnComplete = true
      if (!this.speaking) this._finishTurn()
    }
  }

  // -------------------------------------------------------------------------
  // Mikrofon (faqat Ctrl+Space bosib turilganda)
  // -------------------------------------------------------------------------

  _pushChunk(chunk) {
    if (this.activityStarted && this.ws && this.ws.readyState === WebSocket.OPEN) {
      this._sendChunk(chunk)
    } else {
      this.sendQueue.push(chunk)
      if (this.sendQueue.length > 350) this.sendQueue.shift() // ~35 s dan oshmasin
    }
  }

  _sendChunk(int16) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return
    try {
      this.ws.send(
        JSON.stringify({
          realtimeInput: { audio: { data: int16ToBase64(int16), mimeType: 'audio/pcm;rate=16000' } },
        }),
      )
    } catch {
      // ulanish uzilgan
    }
  }

  _appendMicSamples(float32) {
    const out = new Int16Array(float32.length)
    for (let i = 0; i < float32.length; i++) {
      const s = Math.max(-1, Math.min(1, float32[i]))
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff
    }
    const merged = new Int16Array(this.micPending.length + out.length)
    merged.set(this.micPending, 0)
    merged.set(out, this.micPending.length)
    this.micPending = merged

    let offset = 0
    while (this.micPending.length - offset >= CHUNK_SAMPLES) {
      this._pushChunk(this.micPending.slice(offset, offset + CHUNK_SAMPLES))
      offset += CHUNK_SAMPLES
    }
    if (offset > 0) this.micPending = this.micPending.slice(offset)
  }

  _flushMicPending(final) {
    if (!this.micPending.length) return
    const rem = this.micPending
    this.micPending = new Int16Array(0)
    if (final && rem.length >= 320) this._pushChunk(rem) // kamida 20 ms
  }

  async _startMic() {
    this.sendQueue = []
    this.micError = false
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
      video: false,
    })

    if (!this.pressing) {
      stream.getTracks().forEach((t) => t.stop())
      throw new Error('PTT_RELEASED')
    }

    const ctx = new AudioContext()
    if (ctx.state === 'suspended') await ctx.resume().catch(() => {})
    const source = ctx.createMediaStreamSource(stream)
    const proc = ctx.createScriptProcessor(2048, 1, 1)
    const sink = ctx.createGain()
    sink.gain.value = 0
    source.connect(proc)
    proc.connect(sink)
    sink.connect(ctx.destination)

    this.micPending = new Int16Array(0)
    proc.onaudioprocess = (ev) => {
      if (!this.pressing) return
      const input = ev.inputBuffer.getChannelData(0)
      const down = downsampleTo16k(input, ctx.sampleRate)
      this._appendMicSamples(down)
    }

    this.mic = { stream, ctx, source, proc, sink }
  }

  _stopMic() {
    const mic = this.mic
    this.mic = null
    this.micPending = new Int16Array(0)
    if (!mic) return
    try {
      mic.proc.onaudioprocess = null
    } catch {
      // e'tiborsiz
    }
    for (const node of [mic.proc, mic.source, mic.sink]) {
      try {
        node.disconnect()
      } catch {
        // e'tiborsiz
      }
    }
    try {
      mic.stream.getTracks().forEach((t) => t.stop())
    } catch {
      // e'tiborsiz
    }
    try {
      mic.ctx.close()
    } catch {
      // e'tiborsiz
    }
  }

  // -------------------------------------------------------------------------
  // Kamera: kadrni Gemini Live ga yuborish (~1 fps)
  // -------------------------------------------------------------------------

  // Ekranning joriy kadrini modelga yuboradi (ko'r -> bajar -> tekshir).
  async _sendScreen() {
    try {
      const api = globalThis.companion
      const frame = api && api.screenFrame ? await api.screenFrame() : null
      if (!frame || !frame.ok) return
      this.screenUntil = Date.now() + 8000
      // O'zgarmagan ekran qayta yuborilmaydi (10 soniyada bir marta baribir yuboriladi).
      if (frame.data === this.lastScreen && Date.now() - this.lastScreenAt < 10000) return
      this.lastScreen = frame.data
      this.lastScreenAt = Date.now()
      this.sendFrame(frame.data, true)
    } catch {
      // ekran olinmasa suhbat davom etadi
    }
  }

  // PTT bosilganda va amallar paytida ekran oqimi (soniyasiga 1 kadr).
  _watchScreen(ms = Infinity) {
    this.watchUntil = Date.now() + ms
    this._sendScreen()
    if (this.screenTimer) return
    this.screenTimer = setInterval(() => {
      if (Date.now() > this.watchUntil || !this.ws || this.ws.readyState !== WebSocket.OPEN) {
        clearInterval(this.screenTimer)
        this.screenTimer = null
        return
      }
      this._sendScreen()
    }, 1000)
  }

  sendFrame(base64, fromScreen = false) {
    // Ekran bilan ishlayotganda kamera kadri aralashmasin.
    if (!fromScreen && Date.now() < (this.screenUntil || 0)) return
    if (!base64 || !this.ws || this.ws.readyState !== WebSocket.OPEN) return false
    try {
      this.ws.send(
        JSON.stringify({
          realtimeInput: { video: { data: String(base64), mimeType: 'image/jpeg' } },
        }),
      )
      return true
    } catch {
      return false
    }
  }

  // -------------------------------------------------------------------------
  // Push-to-talk â€” yagona tinglash oqimi (Ctrl+Space)
  // -------------------------------------------------------------------------

  async press() {
    if (this.pressing || this.disposed) return
    if (this.idleTimer) {
      clearTimeout(this.idleTimer)
      this.idleTimer = null
    }
    this.pressing = true

    if (this.speaking) {
      const pendingServerTurn = !this.turnComplete
      this._recordTurn()
      this._stopPlayback()
      if (pendingServerTurn) this.discardTurn = true
    } else if (!this.discardTurn) {
      this.turnComplete = false
    }

    this.userTranscript = ''
    this.outputTranscript = ''
    this.turnRecorded = false
    this.onInputText('')
    this.onOutputText('')

    this.visi.listen()
    this.onActivity('listening')

    const connPromise = this.connect()
    let micOk = true
    try {
      await this._startMic()
    } catch (err) {
      micOk = false
      this.micError = true
      if (String(err && err.message) !== 'PTT_RELEASED') {
        this.onError('Mikrofon topilmadi yoki ruxsat berilmagan')
      }
    }

    if (!this.pressing) {
      this._stopMic()
      this.sendQueue = []
      this.micError = false
      return
    }

    try {
      await connPromise
    } catch (err) {
      this._stopMic()
      this.micError = false
      if (this.pressing) {
        this.pressing = false
        this.onError(this._friendly(err))
        if (!this.speaking) {
          this.visi.idle()
          this.onActivity('idle')
          this._scheduleIdleClose()
        }
      }
      return
    }

    if (!this.pressing) {
      this._stopMic()
      this.sendQueue = []
      return
    }
    if (!micOk) return
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return

    this.activityStarted = true
    try {
      this.ws.send(JSON.stringify({ realtimeInput: { activityStart: {} } }))
      this._watchScreen()
    } catch {
      // ulanish uzilgan
    }
    const queued = this.sendQueue
    this.sendQueue = []
    for (const chunk of queued) this._sendChunk(chunk)
  }

  release() {
    if (!this.pressing) return
    this._flushMicPending(true)
    this._stopMic()
    this.pressing = false

    if (this.activityStarted && this.ws && this.ws.readyState === WebSocket.OPEN) {
      const queued = this.sendQueue
      this.sendQueue = []
      for (const chunk of queued) this._sendChunk(chunk)
      try {
        this.ws.send(JSON.stringify({ realtimeInput: { activityEnd: {} } }))
      } catch {
        // ulanish uzilgan
      }
      this.activityStarted = false
      if (this.micError) {
        this.micError = false
        if (!this.speaking) {
          this.visi.idle()
          this.onActivity('idle')
        }
      } else if (!this.speaking) {
        this.visi.think()
        this.onActivity('thinking')
      }
    } else {
      this.sendQueue = []
      this.micError = false
      if (!this.speaking) {
        this.visi.idle()
        this.onActivity('idle')
      }
    }
  }

  // -------------------------------------------------------------------------
  // Javob ovozini ijro etish va avatar sinxronizatsiyasi
  // -------------------------------------------------------------------------

  _ensurePlayback() {
    if (this.playCtx) return
    try {
      this.playCtx = new AudioContext({ sampleRate: 24000 })
      this.analyser = this.playCtx.createAnalyser()
      this.analyser.fftSize = 256
      this.analyser.smoothingTimeConstant = 0.3
      this.analyser.connect(this.playCtx.destination)
      this.analyserBuf = new Float32Array(this.analyser.fftSize)
    } catch {
      this.playCtx = null
      this.analyser = null
      this.onError('Ovoz chiqarish qurilmasi topilmadi')
    }
  }

  _enqueueAudio(mime, b64) {
    if (this.discardTurn || this.disposed) return
    const rateMatch = /rate=(\d+)/.exec(mime || '')
    const rate = rateMatch ? Number(rateMatch[1]) : 24000
    let samples
    try {
      samples = base64ToFloat32(b64)
    } catch {
      return
    }
    if (!samples.length) return

    this._ensurePlayback()
    const ctx = this.playCtx
    if (!ctx || !this.analyser) return
    if (ctx.state === 'suspended') ctx.resume().catch(() => {})

    const buf = ctx.createBuffer(1, samples.length, rate)
    buf.copyToChannel(samples, 0)

    if (!this.speaking) {
      this.speaking = true
      this.visi.speak()
      this.onActivity('speaking')
      this.lastAccent = 0
      if (this.levelTimer) clearInterval(this.levelTimer)
      this.levelTimer = setInterval(this._tick, 50)
    }

    const src = ctx.createBufferSource()
    src.buffer = buf
    src.connect(this.analyser)
    const startAt = Math.max(ctx.currentTime + 0.05, this.playhead)
    this.playhead = startAt + buf.duration
    this.activeSources.add(src)
    src.onended = () => {
      this.activeSources.delete(src)
    }
    try {
      src.start(startAt)
    } catch {
      this.activeSources.delete(src)
    }
  }

  _tick() {
    if (!this.speaking) return
    const ctx = this.playCtx
    if (!ctx) return

    if (this.analyser && this.analyserBuf) {
      this.analyser.getFloatTimeDomainData(this.analyserBuf)
      let sum = 0
      for (let i = 0; i < this.analyserBuf.length; i++) {
        const v = this.analyserBuf[i]
        sum += v * v
      }
      const rms = Math.sqrt(sum / this.analyserBuf.length)
      this.level = Math.max(0, Math.min(1, rms * 3.5))
      try {
        this.visi.voice(this.level)
      } catch {
        // e'tiborsiz
      }
      const now = performance.now()
      if (this.level > 0.55 && now - this.lastAccent > 2600) {
        this.lastAccent = now
        try {
          this.visi.accent()
        } catch {
          // e'tiborsiz
        }
      }
    }

    if (this.turnComplete && this.playhead <= ctx.currentTime + 0.05) {
      this._finishTurn()
    }
  }

  _finishTurn() {
    if (this.levelTimer) {
      clearInterval(this.levelTimer)
      this.levelTimer = null
    }
    try {
      this.visi.voice(null)
    } catch {
      // e'tiborsiz
    }
    this._recordTurn()
    this.speaking = false
    this.turnComplete = false
    this.discardTurn = false
    this.playhead = 0
    this.activeSources.clear()
    this.level = 0
    if (this.pressing) {
      this.visi.listen()
      this.onActivity('listening')
    } else {
      this.visi.idle()
      this.onActivity('idle')
    }
    this._scheduleIdleClose()
  }

  _stopPlayback() {
    if (this.levelTimer) {
      clearInterval(this.levelTimer)
      this.levelTimer = null
    }
    for (const src of this.activeSources) {
      try {
        src.stop()
      } catch {
        // allaqachon tugagan
      }
    }
    this.activeSources.clear()
    this.playhead = 0
    this.turnComplete = false
    this.speaking = false
    this.level = 0
    try {
      this.visi.voice(null)
    } catch {
      // e'tiborsiz
    }
  }

  _recordTurn() {
    if (this.turnRecorded) return
    this.turnRecorded = true
    const u = this.userTranscript.trim()
    const m = this.outputTranscript.trim()
    if (u) this.history.push({ role: 'user', text: u })
    if (m) this.history.push({ role: 'model', text: m })
    if (this.history.length > 24) this.history.splice(0, this.history.length - 24)
  }

  _friendly(err) {
    const m = String((err && err.message) || err || '')
    if (m.includes('OPENCODE_NOT_FOUND') || m.includes('OpenCode')) {
      return 'OpenCode ochiq emas â€” ilovani ishga tushiring'
    }
    if (m.includes('VOICE_TIMEOUT')) return 'Ovoz xizmatiga ulanish kechikdi â€” yana urinib koâ€˜ring'
    if (m.includes('VOICE_BAD_RESPONSE')) return 'Ovoz xizmati javobi kutilmagan â€” yana urinib koâ€˜ring'
    if (m.includes('VOICE_SERVICE')) return 'Ovoz xizmati vaqtincha ishlamayapti'
    return 'Ovoz xizmatiga ulanmadi â€” yana urinib koâ€˜ring'
  }

  // -------------------------------------------------------------------------
  // Noutbukni asrash: boâ€˜sh ulanishni yopish, ovoz kontekstini uxlatish
  // -------------------------------------------------------------------------

  _scheduleIdleClose() {
    if (this.idleTimer) clearTimeout(this.idleTimer)
    this.idleTimer = setTimeout(() => {
      this.idleTimer = null
      if (this.pressing || this.speaking || this.disposed) return
      this._closeIdle()
    }, this.idleCloseMs)
    // Node testlarida jarayon osilib qolmasin (brauzerda bu funksiya yoâ€˜q).
    if (this.idleTimer && typeof this.idleTimer.unref === 'function') this.idleTimer.unref()
  }

  _closeIdle() {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer)
      this.idleTimer = null
    }
    if (this.pressing) {
      this._stopMic()
      this.pressing = false
      this.micError = false
    }
    if (this.speaking) this._stopPlayback()
    this.turnComplete = false
    this.discardTurn = false
    this.activityStarted = false
    this.sendQueue = []
    this.micPending = new Int16Array(0)

    const ws = this.ws
    this.ws = null
    this.setupDone = false
    if (ws) {
      try {
        ws.close()
      } catch {
        // allaqachon yopilgan
      }
    }

    const ctx = this.playCtx
    if (ctx && ctx.state === 'running') {
      try {
        const p = ctx.suspend()
        if (p && typeof p.catch === 'function') p.catch(() => {})
      } catch {
        // e'tiborsiz
      }
    }

    try {
      this.visi.idle()
    } catch {
      // e'tiborsiz
    }
    this.onActivity('idle')
  }

  /** Ekran qulflanganda yoki uyqu rejimiga oâ€˜tishda chaqiriladi. */
  pause() {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer)
      this.idleTimer = null
    }
    if (this.pressing) this.release()
    if (this.speaking) {
      this._recordTurn()
      this._stopPlayback()
    }
    this._closeIdle()
  }

  dispose() {
    this.disposed = true
    if (this.idleTimer) {
      clearTimeout(this.idleTimer)
      this.idleTimer = null
    }
    this.pressing = false
    this._stopMic()
    this._stopPlayback()
    if (this.ws) {
      try {
        this.ws.close()
      } catch {
        // e'tiborsiz
      }
      this.ws = null
    }
    this.setupDone = false
    this.sendQueue = []
  }
}
