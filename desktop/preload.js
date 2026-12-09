const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('ackordDesktop', {
  isDesktop: true,
  setServer: (url) => ipcRenderer.invoke('ackord:set-server', url),
  setBadge: (n) => ipcRenderer.send('ackord:badge', n),
  flash: () => ipcRenderer.send('ackord:flash'),
  onIdle: (fn) => ipcRenderer.on('ackord:idle', (_e, idle) => fn(idle)),
})

// Ctrl+Shift+M / Ctrl+Shift+O toggle the mic / camera buttons in a meeting
ipcRenderer.on('ackord:toggle', (_e, source) => {
  const btn = document.querySelector(`.lk-control-bar button[data-lk-source="${source}"]`)
  if (btn) btn.click()
})
