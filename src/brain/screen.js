// Kamera kadrini Gemini Live ga yuborish uchun kichik surat olish qismi.
// Kadr faqat Ctrl+Space bosib turilgan paytda olinadi — batareya va maxfiylik uchun.

export function dataUrlToBase64(dataUrl) {
  const s = String(dataUrl || '')
  const comma = s.indexOf(',')
  return comma >= 0 ? s.slice(comma + 1) : s
}

export function createFrameSampler({ video, intervalMs = 1100, maxWidth = 640, quality = 0.55, onFrame }) {
  let canvas = null
  let ctx = null
  let lastAt = 0
  let disposed = false

  function capture(now = Date.now()) {
    if (disposed || !video || video.readyState < 2 || !video.videoWidth) return false
    if (Number(now) - lastAt < intervalMs) return false
    lastAt = Number(now)
    try {
      if (!canvas || !ctx) {
        canvas = document.createElement('canvas')
        ctx = canvas.getContext('2d')
      }
      if (!ctx) return false
      const scale = Math.min(1, maxWidth / Math.max(1, video.videoWidth))
      canvas.width = Math.max(1, Math.round(video.videoWidth * scale))
      canvas.height = Math.max(1, Math.round(video.videoHeight * scale))
      // Kamera old tomonda ko‘rinadi — oynadagi kabi aks ettiramiz.
      ctx.save()
      ctx.translate(canvas.width, 0)
      ctx.scale(-1, 1)
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
      ctx.restore()
      const data = canvas.toDataURL('image/jpeg', quality)
      if (onFrame) onFrame(dataUrlToBase64(data))
      return true
    } catch {
      return false
    }
  }

  return {
    capture,
    reset() {
      lastAt = 0
    },
    dispose() {
      disposed = true
      canvas = null
      ctx = null
    },
  }
}
