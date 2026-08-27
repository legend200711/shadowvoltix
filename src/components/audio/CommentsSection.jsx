import { useState, useEffect } from 'react'
import {
  collection, query, orderBy, addDoc, onSnapshot,
  serverTimestamp, doc, deleteDoc, updateDoc, increment
} from 'firebase/firestore'
import { db } from '../../firebase/config'
import { useAuth } from '../../contexts/AuthContext'
import { useToast } from '../../contexts/ToastContext'
import { Send, Trash2, Flag, X } from 'lucide-react'
import ReportModal from '../ui/ReportModal'
import ConfirmModal from '../ui/ConfirmModal'
import { formatDistanceToNow } from 'date-fns'

export default function CommentsSection({ audioId, ownerId, audioTitle }) {
  const { user, profile } = useAuth()
  const toast = useToast()
  const [comments, setComments] = useState([])
  const [text, setText] = useState('')
  const [loading, setLoading] = useState(false)
  const [reportTarget, setReportTarget] = useState(null)
  const [lastPost, setLastPost] = useState(0)
  const [confirmDelete, setConfirmDelete] = useState(null) // comment to delete
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    const q = query(
      collection(db, 'audioPosts', audioId, 'comments'),
      orderBy('createdAt', 'asc')
    )
    const unsub = onSnapshot(q, snap => {
      setComments(snap.docs.map(d => ({ id: d.id, ...d.data() })))
    })
    return unsub
  }, [audioId])

  async function handleSubmit(e) {
    e.preventDefault()
    if (!user) { toast.info('Please sign in to comment.'); return }
    const trimmed = text.trim()
    if (!trimmed) return
    if (trimmed.length > 500) { toast.error('Comment must be under 500 characters.'); return }
    // Anti-spam: 5s between posts
    const now = Date.now()
    if (now - lastPost < 5000) { toast.warning('Please wait a moment before posting again.'); return }
    setLoading(true)
    try {
      await addDoc(collection(db, 'audioPosts', audioId, 'comments'), {
        text: trimmed,
        uid: user.uid,
        displayName: profile?.displayName || user.displayName || 'Anonymous',
        photoURL: profile?.photoURL || user.photoURL || null,
        createdAt: serverTimestamp(),
        hidden: false
      })
      // Increment commentCount on the post
      updateDoc(doc(db, 'audioPosts', audioId), { commentCount: increment(1) }).catch(() => {})
      // Notify post owner (not if commenting on own post)
      if (ownerId && ownerId !== user.uid) {
        addDoc(collection(db, 'notifications'), {
          recipientUid: ownerId,
          type: 'comment',
          fromUid: user.uid,
          fromName: profile?.displayName || user.displayName || 'Someone',
          message: 'commented on your sound',
          audioId,
          audioTitle: audioTitle || '',
          read: false,
          createdAt: serverTimestamp()
        }).catch(() => {})
      }
      setText('')
      setLastPost(now)
    } catch {
      toast.error('Failed to post comment.')
    } finally {
      setLoading(false)
    }
  }

  function promptDelete(comment) {
    setConfirmDelete(comment)
  }

  async function handleDelete() {
    if (!confirmDelete) return
    setDeleting(true)
    try {
      await deleteDoc(doc(db, 'audioPosts', audioId, 'comments', confirmDelete.id))
      // Decrement commentCount
      updateDoc(doc(db, 'audioPosts', audioId), { commentCount: increment(-1) }).catch(() => {})
      toast.success('Comment deleted.')
      setConfirmDelete(null)
    } catch {
      toast.error('Failed to delete comment.')
    } finally {
      setDeleting(false)
    }
  }

  async function handleHide(comment) {
    try {
      await updateDoc(doc(db, 'audioPosts', audioId, 'comments', comment.id), { hidden: true })
      toast.success('Comment hidden.')
    } catch {
      toast.error('Failed to hide comment.')
    }
  }

  const visibleComments = comments.filter(c => !c.hidden || (user && (user.uid === ownerId || user.uid === c.uid)))

  return (
    <div>
      <h4 style={{ fontFamily: 'var(--font-brand)', fontSize: '0.85rem', letterSpacing: '0.08em', marginBottom: '1rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
        Comments ({comments.filter(c => !c.hidden).length})
      </h4>

      {/* Input */}
      {user ? (
        <form onSubmit={handleSubmit} style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem' }}>
          <img
            src={profile?.photoURL || `https://ui-avatars.com/api/?name=${encodeURIComponent(profile?.displayName || 'U')}&background=1a1a2e&color=00aaff&bold=true`}
            className="avatar avatar-sm"
            alt=""
          />
          <div style={{ flex: 1, position: 'relative' }}>
            <textarea
              value={text}
              onChange={e => setText(e.target.value)}
              placeholder="Add a comment…"
              rows={1}
              maxLength={500}
              style={{ resize: 'none', paddingRight: '2.5rem', minHeight: '2.75rem' }}
              onInput={e => { e.target.style.height = 'auto'; e.target.style.height = e.target.scrollHeight + 'px' }}
            />
            <button
              type="submit"
              disabled={loading || !text.trim()}
              style={{
                position: 'absolute', right: '0.5rem', bottom: '0.5rem',
                background: 'none', border: 'none', color: text.trim() ? 'var(--neon-blue)' : 'var(--text-muted)',
                cursor: text.trim() ? 'pointer' : 'default', padding: 0
              }}
            >
              <Send size={16} />
            </button>
          </div>
        </form>
      ) : (
        <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
          <a href="#" onClick={e => { e.preventDefault(); toast.info('Sign in to comment.') }}>Sign in</a> to leave a comment.
        </p>
      )}

      {/* Comments List */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
        {visibleComments.map(comment => (
          <div key={comment.id} style={{ display: 'flex', gap: '0.65rem' }}>
            <img
              src={comment.photoURL || `https://ui-avatars.com/api/?name=${encodeURIComponent(comment.displayName || 'U')}&background=1a1a2e&color=00aaff&bold=true`}
              className="avatar avatar-sm"
              alt=""
              style={{ flexShrink: 0 }}
            />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.2rem' }}>
                <span style={{ fontSize: '0.8rem', fontWeight: 600 }}>{comment.displayName}</span>
                {comment.hidden && (
                  <span className="badge badge-purple" style={{ fontSize: '0.6rem' }}>Hidden</span>
                )}
                <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginLeft: 'auto' }}>
                  {comment.createdAt?.toDate ? formatDistanceToNow(comment.createdAt.toDate(), { addSuffix: true }) : ''}
                </span>
              </div>
              <p style={{ fontSize: '0.875rem', wordBreak: 'break-word' }}>{comment.text}</p>
              <div style={{ display: 'flex', gap: '0.25rem', marginTop: '0.25rem' }}>
                {/* Delete own */}
                {user?.uid === comment.uid && (
                  <button
                    className="btn"
                    style={{ fontSize: '0.7rem', color: 'var(--text-muted)', padding: '0.2rem 0.4rem', gap: '0.2rem' }}
                    onClick={() => promptDelete(comment)}
                  >
                    <Trash2 size={11} /> Delete
                  </button>
                )}
                {/* Owner controls */}
                {user?.uid === ownerId && user?.uid !== comment.uid && (
                  <>
                    <button
                      className="btn"
                      style={{ fontSize: '0.7rem', color: 'var(--text-muted)', padding: '0.2rem 0.4rem', gap: '0.2rem' }}
                      onClick={() => promptDelete(comment)}
                    >
                      <Trash2 size={11} /> Delete
                    </button>
                    {!comment.hidden && (
                      <button
                        className="btn"
                        style={{ fontSize: '0.7rem', color: 'var(--text-muted)', padding: '0.2rem 0.4rem', gap: '0.2rem' }}
                        onClick={() => handleHide(comment)}
                      >
                        <X size={11} /> Hide
                      </button>
                    )}
                  </>
                )}
                {/* Report */}
                {user && user.uid !== comment.uid && (
                  <button
                    className="btn"
                    style={{ fontSize: '0.7rem', color: 'var(--text-muted)', padding: '0.2rem 0.4rem', gap: '0.2rem' }}
                    onClick={() => setReportTarget({ type: 'comment', id: comment.id, contentId: comment.id, audioId, reportedUid: comment.uid })}
                  >
                    <Flag size={11} /> Report
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}
        {visibleComments.length === 0 && (
          <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', textAlign: 'center', padding: '1rem' }}>
            No comments yet. Be the first!
          </p>
        )}
      </div>

      {reportTarget && (
        <ReportModal
          target={reportTarget}
          onClose={() => setReportTarget(null)}
        />
      )}

      {confirmDelete && (
        <ConfirmModal
          title="Delete Comment"
          message="Delete this comment permanently?"
          confirmLabel="Delete"
          loading={deleting}
          onConfirm={handleDelete}
          onCancel={() => setConfirmDelete(null)}
        />
      )}
    </div>
  )
}
