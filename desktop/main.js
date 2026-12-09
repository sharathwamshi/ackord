// Ackord desktop app. It opens your Ackord server in a native window and adds
// tray, native notifications, screen sharing, deep links, idle detection,
// start-on-login, global mute shortcut and auto-update.
const {
  app, BrowserWindow, Tray, Menu, shell, ipcMain, session, desktopCapturer, dialog,
  powerMonitor, globalShortcut, nativeImage,
} = require('electron')
const path = require('path')
const fs = require('fs')

const CONFIG = path.join(app.getPath('userData'), 'config.json')
let win = null
let tray = null
let quitting = false
let pendingDeepLink = null

function readConfig() {
  try { return JSON.parse(fs.readFileSync(CONFIG, 'utf8')) } catch { return {} }
}
function writeConfig(c) {
  fs.mkdirSync(path.dirname(CONFIG), { recursive: true })
  fs.writeFileSync(CONFIG, JSON.stringify(c, null, 2))
}
// Intranet addresses (IPs, single-word hosts, .local/.lan/...) default to http://
function normaliseServer(raw) {
  let u = String(raw || '').trim().replace(/\/+$/, '')
  if (!u || /^https?:\/\//i.test(u)) return u
  const host = u.split(/[/:]/)[0].toLowerCase()
  const internal = /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || !host.includes('.') || /\.(local|lan|intranet|internal|corp|home)$/.test(host)
  return (internal ? 'http://' : 'https://') + u
}

// Company default address, set in package.json -> "ackordServer". Used until someone changes it.
let PRESET = ''
try { PRESET = require('./package.json').ackordServer || '' } catch { /* ignore */ }
if (PRESET.includes('YOUR-')) PRESET = ''

const serverUrl = () => normaliseServer(readConfig().server || PRESET)

// Camera and microphone only work on HTTPS. On a plain-HTTP intranet server, tell Chromium
// to treat that one address as secure so meetings, calls and screen share still work.
// (Must run before the app is ready; changing the server restarts the app.)
{
  const srv = serverUrl()
  if (srv.startsWith('http://')) {
    const origin = new URL(srv).origin
    app.commandLine.appendSwitch('unsafely-treat-insecure-origin-as-secure', origin)
  }
}

// ---------- single instance + deep links (ackord://join/<code>) ----------
if (!app.requestSingleInstanceLock()) app.quit()
app.setAsDefaultProtocolClient('ackord')

function handleDeepLink(url) {
  if (!url || !url.startsWith('ackord://')) return
  const rest = url.replace('ackord://', '').replace(/^\/+/, '')
  const server = serverUrl()
  if (!win || !server) { pendingDeepLink = url; return }
  win.loadURL(`${server}/${rest}`)
  showWindow()
}
app.on('second-instance', (_e, argv) => {
  const link = argv.find((a) => a.startsWith('ackord://'))
  if (link) handleDeepLink(link)
  showWindow()
})
app.on('open-url', (e, url) => { e.preventDefault(); handleDeepLink(url) })

function showWindow() {
  if (!win) return
  if (win.isMinimized()) win.restore()
  win.show(); win.focus()
}

function loadApp() {
  const server = serverUrl()
  if (!server) { win.loadFile(path.join(__dirname, 'setup.html')); return }
  win.loadURL(`${server}/app`).catch(() => {
    win.loadFile(path.join(__dirname, 'setup.html'), { query: { error: 'Could not reach ' + server } })
  })
  if (pendingDeepLink) { const l = pendingDeepLink; pendingDeepLink = null; setTimeout(() => handleDeepLink(l), 1500) }
}

function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 820, minWidth: 380, minHeight: 560,
    title: 'Ackord', backgroundColor: '#F5F6FA', show: false,
    icon: path.join(__dirname, 'build', 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  })
  win.once('ready-to-show', () => win.show())
  win.on('close', (e) => {
    if (!quitting) { e.preventDefault(); win.hide() } // keep running in the tray
  })
  // open external links in the normal browser
  win.webContents.setWindowOpenHandler(({ url }) => {
    const server = serverUrl()
    if (server && url.startsWith(server) && url.includes('/api/files/')) return { action: 'allow' }
    shell.openExternal(url)
    return { action: 'deny' }
  })
  loadApp()
}

// ---------- camera / mic / screen share ----------
function setupPermissions() {
  const ses = session.defaultSession
  ses.setPermissionRequestHandler((wc, permission, cb) => {
    const allowed = ['media', 'notifications', 'clipboard-sanitized-write', 'clipboard-read', 'fullscreen', 'display-capture']
    cb(allowed.includes(permission))
  })
  ses.setDisplayMediaRequestHandler(async (_req, callback) => {
    try {
      const sources = await desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 0, height: 0 } })
      const list = sources.slice(0, 12)
      const { response } = await dialog.showMessageBox(win, {
        type: 'question', title: 'Share your screen', message: 'What do you want to share?',
        buttons: [...list.map((s) => (s.id.startsWith('screen') ? `🖥  ${s.name}` : `🗔  ${s.name}`)), 'Cancel'],
        cancelId: list.length, noLink: true,
      })
      if (response >= list.length) return callback({})
      callback({ video: list[response], audio: process.platform === 'win32' ? 'loopback' : undefined })
    } catch { callback({}) }
  }, { useSystemPicker: true })
}

