import { useEffect, useRef, useState } from 'react'
import { Sparkles, Send, Copy } from 'lucide-react'
import { post } from '../api'
import { useApp } from '../store'
import { Modal, Spinner } from '../components/ui'
import { MessageText } from '../components/messages'
import { copyText } from '../util'

// Summary / action items / reply draft for a channel or chat
export default function AiPanel({ target, title, onClose }) {
  const { toast } = useApp()
  const [mode, setMode] = useState('summary')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const run = async (m) => {
    setMode(m); setBusy(true); setError(''); setText('')
    try { setText((await post('/api/ai/summarize', { ...target, mode: m })).text) } catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  useEffect(() => { run('summary') }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Modal title={<span className="row gap-sm"><Sparkles size={18} className="brand-text" /> Assistant · {title}</span>} onClose={onClose} width={620}>
      <div className="row gap-sm wrap">
        {[['summary', 'Summarise'], ['actions', 'Action items'], ['reply', 'Draft a reply']].map(([v, l]) => (
          <button key={v} className={`btn sm ${mode === v ? 'primary' : ''}`} onClick={() => run(v)} disabled={busy}>{l}</button>
        ))}
      </div>
      <div className="ai-out">
        {busy ? <Spinner label="Thinking…" /> : error ? <div className="form-error">{error}</div> : <MessageText text={text} />}
      </div>
      {text && !busy && <button className="btn sm" onClick={() => { copyText(text).then((ok) => toast(ok ? 'Copied.' : 'Couldn\u2019t copy automatically \u2014 select the text and press Ctrl+C.', ok ? 'info' : 'error')) }}><Copy size={14} /> Copy</button>}
    </Modal>
  )
}

export function Assistant() {
  const [msgs, setMsgs] = useState([])
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)
  const end = useRef(null)
  useEffect(() => { end.current && end.current.scrollIntoView({ behavior: 'smooth' }) }, [msgs, busy])
  const ask = async (text) => {
    const t = (text || q).trim()
    if (!t || busy) return
    const next = [...msgs, { role: 'user', content: t }]
    setMsgs(next); setQ(''); setBusy(true)
    try {
      const r = await post('/api/ai/ask', { messages: next })
      setMsgs([...next, { role: 'assistant', content: r.text }])
    } catch (e) { setMsgs([...next, { role: 'assistant', content: e.message, error: true }]) } finally { setBusy(false) }
  }
  const ideas = ['Write a polite reminder to my team about Friday’s deadline', 'Draft an agenda for a 30-minute project kickoff', 'Turn these notes into a clear status update', 'Explain this in simple words for a client']
  return (
    <div className="page assistant">
      <div className="page-head"><h2><Sparkles size={20} className="brand-text" /> Assistant</h2><span className="muted">Your writing and planning helper</span></div>
      <div className="assistant-body">
        {msgs.length === 0 ? (
          <div className="assistant-empty">
            <div className="empty-icon"><Sparkles size={28} /></div>
            <h3>How can I help?</h3>
            <div className="idea-grid">{ideas.map((i) => <button key={i} className="idea" onClick={() => ask(i)}>{i}</button>)}</div>
          </div>
        ) : (
          <div className="assistant-thread">
            {msgs.map((m, i) => (
              <div key={i} className={`ai-msg ${m.role} ${m.error ? 'error' : ''}`}><MessageText text={m.content} /></div>
            ))}
            {busy && <div className="ai-msg assistant"><Spinner label="Thinking…" /></div>}
            <div ref={end} />
          </div>
        )}
      </div>
      <form className="assistant-input" onSubmit={(e) => { e.preventDefault(); ask() }}>
        <textarea rows={1} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ask anything…"
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ask() } }} />
        <button className="btn primary" disabled={!q.trim() || busy}><Send size={16} /></button>
      </form>
    </div>
  )
}
