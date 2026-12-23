// Yuz ifodasini visi-react kayfiyatlariga aylantirish (faqat sof mantiq — test qilinadi).

export const EXPRESSION_TO_FEELING = {
  happy: 'delighted',
  sad: 'deflated',
  angry: 'docile',
  fearful: 'unsure',
  disgusted: 'unsure',
  surprised: 'startled',
  neutral: 'calm',
}

export const MOOD_LABELS = {
  neutral: 'xotirjam',
  calm: 'xotirjam',
  warm: 'iliq',
  curious: 'qiziquvchan',
  unsure: 'xavotirli',
  delighted: 'xursand',
  startled: 'hayratda',
  angry: 'jahli chiqqan',
  deflated: 'tushkun',
  docile: 'yumshoq',
  disdainful: 'mensimaydigan',
}

/**
 * face-api ifoda ehtimollari ichidan eng ishonchlisini tanlaydi.
 * @param {Record<string, number> | null | undefined} expressions
 * @param {number} minConfidence
 */
export function pickExpression(expressions, minConfidence = 0.4) {
  if (!expressions || typeof expressions !== 'object') return null
  let best = null
  let bestP = -1
  for (const key of Object.keys(EXPRESSION_TO_FEELING)) {
    const p = Number(expressions[key])
    if (Number.isFinite(p) && p > bestP) {
      bestP = p
      best = key
    }
  }
  if (best === null || bestP < minConfidence) return null
  return {
    expression: best,
    probability: bestP,
    feeling: EXPRESSION_TO_FEELING[best],
  }
}

/**
 * Bir nechta kadr bo‘yicha barqaror kayfiyatni aniqlaydi.
 * `current` — tasdiqlangan visi hissi nomi (yoki 'neutral').
 */
export class MoodTracker {
  constructor({ minConfidence = 0.45, stableFrames = 2, faceLostFrames = 4 } = {}) {
    this.minConfidence = minConfidence
    this.stableFrames = Math.max(1, stableFrames)
    this.faceLostFrames = Math.max(1, faceLostFrames)
    this.current = 'neutral'
    this.confirmedExpression = null
    this.pendingExpression = null
    this.streak = 0
    this.misses = 0
    this.lastDetection = null
  }

  /** @param {Record<string, number> | null} expressions null = yuz topilmadi */
  update(expressions) {
    if (!expressions) {
      this.pendingExpression = null
      this.streak = 0
      this.misses++
      if (this.misses >= this.faceLostFrames && this.current !== 'neutral') {
        this.current = 'neutral'
        this.confirmedExpression = null
        return { feeling: null, changed: true, reason: 'no-face' }
      }
      return { feeling: this.current, changed: false }
    }

    this.misses = 0
    this.lastDetection = expressions
    const picked = pickExpression(expressions, this.minConfidence)
    if (!picked) {
      this.pendingExpression = null
      this.streak = 0
      return { feeling: this.current, changed: false }
    }

    if (this.pendingExpression === picked.expression) this.streak++
    else {
      this.pendingExpression = picked.expression
      this.streak = 1
    }

    if (this.streak >= this.stableFrames && this.current !== picked.feeling) {
      this.current = picked.feeling
      this.confirmedExpression = picked.expression
      return {
        feeling: picked.feeling,
        changed: true,
        expression: picked.expression,
        probability: picked.probability,
      }
    }
    return { feeling: this.current, changed: false, expression: picked.expression, probability: picked.probability }
  }

  /** Kayfiyatni neytralga qaytaradi (masalan, ekran qulflanganda). */
  reset() {
    this.current = 'neutral'
    this.confirmedExpression = null
    this.pendingExpression = null
    this.streak = 0
    this.misses = 0
  }
}
