import { useState } from 'react'
import { X } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext'
import { useToast } from '../../contexts/ToastContext'

export default function AuthModal({ onClose }) {
  const [mode, setMode] = useState('signin') // signin | signup | reset
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const { signInEmail, signUpEmail, signInGoogle, resetPassword } = useAuth()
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
      } else if (mode === 'signup') {
        if (!displayName.trim()) { setError('Display name is required'); setLoading(false); return }
        if (password.length < 8) { setError('Password must be at least 8 characters'); setLoading(false); return }
        await signUpEmail(email, password, displayName.trim())
        toast.success('Account created! Check your email for verification.')
        onClose()
      } else if (mode === 'reset') {
        await resetPassword(email)
        toast.success('Password reset email sent!')
        setMode('signin')
      }
    } catch (err) {
      console.error('[AuthModal] error:', err?.code, err?.message)
      const msgs = {
        'auth/user-not-found':          'No account found with that email.',
        'auth/wrong-password':          'Incorrect password.',
        'auth/invalid-credential':      'Incorrect email or password.',
        'auth/email-already-in-use':    'Email already in use. Try signing in instead.',
        'auth/weak-password':           'Password is too weak (minimum 8 characters).',
        'auth/invalid-email':           'Invalid email address.',
        'auth/too-many-requests':       'Too many attempts. Please try again later.',
        'auth/popup-closed-by-user':    'Sign-in cancelled.',
        'auth/operation-not-allowed':   'Email/password sign-in is not enabled. Please contact the site owner.',
        'auth/network-request-failed':  'Network error. Check your connection and try again.',
        'auth/internal-error':          'An internal error occurred. Please try again.',
        'auth/admin-restricted-operation': 'Sign-up is currently disabled. Please try again later.',
      }
      setError(msgs[err.code] || `${err.message || 'Something went wrong.'} (${err.code || 'unknown'})`)
    } finally {
      setLoading(false)
    }
  }

  async function handleGoogle() {
    setError('')
    setLoading(true)
    try {
      const result = await signInGoogle()
      // result is null when signInWithRedirect was used (page navigates away).
      // In that case, do not call onClose — the page will reload after redirect.
      if (result !== null) {
        toast.success('Signed in with Google!')
        onClose()
      }
      // If result is null, the browser is redirecting — just leave loading=true
      // so the UI shows a spinner until the page unloads.
    } catch (err) {
      const msgs = {
        'auth/popup-closed-by-user':   'Sign-in cancelled.',
        'auth/popup-blocked':          'Pop-up blocked. Please allow pop-ups for this site.',
        'auth/cancelled-popup-request':'Sign-in cancelled.',
        'auth/unauthorized-domain':    'This domain is not authorized in Firebase. Contact the site owner.',
        'auth/operation-not-allowed':  'Google sign-in is not enabled. Contact the site owner.',
        'auth/network-request-failed': 'Network error. Check your connection and try again.',
        'auth/redirect-cancelled-by-user': 'Sign-in cancelled.',
        'auth/user-disabled':          'This account has been disabled.',
      }
      const message = msgs[err?.code] || `Google sign-in failed. (${err?.code || err?.message || 'unknown error'})`
      setError(message)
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
              ShadowVoltix Audio
            </div>
          </div>

          {/* Google Sign In */}
          {mode !== 'reset' && (
            <button
              className="btn btn-ghost w-full"
              style={{ marginBottom: '1rem', gap: '0.75rem' }}
              onClick={handleGoogle}
              disabled={loading}
            >
              <svg width="18" height="18" viewBox="0 0 24 24">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
              </svg>
              Continue with Google
            </button>
          )}

          {mode !== 'reset' && (
            <div className="neon-divider" style={{ marginBottom: '1rem' }} />
          )}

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
              type="button"
              disabled={loading}
              onClick={handleSubmit}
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
            By continuing you agree to our Terms of Service. Users are responsible for content they upload.
          </p>
        </div>
      </div>
    </div>
  )
}
