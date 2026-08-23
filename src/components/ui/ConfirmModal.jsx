import { X, AlertTriangle } from 'lucide-react'

/**
 * Reusable confirmation modal for destructive actions.
 * Props:
 *   title       - heading text
 *   message     - body text
 *   confirmLabel- confirm button label (default "Delete")
 *   onConfirm   - called when user confirms
 *   onCancel    - called when user cancels
 *   loading     - shows spinner on confirm button
 */
export default function ConfirmModal({
  title = 'Are you sure?',
  message,
  confirmLabel = 'Delete',
  onConfirm,
  onCancel,
  loading = false,
}) {
  return (
    <div
      className="modal-overlay center"
      onClick={e => e.target === e.currentTarget && onCancel()}
    >
      <div className="modal" style={{ maxWidth: 360 }}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <AlertTriangle size={16} style={{ color: 'var(--danger)', flexShrink: 0 }} />
            <h3 style={{ fontFamily: 'var(--font-brand)', fontSize: '0.9rem', letterSpacing: '0.08em' }}>
              {title}
            </h3>
          </div>
          <button className="btn btn-icon btn-ghost" onClick={onCancel} aria-label="Cancel">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {message && (
            <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', marginBottom: '1.5rem', lineHeight: 1.6 }}>
              {message}
            </p>
          )}

          <div style={{ display: 'flex', gap: '0.75rem' }}>
            <button
              className="btn btn-ghost"
              style={{ flex: 1 }}
              onClick={onCancel}
              disabled={loading}
            >
              Cancel
            </button>
            <button
              className="btn btn-danger"
              style={{ flex: 1 }}
              onClick={onConfirm}
              disabled={loading}
            >
              {loading
                ? <span className="spinner" style={{ width: 16, height: 16, borderWidth: 2 }} />
                : confirmLabel
              }
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
