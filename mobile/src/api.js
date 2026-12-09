import AsyncStorage from '@react-native-async-storage/async-storage'

let server = ''
let token = ''

export async function loadSaved() {
  server = (await AsyncStorage.getItem('ackord.server')) || ''
  token = (await AsyncStorage.getItem('ackord.token')) || ''
  return { server, token }
}
export const getServer = () => server
export const getToken = () => token
// Intranet addresses (IPs, single-word hosts, .local/.lan/.intranet/.internal) default to http://
export function normaliseServer(s) {
  let u = (s || '').trim().replace(/\/+$/, '')
  if (!u || /^https?:\/\//i.test(u)) return u
  const host = u.split(/[/:]/)[0].toLowerCase()
  const internal = /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || !host.includes('.') || /\.(local|lan|intranet|internal|corp|home)$/.test(host)
  return (internal ? 'http://' : 'https://') + u
}

export async function setServer(s) {
  const u = normaliseServer(s)
  server = u
  await AsyncStorage.setItem('ackord.server', u)
  return u
}
export async function setToken(t) {
  token = t || ''
  if (t) await AsyncStorage.setItem('ackord.token', t)
  else await AsyncStorage.removeItem('ackord.token')
}

export async function api(path, { method = 'GET', body, form } = {}) {
  const headers = {}
  if (token) headers.Authorization = `Bearer ${token}`
  let payload
  if (form) payload = form
  else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body) }
  let res
  try { res = await fetch(server + path, { method, headers, body: payload }) } catch {
    throw new Error('Can’t reach the server. Check your internet connection.')
  }
  let data = null
  try { data = await res.json() } catch { /* ignore */ }
  if (!res.ok) {
    const e = new Error((data && data.error) || 'Something went wrong. Please try again.')
    e.status = res.status
    throw e
  }
  return data
}
export const get = (p) => api(p)
export const post = (p, body) => api(p, { method: 'POST', body: body || {} })
export const patch = (p, body) => api(p, { method: 'PATCH', body })

export const fileUrl = (id) => `${server}/api/files/${id}?inline=1&t=${encodeURIComponent(token)}`

export async function upload(asset, target) {
  const fd = new FormData()
  fd.append('file', { uri: asset.uri, name: asset.name || asset.fileName || 'file', type: asset.mimeType || 'application/octet-stream' })
  if (target.channel_id) fd.append('channel_id', String(target.channel_id))
  if (target.conversation_id) fd.append('conversation_id', String(target.conversation_id))
  return api('/api/files', { method: 'POST', form: fd })
}
