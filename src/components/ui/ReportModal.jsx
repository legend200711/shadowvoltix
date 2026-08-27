import { useState } from 'react'
import { addDoc, collection, serverTimestamp } from 'firebase/firestore'
import { db } from '../../firebase/config'
import { useAuth } from '../../contexts/AuthContext'
import { useToast } from '../../contexts/ToastContext'
import { X, Flag } from 'lucide-react'

const REASONS = [
  'Harassment or bullying',
  'Hate or abusive content',
  'Sexual / inappropriate content',
  'Copyright concern',
  'Spam',
  'Scam / fraud',
  'Violence / threats',
  'Other',
]

// target shape:
//   { type: 'audio'|'comment'|'user'|'sound', id: string,
//     reportedUid?: string, audioId?: string }
export default function ReportModal({ target, onClose }) {
  const { user } = useAuth()
  const toast = useToast()
  const [reason, setReason] = useState('')
  const [details, setDetails] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e) {
    e.preventDefault()
    if (!user) { toast.info('Sign in to report content.'); return }
    if (!reason) return
    setLoading(true)
    try {
      await addDoc(collection(db, 'reports'), {
        // Content identifiers
        type:        target.type  || 'unknown',
        contentId:   target.id    || null,
        audioId:     target.audioId || null,
        // Who was reported (uid of the content owner, if known)
        reportedUid: target.reportedUid || null,
        // Who submitted the report
        reportedBy:  user.uid,
        // Report details
        reason,
        details:     details.trim(),
        // Metadata
        reportedAt:  serverTimestamp(),
        status:      'pending',
        // Moderation fields — set by admin only
        moderationNote: null,
        resolvedBy:     null,
        resolvedAt:     null,
      })
      toast.success('Report submitted. Thank you.')
      onClose()
    } catch {
      toast.error('Could not submit report. Try again.')
    } finally {
      setLoading(false)
    }
  }

  const typeLabel = {
    audio:   'Audio / Music',
    comment: 'Comment',
    user:    'User Profile',
    sound:   'Uploaded Sound',
  }[target?.type] || 'Content'

  return (
    <div className="modal-overlay center" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Flag size={16} style={{ color: 'var(--danger)' }} />
            <h3 style={{ fontFamily: 'var(--font-brand)', fontSize: '0.95rem', letterSpacing: '0.08em' }}>
              Report {typeLabel}
            </h3>
          </div>
          <button className="btn btn-icon btn-ghost" onClick={onClose}><X size={18} /></button>
        </div>
        <div className="modal-body">
          <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
            Select a reason. Reports are reviewed by the site owner.
          </p>
          <form onSubmit={handleSubmit}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', marginBottom: '1rem' }}>
              {REASONS.map(r => (
                <label
                  key={r}
                  style={{
                    display: 'flex', alignItems: 'center', gap: '0.75rem',
                    cursor: 'pointer', padding: '0.55rem 0.75rem',
                    borderRadius: 8,
                    border: `1px solid ${reason === r ? 'var(--neon-blue)' : 'var(--border)'}`,
                    background: reason === r ? 'var(--accent-glow)' : 'transparent',
                    transition: 'all 0.15s',
                  }}
                >
                  <input
                    type="radio" name="reason" value={r}
                    checked={reason === r} onChange={() => setReason(r)}
                    style={{ width: 'auto', accentColor: 'var(--neon-blue)' }}
                  />
                  <span style={{ fontSize: '0.875rem' }}>{r}</span>
                </label>
              ))}
            </div>
            <div className="form-group">
              <label className="form-label">Additional details (optional)</label>
              <textarea
                value={details}
                onChange={e => setDetails(e.target.value)}
                placeholder="Describe the issue…"
                rows={2}
                maxLength={500}
              />
              <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', textAlign: 'right' }}>
                {details.length}/500
              </div>
            </div>
            <button className="btn btn-danger w-full" type="submit" disabled={loading || !reason}>
              {loading
                ? <span className="spinner" style={{ width: 18, height: 18, borderWidth: 2 }} />
                : 'Submit Report'}
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}
