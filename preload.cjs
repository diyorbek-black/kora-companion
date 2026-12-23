const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('companion', {
  setInteractive: (value) => ipcRenderer.send('interactive', Boolean(value)),
  dragStart: (point) => ipcRenderer.send('drag:start', point),
  dragEnd: () => ipcRenderer.send('drag:end'),
  voiceSession: (payload) => ipcRenderer.invoke('voice:session', payload || {}),
  info: () => ipcRenderer.invoke('app:info'),
  openApp: (target) => ipcRenderer.invoke('control:open', { target: String(target || '') }),
  typeText: (text) => ipcRenderer.invoke('control:type', { text: String(text || '') }),
  pressKey: (key, modifiers = []) =>
    ipcRenderer.invoke('control:key', {
      key: String(key || ''),
      modifiers: Array.isArray(modifiers) ? modifiers : [],
    }),
  clickAt: (x, y, button = 'left') =>
    ipcRenderer.invoke('control:click', { x: Number(x), y: Number(y), button: String(button || 'left') }),
  deletePath: (payload) =>
    ipcRenderer.invoke('control:delete', {
      target: String((payload && payload.target) || ''),
      kind: String((payload && payload.kind) || 'file'),
    }),
  listElements: (query) => ipcRenderer.invoke('ui:list', { query: String(query || '') }),
  clickElement: (id) => ipcRenderer.invoke('ui:click', { id: Number(id) }),
  screenFrame: () => ipcRenderer.invoke('screen:frame'),
  brainRun: (text) => ipcRenderer.invoke('brain:run', { text: String(text || '') }),
  brainStatus: () => ipcRenderer.invoke('brain:status'),
  brainStop: () => ipcRenderer.invoke('brain:stop'),
  setControlEnabled: (value) => ipcRenderer.send('control:set-enabled', Boolean(value)),
  setLook: (value) => ipcRenderer.send('look:set', String(value || 'visi')),
  onPtt: (callback) => {
    const listener = (_event, phase) => callback(phase === 'down' ? 'down' : 'up')
    ipcRenderer.on('ptt', listener)
    return () => ipcRenderer.removeListener('ptt', listener)
  },
  onCameraEnabled: (callback) => {
    const listener = (_event, enabled) => callback(Boolean(enabled))
    ipcRenderer.on('camera:enabled', listener)
    return () => ipcRenderer.removeListener('camera:enabled', listener)
  },
  onControlEnabled: (callback) => {
    const listener = (_event, enabled) => callback(Boolean(enabled))
    ipcRenderer.on('control:enabled', listener)
    return () => ipcRenderer.removeListener('control:enabled', listener)
  },
  onLookChanged: (callback) => {
    const listener = (_event, look) => callback(String(look || 'visi'))
    ipcRenderer.on('look:changed', listener)
    return () => ipcRenderer.removeListener('look:changed', listener)
  },
  onPower: (callback) => {
    const onPause = (_event, reason) => callback('pause', reason)
    const onResume = () => callback('resume')
    ipcRenderer.on('system:pause', onPause)
    ipcRenderer.on('system:resume', onResume)
    return () => {
      ipcRenderer.removeListener('system:pause', onPause)
      ipcRenderer.removeListener('system:resume', onResume)
    }
  },
})