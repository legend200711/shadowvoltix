import { useState, useEffect } from 'react'
import { collection, query, onSnapshot, orderBy, limit, where, doc, updateDoc, deleteDoc, getDocs, serverTimestamp, addDoc } from 'firebase/firestore'
import { db } from '../firebase/config'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'
import { useNavigate } from 'react-router-dom'
import { Shield, Music, Trash2, EyeOff, Eye, Ban, Search } from 'lucide-react'
import { formatDistanceToNow } from 'date-fns'
import ConfirmModal from '../components/ui/ConfirmModal'

const WORKER_URL = 'https://shadow-nexus-dj-upload.nthntjrn.workers.dev'

async function deleteFromR2(key) {
  if (!key) return
  try {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 15000)
    await fetch(`${WORKER_URL}/${key}`, { method: 'DELETE', signal: controller.signal })
    clearTimeout(timeout)
  } catch {}
}
import TopBar from '../components/layout/TopBar'

const TABS = ['Dashboard', 'Audio', 'Comments', 'Reports', 'Users']

export default function AdminPage() {
  const { user, isOwner, loading: authLoading } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const [activeTab, setActiveTab] = useState('Dashboard')
  const [stats, setStats] = useState({ users: 0, audio: 0, comments: 0, likes: 0, reports: 0 })
  const [audioPosts, setAudioPosts] = useState([])
  const [reports, setReports] = useState([])
  const [users, setUsers] = useState([])
  const [audioSearch, setAudioSearch] = useState('')
  const [loadingData, setLoadingData] = useState(true)
  const [confirmDeletePost, setConfirmDeletePost] = useState(null) // post pending delete
  const [deletingPost, setDeletingPost] = useState(false)

  // Auth guard
  useEffect(() => {
    if (!authLoading && (!user || !isOwner)) {
      navigate('/')
    }
  }, [user, isOwner, authLoading, navigate])

  // Load dashboard stats
  useEffect(() => {
    if (!isOwner) return

    // Stats from counts (approximate with queries)
    async function loadStats() {
      try {
        const [uSnap, aSnap, rSnap] = await Promise.all([
          getDocs(query(collection(db, 'users'), limit(1000))),
          getDocs(query(collection(db, 'audioPosts'), limit(1000))),
          getDocs(query(collection(db, 'reports'), where('status', '==', 'pending')))
        ])
        setStats({
          users: uSnap.size,
          audio: aSnap.size,
          reports: rSnap.size,
        })
        setLoadingData(false)
      } catch { setLoadingData(false) }
    }
    loadStats()

    // Live audio feed
    const audioQ = query(collection(db, 'audioPosts'), orderBy('createdAt', 'desc'), limit(50))
    const audioUnsub = onSnapshot(audioQ, snap => {
      setAudioPosts(snap.docs.map(d => ({ id: d.id, ...d.data() })))
    })

    // Live reports
    const repQ = query(collection(db, 'reports'), orderBy('reportedAt', 'desc'), limit(100))
    const repUnsub = onSnapshot(repQ, snap => {
      setReports(snap.docs.map(d => ({ id: d.id, ...d.data() })))
    })

    // Users
    const userQ = query(collection(db, 'users'), orderBy('joinedAt', 'desc'), limit(100))
    const userUnsub = onSnapshot(userQ, snap => {
      setUsers(snap.docs.map(d => ({ id: d.id, ...d.data() })))
    })

    return () => { audioUnsub(); repUnsub(); userUnsub() }
  }, [isOwner])

  function promptDeleteAudio(post) {
    setConfirmDeletePost(post)
  }

  async function deleteAudio() {
    if (!confirmDeletePost) return
    setDeletingPost(true)
    try {
      if (confirmDeletePost.r2AudioKey) await deleteFromR2(confirmDeletePost.r2AudioKey)
      if (confirmDeletePost.r2CoverKey) await deleteFromR2(confirmDeletePost.r2CoverKey)
      await deleteDoc(doc(db, 'audioPosts', confirmDeletePost.id))
      await logAction('delete_audio', confirmDeletePost.id, 'Deleted by admin')
      toast.success('Audio deleted.')
      setConfirmDeletePost(null)
    } catch {
      toast.error('Failed to delete.')
    } finally {
      setDeletingPost(false)
    }
  }

  async function hideAudio(post, hidden) {
    try {
      await updateDoc(doc(db, 'audioPosts', post.id), { hidden })
      await logAction(hidden ? 'hide_audio' : 'restore_audio', post.id, hidden ? 'Hidden by admin' : 'Restored by admin')
      toast.success(hidden ? 'Audio hidden.' : 'Audio restored.')
    } catch { toast.error('Failed to update.') }
  }

  async function resolveReport(reportId, action) {
    try {
      await updateDoc(doc(db, 'reports', reportId), {
        status: action,
        resolvedBy: user.uid,
        resolvedAt: serverTimestamp()
      })
      toast.success('Report resolved.')
    } catch { toast.error('Failed to resolve report.') }
  }

  async function disableUser(uid, disabled) {
    try {
      await updateDoc(doc(db, 'users', uid), { disabled })
      await logAction(disabled ? 'disable_user' : 'enable_user', uid, disabled ? 'Disabled by admin' : 'Enabled by admin')
      toast.success(disabled ? 'User disabled.' : 'User enabled.')
    } catch { toast.error('Failed to update user.') }
  }

  async function logAction(action, contentId, reason) {
    await addDoc(collection(db, 'moderationLogs'), {
      moderator: user.uid,
      action,
      contentId,
      reason,
      timestamp: serverTimestamp()
    }).catch(() => {})
  }

  if (authLoading) {
    return <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '60vh' }}><div className="spinner" /></div>
  }

  if (!isOwner) return null

  const filteredAudio = audioSearch
    ? audioPosts.filter(p => p.title?.toLowerCase().includes(audioSearch.toLowerCase()) || p.creatorName?.toLowerCase().includes(audioSearch.toLowerCase()))
    : audioPosts

  return (
    <div className="page-enter">
      <TopBar />
      <div className="container" style={{ paddingTop: '1rem' }}>

        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1.25rem', padding: '1rem', background: 'var(--bg-card)', borderRadius: 'var(--radius-md)', border: '1px solid rgba(124,58,237,0.3)' }}>
          <Shield size={24} style={{ color: '#a78bfa' }} />
          <div>
            <div style={{ fontFamily: 'var(--font-brand)', fontSize: '0.9rem', letterSpacing: '0.1em', color: '#a78bfa' }}>DJ CONTROL CENTER</div>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Admin access only</div>
          </div>
          {stats.reports > 0 && (
            <div style={{ marginLeft: 'auto', background: 'var(--danger)', color: '#fff', borderRadius: 20, padding: '0.2rem 0.6rem', fontSize: '0.75rem', fontWeight: 700 }}>
              {stats.reports} pending
            </div>
          )}
        </div>

        {/* Tabs */}
        <div className="admin-tab-bar" style={{ marginBottom: '1rem' }}>
          {TABS.map(tab => (
            <button key={tab} className={`admin-tab ${activeTab === tab ? 'active' : ''}`} onClick={() => setActiveTab(tab)}>
              {tab}
              {tab === 'Reports' && stats.reports > 0 && (
                <span style={{ marginLeft: '0.35rem', background: 'var(--danger)', color: '#fff', borderRadius: 10, padding: '0 0.35rem', fontSize: '0.6rem' }}>
                  {stats.reports}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* Dashboard */}
        {activeTab === 'Dashboard' && (
          <div>
            <div className="stat-grid" style={{ marginBottom: '1.5rem' }}>
              {[
                { value: stats.users, label: 'Users', icon: '👥' },
                { value: stats.audio, label: 'Audio Posts', icon: '🎧' },
                { value: reports.filter(r => r.status === 'pending').length, label: 'Pending Reports', icon: '🚩' },
                { value: audioPosts.filter(p => p.hidden).length, label: 'Hidden Posts', icon: '🙈' },
              ].map(s => (
                <div key={s.label} className="stat-card">
                  <div style={{ fontSize: '1.5rem', marginBottom: '0.25rem' }}>{s.icon}</div>
                  <div className="stat-card__value">{s.value}</div>
                  <div className="stat-card__label">{s.label}</div>
                </div>
              ))}
            </div>

            <div className="section-header"><span className="section-title">🕒 <span>Recent Uploads</span></span></div>
            {audioPosts.slice(0, 5).map(post => (
              <AdminAudioRow key={post.id} post={post} onDelete={() => promptDeleteAudio(post)} onHide={hide => hideAudio(post, hide)} />
            ))}
          </div>
        )}

        {/* Audio Management */}
        {activeTab === 'Audio' && (
          <div>
            <div className="search-bar" style={{ marginBottom: '1rem' }}>
              <Search size={16} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
              <input
                type="text"
                placeholder="Search by title or creator…"
                value={audioSearch}
                onChange={e => setAudioSearch(e.target.value)}
              />
            </div>
            {filteredAudio.map(post => (
              <AdminAudioRow key={post.id} post={post} onDelete={() => promptDeleteAudio(post)} onHide={hide => hideAudio(post, hide)} />
            ))}
          </div>
        )}

        {/* Reports */}
        {activeTab === 'Reports' && (
          <div>
            {reports.length === 0 && <p style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-secondary)' }}>No reports.</p>}
            {reports.map(report => (
              <div key={report.id} className="card" style={{ padding: '0.875rem', marginBottom: '0.75rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem' }}>
                  <span className={`badge ${report.status === 'pending' ? 'badge-blue' : 'badge-purple'}`} style={{ fontSize: '0.6rem' }}>
                    {report.status}
                  </span>
                  <span style={{ fontSize: '0.78rem', fontWeight: 600 }}>{report.reason}</span>
                  <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginLeft: 'auto' }}>
                    {report.reportedAt?.toDate ? formatDistanceToNow(report.reportedAt.toDate(), { addSuffix: true }) : ''}
                  </span>
                </div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '0.5rem' }}>
                  Type: {report.type} · ID: {report.id?.slice(0,10)}…
                </div>
                {report.details && (
                  <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '0.5rem', background: 'var(--bg-surface)', padding: '0.5rem', borderRadius: 6 }}>
                    "{report.details}"
                  </p>
                )}
                {report.status === 'pending' && (
                  <div style={{ display: 'flex', gap: '0.5rem' }}>
                    <button className="btn btn-ghost" style={{ fontSize: '0.75rem', padding: '0.35rem 0.7rem' }} onClick={() => resolveReport(report.id, 'reviewed_keep')}>✓ Keep</button>
                    <button className="btn btn-danger" style={{ fontSize: '0.75rem', padding: '0.35rem 0.7rem' }} onClick={() => resolveReport(report.id, 'reviewed_action')}>⚠ Take Action</button>
                    <button className="btn btn-ghost" style={{ fontSize: '0.75rem', padding: '0.35rem 0.7rem', color: 'var(--text-muted)' }} onClick={() => resolveReport(report.id, 'dismissed')}>Dismiss</button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Users */}
        {activeTab === 'Users' && (
          <div>
            {users.map(u => (
              <div key={u.id} className="card" style={{ padding: '0.875rem', marginBottom: '0.75rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <img
                    src={u.photoURL || `https://ui-avatars.com/api/?name=${encodeURIComponent(u.displayName||'U')}&background=1a1a2e&color=00aaff&bold=true`}
                    className="avatar avatar-sm"
                    alt={u.displayName}
                  />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: '0.875rem', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {u.displayName}
                    </div>
                    <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                      {u.audioCount || 0} sounds · joined {u.joinedAt?.toDate ? formatDistanceToNow(u.joinedAt.toDate(), { addSuffix: true }) : ''}
                    </div>
                  </div>
                  {u.disabled && <span className="badge badge-purple" style={{ fontSize: '0.6rem' }}>Disabled</span>}
                  <button
                    className={`btn ${u.disabled ? 'btn-ghost' : 'btn-danger'}`}
                    style={{ fontSize: '0.72rem', padding: '0.3rem 0.6rem' }}
                    onClick={() => disableUser(u.id, !u.disabled)}
                  >
                    <Ban size={12} /> {u.disabled ? 'Enable' : 'Disable'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Comments */}
        {activeTab === 'Comments' && (
          <div>
            <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
              Navigate to individual audio posts to manage comments, or use the Reports tab to review flagged comments.
            </p>
            <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>
              💬 Comment management is available on each audio post page.
            </div>
          </div>
        )}
      </div>

      {confirmDeletePost && (
        <ConfirmModal
          title="Delete Audio Post"
          message={`Delete "${confirmDeletePost.title}"? This will permanently remove the audio file and cannot be undone.`}
          confirmLabel="Delete"
          loading={deletingPost}
          onConfirm={deleteAudio}
          onCancel={() => setConfirmDeletePost(null)}
        />
      )}
    </div>
  )
}

function AdminAudioRow({ post, onDelete, onHide }) {
  return (
    <div className="card" style={{ padding: '0.875rem', marginBottom: '0.75rem' }}>
      <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'flex-start' }}>
        {post.coverURL
          ? <img src={post.coverURL} alt="" style={{ width: 48, height: 48, objectFit: 'cover', borderRadius: 6, flexShrink: 0 }} />
          : <div style={{ width: 48, height: 48, background: 'var(--bg-surface)', borderRadius: 6, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <Music size={18} style={{ color: 'var(--neon-blue)' }} />
            </div>
        }
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: '0.85rem', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {post.title}
          </div>
          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
            by {post.creatorName} · {post.likeCount || 0} likes
            {post.hidden && <span style={{ marginLeft: '0.35rem', color: 'var(--warning)' }}>• Hidden</span>}
          </div>
        </div>
        <div style={{ display: 'flex', gap: '0.35rem', flexShrink: 0 }}>
          <button
            className="btn btn-ghost"
            style={{ padding: '0.3rem 0.5rem', fontSize: '0.72rem', width: 34, height: 34 }}
            onClick={() => onHide(!post.hidden)}
            title={post.hidden ? 'Restore' : 'Hide'}
          >
            {post.hidden ? <Eye size={14} /> : <EyeOff size={14} />}
          </button>
          <button
            className="btn btn-danger"
            style={{ padding: '0.3rem 0.5rem', fontSize: '0.72rem', width: 34, height: 34 }}
            onClick={onDelete}
            title="Delete"
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>
    </div>
  )
}
