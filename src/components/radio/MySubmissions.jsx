import { useCallback, useEffect, useRef, useState } from 'react'
import { collection, query, where, orderBy, limit, onSnapshot, doc, updateDoc } from 'firebase/firestore'
import { formatDistanceToNow } from 'date-fns'
import { Radio, Clock, Ban, Trash2, RotateCcw, Mail } from 'lucide-react'
import { db } from '../../firebase/config'
import { useAuth } from '../../contexts/AuthContext'
import { useToast } from '../../contexts/ToastContext'
import { useRadio } from '../../contexts/RadioContext'
import { fetchCreatorPosts } from '../../services/catalog'
import { submissionStatus } from '../../radio/station'
import { formatClock } from '../../radio/schedule'
import { getArtistName, tsToMillis } from '../../utils/tracks'
import { deleteAudioPost } from '../../utils/deleteAudioPost'
import ConfirmModal from '../ui/ConfirmModal'

const STATUS = {
  on_air: { label: 'On air', icon: Radio, cls: 'is-on-air' },
  pending: { label: 'Waiting for review', icon: Clock, cls: 'is-pending' },
  declined: { label: 'Not approved', icon: Ban, cls: 'is-declined' },
}

function when(ts) {
  const ms = tsToMillis(ts)
  if (!ms) return ''
  try { return formatDistanceToNow(new Date(ms), { addSuffix: true }) } catch { return '' }
}

function StationMessages({ uid }) {
  const [messages, setMessages] = useState(null)
  const marked = useRef(new Set())

  useEffect(() => {
    // Same query (and existing index) as the old notifications page.
    const q = query(collection(db, 'notifications'), where('recipientUid', '==', uid), orderBy('createdAt', 'desc'), limit(30))
    return onSnapshot(q, snap => {
      const list = snap.docs.map(d => ({ id: d.id, ...d.data() }))
      setMessages(list)
      // Opening this page counts as reading them (clears the badge).
      list.forEach(n => {
        if (n.read || marked.current.has(n.id)) return
        marked.current.add(n.id)
        updateDoc(doc(db, 'notifications', n.id), { read: true }).catch(() => marked.current.delete(n.id))
      })
    }, () => setMessages([]))
  }, [uid])

  const radio = (messages || []).filter(n => typeof n.type === 'string' && n.type.indexOf('radio_') === 0)
  if (!radio.length) return null
  return (
    <section className="panel station-messages" aria-label="Messages from the station">
      <h2 className="panel__title"><Mail size={16} aria-hidden="true" /> Messages from the station</h2>
      <ul className="station-messages__list">
        {radio.slice(0, 10).map(n => (
          <li key={n.id} className={`station-message${n.read ? '' : ' is-unread'}`}>
            <span className="station-message__text">
              <strong>“{n.audioTitle || 'Your song'}”</strong> {n.message || ''}
            </span>
            <span className="station-message__time">{when(n.createdAt)}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** The signed-in artist's submissions and where each one stands. */
export default function MySubmissions() {
  const { user } = useAuth()
  const toast = useToast()
  const { station, stationReady } = useRadio()
  const [posts, setPosts] = useState(null)
  const [error, setError] = useState(false)
  const [confirm, setConfirm] = useState(null)
  const [deleting, setDeleting] = useState(null)
  const uid = user ? user.uid : null

  const load = useCallback(() => {
    if (!uid) return
    setError(false)
    fetchCreatorPosts(uid, { includeHidden: true, size: 200 })
      .then(list => setPosts(list))
      .catch(() => setError(true))
  }, [uid])

  useEffect(() => { load() }, [load])

  async function remove(post) {
    setConfirm(null)
    setDeleting(post.id)
    await deleteAudioPost(post, {
      onSuccess: () => {
        setPosts(list => (list || []).filter(p => p.id !== post.id))
        toast.success('Song deleted.')
      },
      onError: msg => toast.error(msg),
    })
    setDeleting(null)
  }

  if (!uid) return null

  const counts = { on_air: 0, pending: 0, declined: 0 }
  const rows = (posts || []).map(p => {
    const status = stationReady ? submissionStatus(station, p) : 'pending'
    counts[status] += 1
    return { post: p, status }
  })

  return (
    <div className="my-submissions">
      <StationMessages uid={uid} />

      <section className="panel">
        <div className="my-submissions__head">
          <h2 className="panel__title">My submissions</h2>
          {posts && posts.length > 0 && (
            <p className="text-muted my-submissions__counts">
              {counts.on_air} on air · {counts.pending} waiting · {counts.declined} not approved
            </p>
          )}
        </div>

        {error && (
          <div className="notice notice--error">
            Your submissions couldn’t be loaded.{' '}
            <button type="button" className="link-btn" onClick={load}><RotateCcw size={13} /> Try again</button>
          </div>
        )}
        {!posts && !error && <div className="page-center page-center--inline"><div className="spinner" aria-label="Loading your submissions" /></div>}
        {posts && posts.length === 0 && <p className="text-muted">You haven’t submitted any songs yet.</p>}

        {rows.length > 0 && (
          <ul className="submission-list">
            {rows.map(({ post, status }) => {
              const s = STATUS[status]
              const Icon = s.icon
              return (
                <li key={post.id} className="submission">
                  <div className="submission__info">
                    <span className="submission__title">{post.title}</span>
                    <span className="submission__meta">
                      {getArtistName(post)}
                      {post.albumName ? ` · ${post.albumName}` : ''}
                      {post.duration ? ` · ${formatClock(post.duration)}` : ''}
                      {post.createdAt ? ` · sent ${when(post.createdAt)}` : ''}
                    </span>
                  </div>
                  <span className={`status-chip ${s.cls}`}><Icon size={12} aria-hidden="true" /> {s.label}</span>
                  <button
                    type="button"
                    className="btn btn-icon btn-ghost submission__delete"
                    onClick={() => setConfirm({ post, status })}
                    disabled={deleting === post.id}
                    aria-label={`Delete “${post.title}”`}
                    title="Delete"
                  >
                    {deleting === post.id ? <span className="spinner spinner--sm" /> : <Trash2 size={15} />}
                  </button>
                </li>
              )
            })}
          </ul>
        )}
        <p className="field-hint">Every song is reviewed by the station. You’ll get a message here when a decision is made.</p>
      </section>

      {confirm && (
        <ConfirmModal
          title="Delete this song?"
          message={confirm.status === 'on_air'
            ? `“${confirm.post.title}” is on air. Deleting it removes the file, and the radio will stop playing it.`
            : `“${confirm.post.title}” and its file will be deleted. This can’t be undone.`}
          confirmLabel="Delete"
          onConfirm={() => remove(confirm.post)}
          onCancel={() => setConfirm(null)}
        />
      )}
    </div>
  )
}
