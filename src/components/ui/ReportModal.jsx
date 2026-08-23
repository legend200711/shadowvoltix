import { useState } from 'react'
import { doc, addDoc, collection, serverTimestamp } from 'firebase/firestore'
import { db } from '../../firebase/config'
import { useAuth } from '../../contexts/AuthContext'
import { useToast } from '../../contexts/ToastContext'
import { X, Flag } from 'lucide-react'

const REASONS = [
  'Inappropriate content',
  'Harassment or bullying',
  'Spam',
  'Copyright concern',
  'Hate speech or abusive content',
  'Other'
]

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
        ...target,
        reason,
        details: details.trim(),
        reportedBy: user.uid,
        reportedAt: serverTimestamp(),
        status: 'pending'
      })
      toast.success('Report submitted. Thank you.')
      onClose()
    } catch {
      toast.error('Could not submit report. Try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="modal-overlay center" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Flag size={16} style={{ color: 'var(--danger)' }} />
            <h3 style={{ fontFamily: 'var(--font-brand)', fontSize: '0.95rem', letterSpacing: '0.08em' }}>Report Content</h3>
          </div>
          <button className="btn btn-icon btn-ghost" onClick={onClose}><X size={18} /></button>
        </div>
        <div className="modal-body">
          <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
            Select a reason for your report. Reports are reviewed by the site owner.
          </p>
          <form onSubmit={handleSubmit}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginBottom: '1rem' }}>
              {REASONS.map(r => (
                <label key={r} style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', cursor: 'pointer', padding: '0.6rem', borderRadius: 8, border: `1px solid ${reason === r ? 'var(--neon-blue)' : 'var(--border)'}`, background: reason === r ? 'var(--accent-glow)' : 'transparent' }}>
                  <input type="radio" name="reason" value={r} checked={reason === r} onChange={() => setReason(r)} style={{ width: 'auto', accentColor: 'var(--neon-blue)' }} />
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
                maxLength={300}
              />
            </div>
            <button className="btn btn-danger w-full" type="submit" disabled={loading || !reason}>
              {loading ? <span className="spinner" style={{ width: 18, height: 18, borderWidth: 2 }} /> : 'Submit Report'}
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}