// ---------- tray ----------
function buildTray() {
  const img = nativeImage.createFromPath(path.join(__dirname, 'build', 'tray.png'))
  tray = new Tray(img.isEmpty() ? nativeImage.createEmpty() : img)
  tray.setToolTip('Ackord')
  const cfg = readConfig()
  const menu = Menu.buildFromTemplate([
    { label: 'Open Ackord', click: showWindow },
    { type: 'separator' },
    {
      label: 'Start Ackord when I sign in', type: 'checkbox', checked: app.getLoginItemSettings().openAtLogin,
      click: (i) => app.setLoginItemSettings({ openAtLogin: i.checked, openAsHidden: true }),
    },
    { label: `Server: ${serverUrl() || 'not set'}`, enabled: false },
    { label: 'Change server…', click: () => { writeConfig({ ...readConfig(), server: '' }); win.loadFile(path.join(__dirname, 'setup.html')); showWindow() } },
    { label: 'Reload', click: () => win && win.reload() },
    { type: 'separator' },
    { label: 'Quit Ackord', click: () => { quitting = true; app.quit() } },
  ])
  tray.setContextMenu(menu)
  tray.on('click', showWindow)
}

// ---------- IPC from the web app ----------
ipcMain.handle('ackord:set-server', (_e, url) => {
  const u = normaliseServer(url)
  writeConfig({ ...readConfig(), server: u })
  // restart so the camera/microphone setting for HTTP intranet servers applies
  app.relaunch()
  quitting = true
  app.exit(0)
  return true
})
ipcMain.on('ackord:badge', (_e, count) => {
  const n = Number(count) || 0
  if (process.platform === 'darwin' || process.platform === 'linux') app.setBadgeCount(n)
  if (process.platform === 'win32' && win) {
    if (n > 0) {
      const dot = nativeImage.createFromDataURL('data:image/svg+xml;base64,' + Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><circle cx="8" cy="8" r="8" fill="#DC2626"/><text x="8" y="12" font-size="10" text-anchor="middle" fill="#fff" font-family="Arial" font-weight="bold">${n > 9 ? '9+' : n}</text></svg>`).toString('base64'))
      win.setOverlayIcon(dot, `${n} unread`)
    } else win.setOverlayIcon(null, '')
  }
  if (tray) tray.setToolTip(n ? `Ackord — ${n} unread` : 'Ackord')
})
ipcMain.on('ackord:flash', () => { if (win && !win.isFocused()) win.flashFrame(true) })

// ---------- auto update ----------
function setupUpdates() {
  try {
    const { autoUpdater } = require('electron-updater')
    autoUpdater.autoDownload = true
    autoUpdater.on('update-downloaded', async () => {
      const { response } = await dialog.showMessageBox(win, {
        type: 'info', buttons: ['Restart now', 'Later'], title: 'Update ready',
        message: 'A new version of Ackord is ready. Restart to update?',
      })
      if (response === 0) { quitting = true; autoUpdater.quitAndInstall() }
    })
    autoUpdater.checkForUpdates().catch(() => {})
    setInterval(() => autoUpdater.checkForUpdates().catch(() => {}), 6 * 60 * 60 * 1000)
  } catch { /* updater not configured */ }
}

app.whenReady().then(() => {
  if (process.platform === 'win32') app.setAppUserModelId('com.acknowledgerfirst.ackord')
  setupPermissions()
  createWindow()
  buildTray()
  setupUpdates()

  // idle detection -> Away
  let away = false
  setInterval(() => {
    const idle = powerMonitor.getSystemIdleTime() >= 600
    if (idle !== away && win) { away = idle; win.webContents.send('ackord:idle', idle) }
  }, 15000)
  powerMonitor.on('lock-screen', () => win && win.webContents.send('ackord:idle', true))
  powerMonitor.on('unlock-screen', () => win && win.webContents.send('ackord:idle', false))

  // global shortcuts during calls
  globalShortcut.register('CommandOrControl+Shift+M', () => win && win.webContents.send('ackord:toggle', 'microphone'))
  globalShortcut.register('CommandOrControl+Shift+O', () => win && win.webContents.send('ackord:toggle', 'camera'))

  const link = process.argv.find((a) => a.startsWith('ackord://'))
  if (link) pendingDeepLink = link
})

app.on('before-quit', () => { quitting = true })
app.on('will-quit', () => globalShortcut.unregisterAll())
app.on('activate', showWindow)
app.on('window-all-closed', () => { if (process.platform !== 'darwin' && quitting) app.quit() })
