import { useEffect, useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { get, post } from '../api'
import { useApp } from '../store'
import { Field, Spinner } from '../components/ui'

export function Logo({ size = 36, dark = false }) {
  // dark = on a dark background: full AcknowledgerFirst head logo; light: the colour speech-bubble mark
  return (
    <div className="logo" style={{ fontSize: size * 0.62 }}>
      <img src={dark ? '/logo-full.png' : '/logo-mark.png'} alt="" width={dark ? size * 0.92 : size} height={size} style={{ objectFit: 'contain' }} />
      <span style={{ color: dark ? '#fff' : 'inherit' }}>Ackord</span>
    </div>
  )
}

function AuthCard({ title, sub, children }) {
  return (
    <div className="auth-page">
      <div className="auth-side">
        <Logo size={44} dark />
        <h1>Chat, meet and work together — in one place.</h1>
        <p>Teams, channels, chat, video meetings, calls and files for your whole organisation, on web, desktop and mobile.</p>
        <small className="auth-by"><img src="/logo-full.png" alt="" height="22" /> Ackord by AcknowledgerFirst</small>
      </div>
      <div className="auth-main">
        <div className="auth-card">
          <h2>{title}</h2>
          {sub && <p className="muted">{sub}</p>}
          {children}
        </div>
      </div>
    </div>
  )
}

export function Login() {
  const { login } = useApp()
  const nav = useNavigate()
  const [f, setF] = useState({ email: '', password: '' })
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError('')
    try { login(await post('/api/auth/login', f)); nav('/app') } catch (er) { setError(er.message) } finally { setBusy(false) }
  }
  return (
    <AuthCard title="Sign in" sub="Welcome back. Sign in with your work email.">
      <form onSubmit={submit} className="stack">
        <Field label="Email"><input type="email" autoFocus required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} placeholder="you@company.com" /></Field>
        <Field label="Password">
          <span className="password-field">
            <input type={showPassword ? 'text' : 'password'} required value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
            <button type="button" className="password-visibility" aria-label={showPassword ? 'Hide password' : 'Show password'}
              aria-pressed={showPassword} onClick={() => setShowPassword((visible) => !visible)}>
              {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </span>
        </Field>
        {error && <div className="form-error">{error}</div>}
        <button className="btn primary lg block" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
      <p className="auth-alt">New to Ackord? <Link to="/signup">Create your organisation</Link></p>
      <p className="auth-alt muted small"><Link to="/forgot-password">Forgot password?</Link></p>
    </AuthCard>
  )
}

export function ForgotPassword() {
  const [email, setEmail] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const r = await post('/api/auth/forgot-password', { email })
      setMessage(r.message)
    } catch (er) {
      setError(er.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <AuthCard title="Forgot password?" sub="Enter your work email to receive a reset link.">
      <form onSubmit={submit} className="stack">
        <Field label="Email"><input type="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" /></Field>
        {message && <div className="form-success">{message}</div>}
        {error && <div className="form-error">{error}</div>}
        <button className="btn primary lg block" disabled={busy}>{busy ? 'Sending…' : 'Send reset link'}</button>
      </form>
      <p className="auth-alt"><Link to="/login">Back to sign in</Link></p>
    </AuthCard>
  )
}

export function ResetPassword() {
  const { token } = useParams()
  const nav = useNavigate()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const reset = async (e) => {
    e.preventDefault()
    setError('')
    if (password !== confirm) {
      setError('Passwords do not match.')
      return
    }
    setBusy(true)
    try {
      await post('/api/auth/reset-password', { token, password })
      nav('/login', { replace: true, state: { passwordReset: true } })
    } catch (er) {
      setError(er.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <AuthCard title="Reset password" sub="Choose a new password for your account.">
      <form onSubmit={reset} className="stack">
        <Field label="New password" hint="At least 8 characters"><input type="password" required minLength={8} autoFocus value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        <Field label="Confirm password"><input type="password" required minLength={8} value={confirm} onChange={(e) => setConfirm(e.target.value)} /></Field>
        {error && <div className="form-error">{error}</div>}
        <button className="btn primary lg block" disabled={busy}>{busy ? 'Resetting…' : 'Reset password'}</button>
      </form>
      <p className="auth-alt"><Link to="/login">Back to sign in</Link></p>
    </AuthCard>
  )
}

export function Signup() {
  const { login } = useApp()
  const nav = useNavigate()
  const [f, setF] = useState({ org_name: '', name: '', email: '', password: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError('')
    try { login(await post('/api/auth/register-org', f)); nav('/app') } catch (er) { setError(er.message) } finally { setBusy(false) }
  }
  return (
    <AuthCard title="Create your organisation" sub="You'll be the admin. You can invite your team next.">
      <form onSubmit={submit} className="stack">
        <Field label="Organisation name"><input autoFocus required value={f.org_name} onChange={(e) => setF({ ...f, org_name: e.target.value })} placeholder="AcknowledgerFirst" /></Field>
        <Field label="Your full name"><input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Work email"><input type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <Field label="Password" hint="At least 8 characters"><input type="password" required minLength={8} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>
        {error && <div className="form-error">{error}</div>}
        <button className="btn primary lg block" disabled={busy}>{busy ? 'Creating…' : 'Create organisation'}</button>
      </form>
      <p className="auth-alt">Already have an account? <Link to="/login">Sign in</Link></p>
    </AuthCard>
  )
}

export function AcceptInvite() {
  const { token } = useParams()
  const { login } = useApp()
  const nav = useNavigate()
  const [info, setInfo] = useState(null)
  const [error, setError] = useState('')
  const [f, setF] = useState({ name: '', password: '' })
  const [busy, setBusy] = useState(false)
  useEffect(() => { get(`/api/auth/invite/${token}`).then(setInfo).catch((e) => setError(e.message)) }, [token])
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError('')
    try { login(await post('/api/auth/accept-invite', { ...f, token })); nav('/app') } catch (er) { setError(er.message) } finally { setBusy(false) }
  }
  if (!info && !error) return <Spinner label="Checking your invite…" />
  return (
    <AuthCard title={info ? `Join ${info.org}` : 'Invite'} sub={info ? `You're joining as ${info.email}` : ''}>
      {info ? (
        <form onSubmit={submit} className="stack">
          <Field label="Your full name"><input autoFocus required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="Choose a password" hint="At least 8 characters"><input type="password" required minLength={8} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>
          {error && <div className="form-error">{error}</div>}
          <button className="btn primary lg block" disabled={busy}>{busy ? 'Joining…' : 'Join'}</button>
        </form>
      ) : <><div className="form-error">{error}</div><p className="auth-alt"><Link to="/login">Go to sign in</Link></p></>}
    </AuthCard>
  )
}
