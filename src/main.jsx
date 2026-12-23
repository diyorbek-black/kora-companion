import React, { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Visi, createVisi } from 'visi-react'
import { VoiceClient } from './voice.js'
import { createCameraWatcher } from './camera.js'
import { MoodTracker } from './mood.js'
import { createBrainExecutor } from './brain/executor.js'
import { createFrameSampler } from './brain/screen.js'

const ACTIVITY_TEXT = {
  listening: 'Tinglayapman... (Ctrl+Space bosib turing)',
  thinking: "O'ylayapman...",
  speaking: 'Gapiryapman...',
}

const LOOK_SRC = {
  calm: '/looks/calm.webp',
  salomlashuv: '/looks/salomlashuv.webp',
}

const LOOK_LABEL = {
  calm: 'Tinch',
  salomlashuv: 'Salomlashuv',
}

function trimCaption(text, max = 84) {
  const flat = String(text || '')
    .replace(/\s+/g, ' ')
    .trim()
  if (flat.length <= max) return flat
  return '...' + flat.slice(flat.length - max + 1)
}

function App() {
  const visiRef = useRef(null)
  if (!visiRef.current) {
    visiRef.current = createVisi({
      figure: 'visitor',
      restingMood: 'neutral',
      spikiness: 0.4,
    })
  }
  const visi = visiRef.current

  const avatarRef = useRef(null)
  const videoRef = useRef(null)
  const voiceRef = useRef(null)
  const cameraRef = useRef(null)
  const brainRef = useRef(null)
  const samplerRef = useRef(null)
  const moodTrackerRef = useRef(null)
  const cameraStatusRef = useRef({ value: 'off' })
  const activityRef = useRef('idle')
  const controlEnabledRef = useRef(true)

  const [activity, setActivity] = useState('idle')
  const [userText, setUserText] = useState('')
  const [modelText, setModelText] = useState('')
  const [errorText, setErrorText] = useState('')
  const [mood, setMood] = useState('neutral')
  const [look, setLook] = useState('visi')
  const [controlEnabled, setControlEnabled] = useState(true)
  const [controlNote, setControlNote] = useState('')

  const setActivitySafe = (next) => {
    activityRef.current = next
    setActivity(next)
  }

  // --- Yagona miya: Gemini Live + Freefall tuzilmasi ----------------------
  useEffect(() => {
    const moodTracker = new MoodTracker({ minConfidence: 0.45, stableFrames: 2, faceLostFrames: 4 })
    moodTrackerRef.current = moodTracker
    const camStatus = { value: 'off' }
    cameraStatusRef.current = camStatus

    let errorTimer = 0
    let noteTimer = 0
    const showError = (message) => {
      if (!message) return
      setErrorText(message)
      if (errorTimer) clearTimeout(errorTimer)
      errorTimer = setTimeout(() => setErrorText(''), 4800)
    }
    const showNote = (message) => {
      setControlNote(message || '')
      if (noteTimer) clearTimeout(noteTimer)
      if (message) noteTimer = setTimeout(() => setControlNote(''), 4500)
    }

    const handleInputText = (text) => {
      setUserText(text)
      if (!controlEnabledRef.current) return
      // Ctrl+Space bosib turilganda Gemini Live transkripti shu yerdan keladi.
      // Wake word yo'q: "cora" deb eshitilsa ham buyruq bajariladi.
      brain.execute(text)
    }

    const brain = createBrainExecutor({
      companion: window.companion,
      onNote: showNote,
      homeDir: window.__KORA_HOME__ || '',
      debounceMs: 220,
    })
    brainRef.current = brain

    const voice = new VoiceClient({
      visi,
      onActivity: (next) => setActivitySafe(next),
      onInputText: handleInputText,
      onOutputText: (text) => setModelText(text),
      onError: showError,
      onToolCall: async (name, args) => {
        if (!controlEnabledRef.current) return { ok: false, error: 'Boshqarish rejimi oâ€˜chiq' }
        return brain.runTool(name, args)
      },
    })
    voiceRef.current = voice

    const camera = createCameraWatcher({
      video: videoRef.current,
      onResult: (expressions) => {
        const res = moodTracker.update(expressions)
        if (res.changed) {
          try {
            if (res.feeling) visi.feel(res.feeling, { over: 0.7 })
            else visi.feel(null, { over: 0.9 })
          } catch {
            // e'tiborsiz
          }
          setMood(moodTracker.current)
        }
      },
      onStatus: (s) => {
        camStatus.value = s
      },
    })
    cameraRef.current = camera

    // Kadrlar faqat Ctrl+Space bosib turilgan paytda Gemini Live ga yuboriladi (~1 fps).
    const sampler = createFrameSampler({
      video: videoRef.current,
      intervalMs: 1100,
      onFrame: (b64) => {
        if (voice.pressing && voice.connected) voice.sendFrame(b64)
      },
    })
    samplerRef.current = sampler
    const frameTimer = setInterval(() => {
      if (voice.pressing && camStatus.value === 'on') sampler.capture()
    }, 1100)

    const offPtt = window.companion.onPtt((phase) => {
      if (phase === 'down') {
        brain.reset()
        sampler.reset()
        voice.press()
      } else {
        voice.release()
      }
    })

    const offCam = window.companion.onCameraEnabled((enabled) => {
      if (enabled) camera.start()
      else camera.stop()
    })

    const offControl = window.companion.onControlEnabled((enabled) => {
      controlEnabledRef.current = Boolean(enabled)
      setControlEnabled(Boolean(enabled))
      showNote(Boolean(enabled) ? 'Boshqarish rejimi yoqildi' : "Boshqarish rejimi o'chirildi")
    })

    const offLook = window.companion.onLookChanged((next) => {
      setLook(typeof next === 'string' ? next : 'visi')
    })

    const offPower = window.companion.onPower((phase) => {
      if (phase === 'pause') {
        camera.stop()
        voice.pause()
        brain.reset()
        moodTracker.reset()
        setMood('neutral')
        try {
          visi.feel(null, { over: 0.9 })
        } catch {
          // e'tiborsiz
        }
      } else if (phase === 'resume') {
        window.companion
          .info()
          .then((info) => {
            if (info && info.cameraEnabled && !info.e2eNoCamera) camera.start()
          })
          .catch(() => {})
      }
    })

    window.companion
      .info()
      .then((info) => {
        if (info && info.cameraEnabled && !info.e2eNoCamera) camera.start()
        if (info && typeof info.look === 'string') setLook(info.look)
        if (info) {
          controlEnabledRef.current = info.controlEnabled !== false
          setControlEnabled(controlEnabledRef.current)
        }
      })
      .catch(() => {})

    window.__koraCompanion = {
      state: () => ({
        activity: activityRef.current,
        visiActivity: visi.state.activity,
        visiFeeling: visi.state.feeling,
        mood: moodTracker.current,
        camera: cameraStatusRef.current.value,
        speaking: voice.speaking,
        listening: voice.pressing,
        ptt: voice.pressing,
        connected: voice.connected,
        wsState: voice.wsState,
        userText: voice.userTranscript,
        modelText: voice.outputTranscript,
        error: errorText,
        controlEnabled: controlEnabledRef.current,
        look,
        model: voice.model,
      }),
      voice,
      camera,
      brain,
      visi,
      moodTracker,
      setCamera: (enabled) => {
        if (enabled) camera.start()
        else camera.stop()
      },
    }

    return () => {
      if (errorTimer) clearTimeout(errorTimer)
      if (noteTimer) clearTimeout(noteTimer)
      clearInterval(frameTimer)
      offPtt()
      offCam()
      offControl()
      offLook()
      offPower()
      sampler.dispose()
      brain.dispose()
      camera.dispose()
      voice.dispose()
    }
  }, [visi])

  // --- Sudrab ko'chirish --------------------------------------------------
  useEffect(() => {
    const avatar = avatarRef.current
    if (!avatar) return
    let interactiveNow = false
    let dragging = false
    const setInteractive = (value) => {
      if (value === interactiveNow) return
      interactiveNow = value
      window.companion.setInteractive(value)
    }
    const isOverAvatar = (x, y) => {
      const r = avatar.getBoundingClientRect()
      if (r.width <= 0 || r.height <= 0) return false
      const dx = (x - (r.left + r.width / 2)) / (r.width * 0.44)
      const dy = (y - (r.top + r.height / 2)) / (r.height * 0.47)
      return dx * dx + dy * dy <= 1
    }
    const onMove = (e) => {
      if (dragging) return
      if (!Number.isFinite(e.clientX) || !Number.isFinite(e.clientY)) return
      setInteractive(isOverAvatar(e.clientX, e.clientY))
    }
    const onLeave = () => {
      if (!dragging) setInteractive(false)
    }
    const onDown = (e) => {
      if (e.button !== 0 || !isOverAvatar(e.clientX, e.clientY)) return
      dragging = true
      avatar.classList.add('dragging')
      setInteractive(true)
      try {
        avatar.setPointerCapture(e.pointerId)
      } catch {
        // e'tiborsiz
      }
      window.companion.dragStart({ screenX: e.screenX, screenY: e.screenY })
      e.preventDefault()
    }
    const finishDrag = (e) => {
      if (!dragging) return
      dragging = false
      avatar.classList.remove('dragging')
      try {
        if (e && e.pointerId !== undefined) avatar.releasePointerCapture(e.pointerId)
      } catch {
        // e'tiborsiz
      }
      window.companion.dragEnd()
    }
    window.addEventListener('mousemove', onMove, true)
    window.addEventListener('pointerdown', onDown, true)
    window.addEventListener('pointerup', finishDrag, true)
    window.addEventListener('pointercancel', finishDrag, true)
    document.documentElement.addEventListener('mouseleave', onLeave)
    return () => {
      window.removeEventListener('mousemove', onMove, true)
      window.removeEventListener('pointerdown', onDown, true)
      window.removeEventListener('pointerup', finishDrag, true)
      window.removeEventListener('pointercancel', finishDrag, true)
      document.documentElement.removeEventListener('mouseleave', onLeave)
      if (dragging) window.companion.setInteractive(false)
    }
  }, [])

  let caption = ''
  let isError = false
  if (errorText) {
    caption = errorText
    isError = true
  } else if (controlNote) {
    caption = controlNote
  } else if (activity === 'speaking') {
    caption = modelText ? trimCaption(modelText) : ACTIVITY_TEXT.speaking
  } else if (activity === 'thinking') {
    caption = ACTIVITY_TEXT.thinking
  } else if (activity === 'listening') {
    caption = userText ? trimCaption(userText) : ACTIVITY_TEXT.listening
  }
  const visible = Boolean(caption)
  const lookSrc = LOOK_SRC[look]
  const isImageLook = Boolean(lookSrc)

  return (
    <div id="stage" data-activity={activity} data-mood={mood} data-look={look}>
      <div
        id="avatar"
        ref={avatarRef}
        className={isImageLook ? 'image-look' : 'visi-look'}
      >
        {isImageLook ? (
          <img id="look-image" src={lookSrc} alt={LOOK_LABEL[look] || look} draggable="false" />
        ) : (
          <Visi visi={visi} framing="bust" label="Kora" />
        )}
      </div>
      <div id="control-pill" className={controlEnabled ? 'on' : 'off'} title="Boshqarish rejimi">
        {controlEnabled ? 'Kora: YOQIQ' : "Kora: o'chiq"}
      </div>
      <div id="caption" className={(visible ? 'visible ' : '') + (isError ? 'error' : '')} aria-live="polite">
        {caption}
      </div>
      <video
        ref={videoRef}
        muted
        playsInline
        aria-hidden="true"
        style={{ position: 'fixed', left: 0, top: 0, width: 2, height: 2, opacity: 0, pointerEvents: 'none' }}
      />
    </div>
  )
}

createRoot(document.getElementById('root')).render(<App />)
