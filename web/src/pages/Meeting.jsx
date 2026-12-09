import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { LiveKitRoom, PreJoin, VideoConference, RoomAudioRenderer } from '@livekit/components-react'
import '@livekit/components-styles'
import { Copy, ArrowLeft, Users } from 'lucide-react'
import { get, getToken, post } from '../api'
import { useApp } from '../store'
import { Logo } from './Auth'
import { Field, Spinner } from '../components/ui'
import { copyText } from '../util'

function Room({ url, token, title, joinUrl, onLeave, defaultVideo, name, onCopy }) {
  const [choices, setChoices] = useState(null)
  if (!choices) {
    return (
      <div className="prejoin" data-lk-theme="default">
        <div className="prejoin-card">
          <h2>{title}</h2>
          <p className="muted">Check your camera and microphone, then join.</p>
          <PreJoin defaults={{ username: name, videoEnabled: defaultVideo, audioEnabled: true }} onSubmit={setChoices}
            joinLabel="Join now" micLabel="Microphone" camLabel="Camera" userLabel="Your name" persistUserChoices />
          <button className="btn ghost" onClick={onLeave}><ArrowLeft size={16} /> Back</button>
        </div>
      </div>
    )
  }
  return (
    <div className="meeting-wrap" data-lk-theme="default">
      <div className="meeting-bar">
        <div className="row gap"><Logo size={22} dark /><b>{title}</b></div>
        {joinUrl && <button className="btn sm dark" onClick={onCopy}><Copy size={14} /> Copy invite link</button>}
      </div>
      <LiveKitRoom serverUrl={url} token={token} connect video={choices.videoEnabled} audio={choices.audioEnabled}
        options={{ adaptiveStream: true, dynacast: true, videoCaptureDefaults: { deviceId: choices.videoDeviceId || undefined }, audioCaptureDefaults: { deviceId: choices.audioDeviceId || undefined } }}
        onDisconnected={onLeave} style={{ height: 'calc(100% - 52px)' }}>
        <VideoConference />
        <RoomAudioRenderer />
      </LiveKitRoom>
    </div>
  )
}

export default function Meeting() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const nav = useNavigate()
  const { user, toast } = useApp()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    post(`/api/meetings/${id}/join`).then(setData).catch((e) => setError(e.message))
  }, [id])
  const leave = () => {
    const m = data && data.meeting
    if (m && m.conversation_id && !m.channel_id) nav(`/app/chat/${m.conversation_id}`)
    else if (m && m.channel_id) nav(`/app/teams/c/${m.channel_id}`)
    else nav('/app/calendar')
  }
  if (error) return <div className="center-page"><div className="card"><h3>Can't join</h3><p className="muted">{error}</p><button className="btn primary" onClick={() => nav(-1)}>Go back</button></div></div>
  if (!data) return <Spinner label="Connecting…" />
  return (
    <div className="meeting-page">
      <Room url={data.url} token={data.token} title={data.meeting.title} joinUrl={data.meeting.join_url} name={user.name}
        defaultVideo={params.get('video') !== '0'} onLeave={leave}
        onCopy={() => { copyText(data.meeting.join_url).then((ok) => toast(ok ? 'Invite link copied. Anyone with it can ask to join.' : 'Couldn\u2019t copy automatically \u2014 select the text and press Ctrl+C.', ok ? 'info' : 'error')) }} />
    </div>
  )
}

export function GuestJoin() {
  const { code } = useParams()
  const nav = useNavigate()
  const [info, setInfo] = useState(null)
  const [error, setError] = useState('')
  const [name, setName] = useState('')
  const [state, setState] = useState('form') // form waiting denied room
  const [room, setRoom] = useState(null)
  const poll = useRef(null)
  useEffect(() => {
    get(`/api/public/meetings/${code}`).then((i) => {
      if (getToken()) {
        get(`/api/meetings/${i.id}`).then(() => nav(`/app/meet/${i.id}?video=1`, { replace: true })).catch(() => setInfo(i))
      } else setInfo(i)
    }).catch((e) => setError(e.message))
    return () => clearInterval(poll.current)
  }, [code, nav])
  const ask = async (e) => {
    e.preventDefault()
    try {
      const r = await post(`/api/public/meetings/${code}/join`, { name })
      setState('waiting')
      poll.current = setInterval(async () => {
        try {
          const s = await get(`/api/public/lobby/${r.request_id}`)
          if (s.status === 'admitted') { clearInterval(poll.current); setRoom(s); setState('room') }
          if (s.status === 'denied') { clearInterval(poll.current); setState('denied') }
        } catch { /* keep waiting */ }
      }, 2500)
    } catch (er) { setError(er.message) }
  }
  if (state === 'room') return <div className="meeting-page"><Room url={room.url} token={room.token} title={info.title} name={name} defaultVideo onLeave={() => setState('left')} /></div>
  return (
    <div className="center-page">
      <div className="card guest-card">
        <Logo size={36} />
        {error ? <><h3>Can't join</h3><p className="muted">{error}</p></>
          : !info ? <Spinner />
            : state === 'waiting' ? <><h3>Waiting to be let in…</h3><p className="muted">Someone in the meeting will let you in shortly.</p><Spinner /></>
              : state === 'denied' ? <><h3>You weren't admitted</h3><p className="muted">The meeting host declined your request.</p></>
                : state === 'left' ? <><h3>You left the meeting</h3><button className="btn primary" onClick={() => setState('form')}>Rejoin</button></>
                  : (
                    <form onSubmit={ask} className="stack">
                      <h3>{info.title}</h3>
                      <p className="muted">Hosted by {info.org}</p>
                      {!info.guests_allowed ? <div className="form-error">This organisation doesn't allow guests. Please sign in.</div> : (
                        <>
                          <Field label="Your name"><input autoFocus required value={name} onChange={(e) => setName(e.target.value)} /></Field>
                          <button className="btn primary lg block"><Users size={16} /> Ask to join</button>
                        </>
                      )}
                      <p className="small muted">Have an Ackord account? <a href="/login">Sign in</a> to join directly.</p>
                    </form>
                  )}
      </div>
    </div>
  )
}
