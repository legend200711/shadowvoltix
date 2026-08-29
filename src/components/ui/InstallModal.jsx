/**
 * InstallModal — "Download App" panel
 *
 * Shown when the user taps the Download App button in the TopBar.
 * Matches the existing ShadowVoltix design (colors, fonts, radius, spacing).
 *
 * Behavior by platform:
 *  - Android / Chrome / Edge (canInstall=true)  → one-tap native install prompt
 *  - iOS Safari                                  → step-by-step instructions
 *  - Other / unsupported                         → info message
 */

import { Smartphone, Monitor, X, Share, Plus, Download } from 'lucide-react'
import { useInstallPrompt } from '../../hooks/useInstallPrompt'

export default function InstallModal({ onClose }) {
  const { canInstall, isIOS, promptInstall } = useInstallPrompt()

  async function handleNativeInstall() {
    const accepted = await promptInstall()
    if (accepted) onClose()
  }

  return (
    <>
      {/* Backdrop */}
      <div
        onClick={onClose}
        style={{
          position: 'fixed', inset: 0, zIndex: 800,
          background: 'rgba(0,0,0,0.7)',
          backdropFilter: 'blur(4px)',
        }}
      />

      {/* Panel */}
      <div style={{
        position: 'fixed',
        bottom: 0, left: 0, right: 0,
        zIndex: 801,
        background: 'var(--bg-secondary)',
        borderTop: '1px solid var(--border)',
        borderRadius: 'var(--radius-lg) var(--radius-lg) 0 0',
        padding: '1.5rem 1.25rem calc(1.5rem + env(safe-area-inset-bottom))',
        maxWidth: 480,
        margin: '0 auto',
        boxShadow: '0 -8px 40px rgba(0,0,0,0.6)',
        animation: 'slideUp 0.22s cubic-bezier(0.4,0,0.2,1)',
      }}>
        <style>{`
          @keyframes slideUp {
            from { transform: translateY(100%); opacity: 0; }
            to   { transform: translateY(0);    opacity: 1; }
          }
        `}</style>

        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '1.25rem' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
              <Smartphone size={18} color="var(--neon-blue)" />
              <span style={{
                fontFamily: 'var(--font-brand)',
                fontSize: '0.9rem',
                fontWeight: 700,
                letterSpacing: '0.08em',
                color: 'var(--text-primary)',
              }}>
                Download App
              </span>
            </div>
            <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
              Install ShadowVoltix on your device for quick access.
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            style={{
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              width: 32, height: 32, borderRadius: '50%',
              background: 'var(--bg-surface)',
              border: '1px solid var(--border)',
              color: 'var(--text-secondary)',
              flexShrink: 0,
            }}
          >
            <X size={15} />
          </button>
        </div>

        {/* ── Android / Chrome / Edge: native prompt ── */}
        {canInstall && (
          <button
            onClick={handleNativeInstall}
            className="btn btn-primary"
            style={{ width: '100%', padding: '0.75rem', fontSize: '0.9rem', gap: '0.5rem', marginBottom: '1rem' }}
          >
            <Download size={16} />
            Install App
          </button>
        )}

        {/* ── iOS instructions ── */}
        {isIOS && (
          <div style={{
            background: 'var(--bg-card)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--radius-md)',
            padding: '1rem',
            marginBottom: '0.75rem',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.75rem' }}>
              <Share size={15} color="var(--neon-blue)" />
              <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                iPhone &amp; iPad — Add to Home Screen
              </span>
            </div>
            <ol style={{ paddingLeft: '1.1rem', fontSize: '0.8rem', color: 'var(--text-secondary)', lineHeight: 1.8 }}>
              <li>Tap the <strong style={{ color: 'var(--neon-blue)' }}>Share</strong> button in Safari&apos;s toolbar <span style={{ fontSize: '0.9em' }}>⎋</span></li>
              <li>Scroll down and choose <strong style={{ color: 'var(--neon-blue)' }}>Add to Home Screen</strong></li>
              <li>Tap <strong style={{ color: 'var(--neon-blue)' }}>Add</strong> to confirm</li>
            </ol>
          </div>
        )}

        {/* ── Desktop (no native prompt yet, not iOS) ── */}
        {!canInstall && !isIOS && (
          <div style={{
            background: 'var(--bg-card)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--radius-md)',
            padding: '1rem',
            marginBottom: '0.75rem',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.75rem' }}>
              <Monitor size={15} color="var(--neon-blue)" />
              <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                Install on Desktop
              </span>
            </div>
            <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              In <strong style={{ color: 'var(--text-primary)' }}>Chrome</strong> or{' '}
              <strong style={{ color: 'var(--text-primary)' }}>Edge</strong>, look for the install
              icon <Plus size={11} style={{ display: 'inline', verticalAlign: 'middle' }} /> in the
              address bar, or open the browser menu and choose{' '}
              <strong style={{ color: 'var(--neon-blue)' }}>Install ShadowVoltix</strong>.
            </p>
          </div>
        )}

        {/* Footer note */}
        <p style={{ fontSize: '0.7rem', color: 'var(--text-muted)', textAlign: 'center', marginTop: '0.25rem' }}>
          The app uses your existing account — no new sign-in required.
        </p>
      </div>
    </>
  )
}
