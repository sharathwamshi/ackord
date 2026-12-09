export function parseDate(s) {
  if (!s) return null
  return new Date(s)
}

export function timeShort(s) {
  const d = parseDate(s)
  if (!d) return ''
  const now = new Date()
  const sameDay = d.toDateString() === now.toDateString()
  const y = new Date(now); y.setDate(now.getDate() - 1)
  if (sameDay) return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  if (d.toDateString() === y.toDateString()) return 'Yesterday'
  if (now - d < 6 * 864e5) return d.toLocaleDateString([], { weekday: 'short' })
  return d.toLocaleDateString([], { day: 'numeric', month: 'short' })
}

export function timeFull(s) {
  const d = parseDate(s)
  if (!d) return ''
  return d.toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
}

export function dayLabel(s) {
  const d = parseDate(s)
  const now = new Date()
  if (d.toDateString() === now.toDateString()) return 'Today'
  const y = new Date(now); y.setDate(now.getDate() - 1)
  if (d.toDateString() === y.toDateString()) return 'Yesterday'
  return d.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })
}

export function bytes(n) {
  if (!n) return '0 B'
  const u = ['B', 'KB', 'MB', 'GB']
  let i = 0
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i++ }
  return `${n.toFixed(i ? 1 : 0)} ${u[i]}`
}

export function initials(name = '') {
  const p = name.trim().split(/\s+/)
  return ((p[0] || '')[0] || '').toUpperCase() + ((p[1] || '')[0] || '').toUpperCase()
}

export const PRESENCE = {
  available: { label: 'Available', color: '#16A34A' },
  busy: { label: 'Busy', color: '#DC2626' },
  dnd: { label: 'Do not disturb', color: '#DC2626' },
  brb: { label: 'Be right back', color: '#F59E0B' },
  away: { label: 'Away', color: '#F59E0B' },
  offline: { label: 'Offline', color: '#94A3B8' },
}

// local datetime-input value -> UTC ISO (no Z, server treats as UTC)
export function localToUtcIso(dateStr, timeStr) {
  const d = new Date(`${dateStr}T${timeStr}`)
  return d.toISOString().replace('Z', '')
}

export function toDateInput(d) {
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}
export function toTimeInput(d) {
  const p = (n) => String(n).padStart(2, '0')
  return `${p(d.getHours())}:${p(d.getMinutes())}`
}

export function fileKind(mime = '', name = '') {
  const n = name.toLowerCase()
  if (mime.startsWith('image/')) return 'image'
  if (mime.startsWith('video/')) return 'video'
  if (mime === 'application/pdf' || n.endsWith('.pdf')) return 'pdf'
  if (/\.(docx?|odt|rtf)$/.test(n)) return 'doc'
  if (/\.(xlsx?|csv|ods)$/.test(n)) return 'sheet'
  if (/\.(pptx?|odp)$/.test(n)) return 'slides'
  if (/\.(zip|rar|7z|gz)$/.test(n)) return 'zip'
  return 'file'
}

export function notifySystem(title, body, onClick) {
  try {
    if (document.hasFocus()) return
    if (!('Notification' in window) || Notification.permission !== 'granted') return
    const n = new Notification(title, { body, icon: '/logo-mark.png', silent: false })
    n.onclick = () => { window.focus(); onClick && onClick(); n.close() }
  } catch { /* ignore */ }
}

// Copy text to the clipboard. navigator.clipboard only exists on HTTPS/localhost,
// so on a plain-HTTP intranet fall back to a hidden textarea + execCommand('copy').
export async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true }
  } catch { /* fall back */ }
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.style.position = 'fixed'; ta.style.top = '-1000px'; ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select(); ta.setSelectionRange(0, text.length)
    const ok = document.execCommand('copy')
    document.body.removeChild(ta)
    return ok
  } catch { return false }
}
