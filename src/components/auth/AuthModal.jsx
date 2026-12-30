import { useState } from 'react'
import { X } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext'
import { authErrorMessage } from '../../contexts/AuthContext'
import { useToast } from '../../contexts/ToastContext'

export default function AuthModal({ onClose, onSuccess, message = '', initialMode = 'signin' }) {
  const [mode, setMode] = useState(initialMode === 'signup' ? 'signup' : 'signin') // signin | signup | reset
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const { signInEmail, signUpEmail, resetPassword } = useAuth()
  const toast = useToast()

  async function handleSubmit(e) {
    e?.preventDefault()
    setError('')
    setLoading(true)
    try {
      if (mode === 'signin') {
        await signInEmail(email, password)
        toast.success('Welcome back!')
        onClose()
        if (onSuccess) onSuccess()
      } else if (mode === 'signup') {
        if (!displayName.trim()) { setError('Display name is required'); setLoading(false); return }
        if (password.length < 8) { setError('Password must be at least 8 characters'); setLoading(false); return }
        await signUpEmail(email, password, displayName.trim())
        toast.success('Account created! Check your email for verification.')
        onClose()
        if (onSuccess) onSuccess()
      } else if (mode === 'reset') {
        await resetPassword(email)
        toast.success('Password reset email sent!')
        setMode('signin')
      }
    } catch (err) {
      console.error('[AuthModal] handleSubmit error:', err?.code, err?.message)
      setError(authErrorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  const titles = { signin: 'Sign In', signup: 'Create Account', reset: 'Reset Password' }

  return (
    <div className="modal-overlay center" onClick={e => e.target === e.currentTarget && onClose()}
      style={{ alignItems: 'flex-end', paddingBottom: 0 }}
    >
      <div className="modal" style={{
        borderRadius: '20px 20px 0 0',
        maxHeight: '92vh',
        overflowY: 'auto',
        WebkitOverflowScrolling: 'touch',
        width: '100%',
        maxWidth: 480,
      }}>
        <div className="modal-header" style={{ position: 'sticky', top: 0, background: 'var(--bg-card)', zIndex: 1 }}>
          <h3 style={{ fontFamily: 'var(--font-brand)', fontSize: '1rem', letterSpacing: '0.1em' }}>
            {titles[mode]}
          </h3>
          <button className="btn btn-icon btn-ghost" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>
        <div className="modal-body" style={{ paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom))' }}>
          {/* Brand */}
          <div style={{ textAlign: 'center', marginBottom: '1.25rem' }}>
            <div style={{ fontFamily: 'var(--font-brand)', fontSize: '0.7rem', letterSpacing: '0.15em', color: 'var(--neon-blue)', textTransform: 'uppercase' }}>
              ShadowVoltix FM
            </div>
            {message && (
              <p style={{ marginTop: '0.6rem', fontSize: '0.85rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                {message}
              </p>
            )}
            <p style={{ marginTop: '0.35rem', fontSize: '0.72rem', color: 'var(--text-muted)' }}>
              Listening is free — no account needed. Accounts are for submitting music to the station.
            </p>
          </div>

          {/* NOTE: no `required` on inputs — we validate in JS so browser
              native validation popups don't silently block submit on mobile */}
          <form onSubmit={handleSubmit} noValidate>
            {mode === 'signup' && (
              <div className="form-group">
                <label className="form-label">Display Name</label>
                <input
                  type="text"
                  placeholder="Your display name"
                  value={displayName}
                  onChange={e => setDisplayName(e.target.value)}
                  maxLength={40}
                  autoComplete="name"
                />
              </div>
            )}
            <div className="form-group">
              <label className="form-label">Email</label>
              <input
                type="email"
                placeholder="your@email.com"
                value={email}
                onChange={e => setEmail(e.target.value)}
                autoComplete="email"
              />
            </div>
            {mode !== 'reset' && (
              <div className="form-group">
                <label className="form-label">Password</label>
                <input
                  type="password"
                  placeholder={mode === 'signup' ? 'At least 8 characters' : '••••••••'}
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                />
              </div>
            )}

            {error && <p className="form-error" style={{ marginBottom: '0.75rem' }}>{error}</p>}

            <button
              className="btn btn-primary w-full"
              type="submit"
              disabled={loading}
              style={{ minHeight: 48, fontSize: '1rem' }}
            >
              {loading ? <span className="spinner" style={{ width: 18, height: 18, borderWidth: 2 }} /> : titles[mode]}
            </button>
          </form>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginTop: '1rem', textAlign: 'center' }}>
            {mode === 'signin' && (
              <>
                <button className="btn" style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }} onClick={() => setMode('reset')}>
                  Forgot password?
                </button>
                <button className="btn" style={{ color: 'var(--neon-blue)', fontSize: '0.85rem' }} onClick={() => setMode('signup')}>
                  No account? Create one →
                </button>
              </>
            )}
            {mode === 'signup' && (
              <button className="btn" style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }} onClick={() => setMode('signin')}>
                Already have an account? Sign in
              </button>
            )}
            {mode === 'reset' && (
              <button className="btn" style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }} onClick={() => setMode('signin')}>
                ← Back to sign in
              </button>
            )}
          </div>

          <p style={{ fontSize: '0.72rem', color: 'var(--text-muted)', textAlign: 'center', marginTop: '1rem', lineHeight: 1.5 }}>
            By continuing you agree to our Terms of Service. You are responsible for the music you submit.
          </p>
        </div>
      </div>
    </div>
  )
}
