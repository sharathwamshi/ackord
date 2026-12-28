// Small API client. The web app is served by the same server as the API,
// so requests go to the same origin. VITE_API_URL can override it.
export const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '')

const KEY = 'ackord.token'
export const getToken = () => {
  try { return localStorage.getItem(KEY) } catch { return null }
}
export const setToken = (t) => {
  try { t ? localStorage.setItem(KEY, t) : localStorage.removeItem(KEY) } catch { /* ignore */ }
}

export class ApiError extends Error {
  constructor(message, status) { super(message); this.status = status }
}

export async function api(path, { method = 'GET', body, form } = {}) {
  const headers = {}
  const token = getToken()
  if (token) headers.Authorization = `Bearer ${token}`
  let payload
  if (form) payload = form
  else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body) }
  let res
  try {
    res = await fetch(API_BASE + path, { method, headers, body: payload })
  } catch {
    throw new ApiError('Can’t reach the server. Check your connection.', 0)
  }
  let data = null
  try { data = await res.json() } catch { /* non-json */ }
  if (!res.ok) {
    if (res.status === 401 && token) { setToken(null); window.dispatchEvent(new Event('ackord:logout')) }
    throw new ApiError((data && data.error) || 'Something went wrong. Please try again.', res.status)
  }
  return data
}

export const get = (p) => api(p)
export const post = (p, body) => api(p, { method: 'POST', body: body || {} })
export const patch = (p, body) => api(p, { method: 'PATCH', body })
export const del = (p) => api(p, { method: 'DELETE' })

export function fileUrl(id, inline = false) {
  return `${API_BASE}/api/files/${id}?t=${encodeURIComponent(getToken() || '')}${inline ? '&inline=1' : ''}`
}

export async function downloadFile(id, filename) {
  const token = getToken()
  let response
  try {
    response = await fetch(`${API_BASE}/api/files/${id}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
  } catch {
    throw new ApiError('Can’t reach the server. Check your connection.', 0)
  }
  if (!response.ok) {
    let data = null
    try { data = await response.json() } catch { /* non-json response */ }
    if (response.status === 401 && token) {
      setToken(null)
      window.dispatchEvent(new Event('ackord:logout'))
    }
    throw new ApiError((data && data.error) || 'Download failed. Please try again.', response.status)
  }
  const url = URL.createObjectURL(await response.blob())
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function uploadFile(file, target, onProgress) {
  return new Promise((resolve, reject) => {
    const fd = new FormData()
    fd.append('file', file)
    if (target.channel_id) fd.append('channel_id', target.channel_id)
    if (target.conversation_id) fd.append('conversation_id', target.conversation_id)
    const xhr = new XMLHttpRequest()
    xhr.open('POST', API_BASE + '/api/files')
    xhr.setRequestHeader('Authorization', `Bearer ${getToken()}`)
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress && onProgress(Math.round((e.loaded / e.total) * 100))
    xhr.onload = () => {
      let d = null
      try { d = JSON.parse(xhr.responseText) } catch { /* ignore */ }
      xhr.status < 300 ? resolve(d) : reject(new ApiError((d && d.error) || 'Upload failed.', xhr.status))
    }
    xhr.onerror = () => reject(new ApiError('Upload failed. Check your connection.', 0))
    xhr.send(fd)
  })
}
