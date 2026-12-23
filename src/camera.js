// Doim yoniq kamera: yuz ifodasini kamdan-kam, qo‘l harakatini tez-tez tahlil qiladi.
// Modellar xotirada bir marta yuklanadi; kamera o‘chirilsa resurslar qaytariladi.

import * as faceapi from '@vladmandic/face-api'

const DETECT_INTERVAL_MS = 1100
// Yuz uzoq ko‘rinmasa (masalan, foydalanuvchi kompyuterdan uzoqlashsa) kamroq tekshiramiz.
const NO_FACE_INTERVAL_MS = 4000
// Qo‘l harakati ko‘zga darhol ko‘rinishi kerak — shuning uchun tezroq, lekin yengil.
const DETECTOR_INPUT_SIZE = 224
const SCORE_THRESHOLD = 0.35

export function createCameraWatcher({ video, onResult, onStatus }) {
  let enabled = false
  let running = false
  let modelsState = 'idle' // idle | loading | ready | error
  let stream = null
  let timer = null
  let busy = false
  let consecutiveErrors = 0
  let framesWithoutFace = 0
  let disposed = false
  let startToken = 0
  let lastFaceAt = 0

  const setStatus = (s) => {
    try {
      onStatus && onStatus(s)
    } catch {
      // e'tiborsiz
    }
  }

  async function ensureModels() {
    if (modelsState === 'ready') return true
    if (modelsState === 'loading') {
      for (let i = 0; i < 300 && modelsState === 'loading' && !disposed; i++) {
        await new Promise((r) => setTimeout(r, 100))
      }
      return modelsState === 'ready'
    }
    modelsState = 'loading'
    try {
      await faceapi.nets.tinyFaceDetector.loadFromUri('/models')
      await faceapi.nets.faceExpressionNet.loadFromUri('/models')
      if (disposed) return false
      modelsState = 'ready'
      return true
    } catch (err) {
      modelsState = 'error'
      console.warn('[camera] yuz modellari yuklanmadi:', err && err.message ? err.message : err)
      return false
    }
  }


  function stopLoop() {
    if (timer) {
      clearTimeout(timer)
      timer = null
    }
  }

  function releaseStream() {
    if (stream) {
      try {
        stream.getTracks().forEach((t) => t.stop())
      } catch {
        // e'tiborsiz
      }
      stream = null
    }
    if (video) {
      try {
        video.pause()
      } catch {
        // e'tiborsiz
      }
      try {
        video.srcObject = null
      } catch {
        // e'tiborsiz
      }
    }
  }

  async function start() {
    enabled = true
    if (disposed || running) return
    const token = ++startToken
    const modelsOk = await ensureModels()
    if (!enabled || disposed || token !== startToken) return
    if (!modelsOk) return

    try {
      setStatus('starting')
      const s = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 320 },
          height: { ideal: 240 },
          frameRate: { ideal: 10, max: 15 },
          facingMode: 'user',
        },
        audio: false,
      })
      if (!enabled || disposed || token !== startToken) {
        s.getTracks().forEach((t) => t.stop())
        return
      }
      stream = s
      if (video) {
        video.srcObject = s
        video.muted = true
        video.playsInline = true
        await video.play().catch(() => {})
      }
      running = true
      consecutiveErrors = 0
      framesWithoutFace = 0
      lastFaceAt = 0
      setStatus('running')
      schedule(250)
    } catch (err) {
      stopLoop()
      releaseStream()
      running = false
      setStatus('unavailable')
      console.warn('[camera] kamera ochilmadi:', err && err.message ? err.message : err)
    }
  }

  function stop() {
    enabled = false
    startToken++
    running = false
    stopLoop()
    releaseStream()
    setStatus('off')
  }

  function schedule(delay) {
    stopLoop()
    if (!enabled || disposed) return
    timer = setTimeout(loop, delay)
  }

  async function loop() {
    timer = null
    if (!enabled || disposed || !running || busy) return
    if (!video || video.readyState < 2 || video.videoWidth === 0) {
      schedule(400)
      return
    }
    busy = true
    let delay = DETECT_INTERVAL_MS
    try {
      const now = Date.now()
      // --- Yuz: kamroq, batareya uchun ----------------------------------
      const faceInterval = framesWithoutFace >= 3 ? NO_FACE_INTERVAL_MS : DETECT_INTERVAL_MS
      if (now - lastFaceAt >= faceInterval) {
        lastFaceAt = now
        const options = new faceapi.TinyFaceDetectorOptions({
          inputSize: DETECTOR_INPUT_SIZE,
          scoreThreshold: SCORE_THRESHOLD,
        })
        const result = await faceapi.detectSingleFace(video, options).withFaceExpressions()
        if (!enabled || disposed) return
        consecutiveErrors = 0
        if (result) framesWithoutFace = 0
        else framesWithoutFace++
        onResult && onResult(result ? result.expressions : null)
        delay = faceInterval
      }
    } catch (err) {
      consecutiveErrors++
      console.warn('[camera] tahlil xatosi:', err && err.message ? err.message : err)
      if (consecutiveErrors === 3) setStatus('error')
      if (consecutiveErrors >= 6) {
        releaseStream()
        running = false
        if (enabled && !disposed) {
          setTimeout(() => {
            if (enabled && !disposed && !running) start()
          }, 3000)
        }
        return
      }
    } finally {
      busy = false
      if (enabled && !disposed && running) schedule(delay)
    }
  }

  function dispose() {
    disposed = true
    stop()
  }

  return {
    start,
    stop,
    dispose,
    get status() {
      return { enabled, running, modelsState }
    },
  }
}
