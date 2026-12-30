import { useState, useEffect } from 'react'
import {
  collection, query, onSnapshot, orderBy, limit, where,
  doc, updateDoc, getDocs, serverTimestamp, addDoc,
  setDoc, Timestamp
} from 'firebase/firestore'
import { db } from '../firebase/config'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'
import { useNavigate } from 'react-router-dom'
import {
  Shield, Music, Trash2, EyeOff, Eye, Ban,
  Search, Flag, Users, BarChart2, FileText,
  CheckCircle, XCircle, AlertTriangle, Clock,
  ChevronDown, ChevronUp, MessageSquare, Settings,
  RefreshCw, Globe, Zap, Radio
} from 'lucide-react'
import { formatDistanceToNow, format, subDays } from 'date-fns'
import ConfirmModal from '../components/ui/ConfirmModal'
import Avatar from '../components/common/Avatar'
import { deleteAudioPost } from '../utils/deleteAudioPost'
import { getArtistName } from '../utils/tracks'
import RadioAdmin from '../components/admin/RadioAdmin'
import { forgetPost, keepOffAir } from '../radio/stationAdmin'

const OWNER_EMAIL = 'christijerina46@gmail.com'

const TABS = [
  { id: 'radio',     label: 'Radio',       icon: Radio },
  { id: 'dashboard', label: 'Overview',    icon: BarChart2 },
  { id: 'reports',   label: 'Reports',     icon: Flag },
  { id: 'audio',     label: 'Audio',       icon: Music },
  { id: 'users',     label: 'Users',       icon: Users },
  { id: 'logs',      label: 'Mod Log',     icon: FileText },
  { id: 'update',    label: 'App Update',  icon: Globe },
  { id: 'settings',  label: 'Settings',    icon: Settings },
]

// Build-time version available in admin panel
const CURRENT_BUILD_VERSION =
  typeof __SHADOWVOLTIX_VERSION__ !== 'undefined'
    ? __SHADOWVOLTIX_VERSION__
    : 'dev'

const STATUS_COLORS = {
  pending:          '#ffaa00',
  under_review:     '#00aaff',
  resolved:         '#00ff88',
  rejected:         '#888',
  reviewed_keep:    '#00ff88',
  reviewed_action:  '#ff3366',
  dismissed:        '#888',
}

const STATUS_LABELS = {
  pending:          'Pending',
  under_review:     'Under Review',
  resolved:         'Resolved',
  rejected:         'Rejected',
  reviewed_keep:    'Kept',
  reviewed_action:  'Action Taken',
  dismissed:        'Dismissed',
}

export default function AdminPage() {
  const { user, isOwner, loading: authLoading } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()

  const [activeTab, setActiveTab] = useState('radio')
  const [stats, setStats]         = useState({ users: 0, newUsers7d: 0, audio: 0, recentAudio7d: 0, pendingReports: 0, hiddenAudio: 0, resolvedReports: 0, totalReports: 0, moderationActions: 0 })
  const [audioPosts, setAudioPosts] = useState([])
  const [reports, setReports]       = useState([])
  const [users, setUsers]           = useState([])
  const [logs, setLogs]             = useState([])
  const [audioSearch, setAudioSearch] = useState('')
  const [userSearch, setUserSearch]   = useState('')
  const [reportFilter, setReportFilter] = useState('all')
  const [expandedReport, setExpandedReport] = useState(null)
  const [confirmDeletePost, setConfirmDeletePost] = useState(null)
  const [deletingPost, setDeletingPost] = useState(false)

  // ── Global App Update state ────────────────────────────────────────────
  const [versionDoc, setVersionDoc]       = useState(null)
  const [forceUpdating, setForceUpdating] = useState(false)

  // Double-check: redirect anyone who isn't the owner
  useEffect(() => {
    if (!authLoading && (!user || !isOwner || user.email !== OWNER_EMAIL)) {
      navigate('/')
    }
  }, [user, isOwner, authLoading, navigate])

  // Subscribe to live data
  useEffect(() => {
    if (!isOwner || !user || user.email !== OWNER_EMAIL) return

    // Aggregate stats
    async function loadStats() {
      try {
        const sevenDaysAgo = Timestamp.fromDate(subDays(new Date(), 7))
        const [uSnap, aSnap, rAllSnap, rPendSnap, uNewSnap, aRecentSnap, logsSnap] = await Promise.all([
          getDocs(query(collection(db, 'users'), limit(1000))),
          getDocs(query(collection(db, 'audioPosts'), limit(1000))),
          getDocs(query(collection(db, 'reports'), limit(1000))),
          getDocs(query(collection(db, 'reports'), where('status', '==', 'pending'))),
          getDocs(query(collection(db, 'users'), where('joinedAt', '>=', sevenDaysAgo))),
          getDocs(query(collection(db, 'audioPosts'), where('createdAt', '>=', sevenDaysAgo))),
          getDocs(query(collection(db, 'moderationLogs'), limit(1000))),
        ])
        const hiddenCount = aSnap.docs.filter(d => d.data().hidden).length
        setStats({
          users:            uSnap.size,
          newUsers7d:       uNewSnap.size,
          audio:            aSnap.size,
          recentAudio7d:    aRecentSnap.size,
          totalReports:     rAllSnap.size,
          pendingReports:   rPendSnap.size,
          hiddenAudio:      hiddenCount,
          resolvedReports:  rAllSnap.docs.filter(d => !['pending','under_review'].includes(d.data().status)).length,
          moderationActions: logsSnap.size,
        })
      } catch {}
    }
    loadStats()

    const audioUnsub = onSnapshot(
      query(collection(db, 'audioPosts'), orderBy('createdAt', 'desc'), limit(100)),
      snap => setAudioPosts(snap.docs.map(d => ({ id: d.id, ...d.data() })))
    )
    const repUnsub = onSnapshot(
      query(collection(db, 'reports'), orderBy('reportedAt', 'desc'), limit(200)),
      snap => setReports(snap.docs.map(d => ({ id: d.id, ...d.data() })))
    )
    const userUnsub = onSnapshot(
      query(collection(db, 'users'), orderBy('joinedAt', 'desc'), limit(200)),
      snap => setUsers(snap.docs.map(d => ({ id: d.id, ...d.data() })))
    )
    const logUnsub = onSnapshot(
      query(collection(db, 'moderationLogs'), orderBy('timestamp', 'desc'), limit(100)),
      snap => setLogs(snap.docs.map(d => ({ id: d.id, ...d.data() })))
    )
    // Live subscription to the version control document
    const versionUnsub = onSnapshot(
      doc(db, 'appConfig', 'versionControl'),
      snap => setVersionDoc(snap.exists() ? { id: snap.id, ...snap.data() } : null),
      () => {}
    )

    return () => { audioUnsub(); repUnsub(); userUnsub(); logUnsub(); versionUnsub() }
  }, [isOwner, user])

  // ── Moderation helpers ──────────────────────────────────────────────

  async function logAction(action, contentId, note = '') {
    await addDoc(collection(db, 'moderationLogs'), {
      moderatorUid:   user.uid,
      moderatorEmail: user.email,
      action,
      contentId,
      note,
      timestamp: serverTimestamp(),
    }).catch(() => {})
  }

  async function updateReport(reportId, fields, logNote) {
    try {
      await updateDoc(doc(db, 'reports', reportId), {
        ...fields,
        resolvedBy:    user.uid,
        resolvedAt:    serverTimestamp(),
      })
      if (logNote) await logAction(fields.status || 'update_report', reportId, logNote)
      toast.success('Report updated.')
    } catch { toast.error('Failed to update report.') }
  }

  async function saveModNote(report, note) {
    try {
      await updateDoc(doc(db, 'reports', report.id), { moderationNote: note })
      await logAction('add_moderation_note', report.id, note)
      toast.success('Note saved.')
    } catch { toast.error('Failed to save note.') }
  }

  async function deleteAudioConfirmed() {
    if (!confirmDeletePost) return
    setDeletingPost(true)
    // Shared helper: R2 files (via the existing Worker), the Firestore doc,
    // the creator's upload count and unused album artwork.
    let failed = null
    await deleteAudioPost(confirmDeletePost, { onError: msg => { failed = msg } })
    if (failed) {
      toast.error(failed)
      setDeletingPost(false)
      return
    }
    // A deleted song can't stay on the radio.
    await forgetPost(confirmDeletePost.id).catch(err => console.warn('[Admin] station cleanup failed', err && err.code))
    try {
      await logAction('delete_audio', confirmDeletePost.id, `Deleted by admin: ${confirmDeletePost.title}`)
    } catch { /* logging is best effort */ }
    toast.success('Audio deleted.')
    setConfirmDeletePost(null)
    setDeletingPost(false)
  }

  async function hideAudio(post, hidden) {
    try {
      await updateDoc(doc(db, 'audioPosts', post.id), { hidden })
      // Hidden by moderation → off the air (and out of the review queue).
      if (hidden) await keepOffAir(post).catch(err => console.warn('[Admin] station update failed', err && err.code))
      await logAction(hidden ? 'hide_audio' : 'restore_audio', post.id, post.title)
      toast.success(hidden ? 'Audio hidden.' : 'Audio restored.')
    } catch { toast.error('Failed to update.') }
  }

  async function disableUser(uid, disabled) {
    try {
      await updateDoc(doc(db, 'users', uid), { disabled })
      await logAction(disabled ? 'disable_user' : 'enable_user', uid)
      toast.success(disabled ? 'User disabled.' : 'User enabled.')
    } catch { toast.error('Failed to update user.') }
  }

  // ── Global App Update helpers ──────────────────────────────────────────

  /**
   * Publish a new requiredVersion to Firestore. All connected clients will
   * detect the mismatch within seconds and reload to the latest build.
   * Only the owner may call this (enforced both client-side and by Firestore rules).
   */
  async function forceGlobalUpdate() {
    if (!isOwner || user?.email !== OWNER_EMAIL) return
    setForceUpdating(true)
    try {
      const newRequired = CURRENT_BUILD_VERSION
      await setDoc(doc(db, 'appConfig', 'versionControl'), {
        requiredVersion: newRequired,
        deployedAt:      serverTimestamp(),
        deployedBy:      user.uid,
        forceUpdate:     true,
      }, { merge: true })
      await logAction('force_global_update', 'appConfig/versionControl', `Set requiredVersion to ${newRequired}`)
      toast.success('Global update signal sent — clients will reload shortly.')
    } catch (err) {
      console.error('[Admin] forceGlobalUpdate error:', err)
      toast.error('Failed to publish update signal.')
    } finally {
      setForceUpdating(false)
    }
  }

  // ── Guards ──────────────────────────────────────────────────────────

  if (authLoading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '60vh' }}>
        <div className="spinner" />
      </div>
    )
  }

  if (!isOwner || !user || user.email !== OWNER_EMAIL) return null

  // ── Filtered data ───────────────────────────────────────────────────

  const filteredAudio = audioSearch
    ? audioPosts.filter(p =>
        p.title?.toLowerCase().includes(audioSearch.toLowerCase()) ||
        p.creatorName?.toLowerCase().includes(audioSearch.toLowerCase()) ||
        p.artistName?.toLowerCase().includes(audioSearch.toLowerCase()) ||
        p.albumName?.toLowerCase().includes(audioSearch.toLowerCase()))
    : audioPosts

  const filteredUsers = userSearch
    ? users.filter(u =>
        u.displayName?.toLowerCase().includes(userSearch.toLowerCase()))
    : users

  const filteredReports = reportFilter === 'all'
    ? reports
    : reports.filter(r => r.status === reportFilter)

  const pendingReports = reports.filter(r => r.status === 'pending')

  // ── Derived stat values ─────────────────────────────────────────────
  const reportsByCategory = reports.reduce((acc, r) => {
    acc[r.reason] = (acc[r.reason] || 0) + 1
    return acc
  }, {})

  // ──────────────────────────────────────────────────────────────────────
  // RENDER
  // ──────────────────────────────────────────────────────────────────────
  return (
    <div className="page-enter">
      <div className="container" style={{ paddingTop: '1rem', paddingBottom: '6rem' }}>

        {/* ── Header ── */}
        <div style={{
          display: 'flex', alignItems: 'center', gap: '0.75rem',
          marginBottom: '1.25rem', padding: '1rem',
          background: 'var(--bg-card)',
          borderRadius: 'var(--radius-md)',
          border: '1px solid rgba(124,58,237,0.4)',
        }}>
          <Shield size={24} style={{ color: '#a78bfa', flexShrink: 0 }} />
          <div>
            <div style={{ fontFamily: 'var(--font-brand)', fontSize: '0.85rem', letterSpacing: '0.1em', color: '#a78bfa' }}>
              OWNER / ADMIN CONTROL CENTER
            </div>
            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
              {user.email} · Owner access
            </div>
          </div>
          {pendingReports.length > 0 && (
            <div style={{
              marginLeft: 'auto', background: 'var(--danger)', color: '#fff',
              borderRadius: 20, padding: '0.2rem 0.65rem',
              fontSize: '0.72rem', fontWeight: 700, flexShrink: 0,
            }}>
              {pendingReports.length} pending
            </div>
          )}
        </div>

        {/* ── Tab bar ── */}
        <div className="admin-tab-bar" style={{ marginBottom: '1.25rem', overflowX: 'auto' }}>
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              className={`admin-tab ${activeTab === id ? 'active' : ''}`}
              onClick={() => setActiveTab(id)}
              style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', whiteSpace: 'nowrap' }}
            >
              <Icon size={13} />
              {label}
              {id === 'reports' && pendingReports.length > 0 && (
                <span style={{
                  background: 'var(--danger)', color: '#fff',
                  borderRadius: 10, padding: '0 0.35rem',
                  fontSize: '0.6rem', fontWeight: 700,
                }}>
                  {pendingReports.length}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* ══════════ OVERVIEW TAB ══════════ */}
        {activeTab === 'radio' && <RadioAdmin />}

        {activeTab === 'dashboard' && (
          <div>
            {/* Stat grid */}
            <div className="stat-grid" style={{ marginBottom: '1.5rem' }}>
              {[
                { value: stats.users,             label: 'Total Users',         icon: '👥' },
                { value: stats.newUsers7d,        label: 'New Users (7d)',       icon: '🆕' },
                { value: stats.audio,             label: 'Total Audio',          icon: '🎧' },
                { value: stats.recentAudio7d,     label: 'Recent Audio (7d)',    icon: '🎵' },
                { value: stats.pendingReports,    label: 'Pending Reports',      icon: '🚩', danger: stats.pendingReports > 0 },
                { value: stats.totalReports,      label: 'Total Reports',        icon: '📋' },
                { value: stats.resolvedReports,   label: 'Resolved',             icon: '✅' },
                { value: stats.hiddenAudio,       label: 'Hidden Posts',         icon: '🙈' },
                { value: stats.moderationActions, label: 'Mod Actions',          icon: '🛡️' },
              ].map(s => (
                <div key={s.label} className="stat-card" style={s.danger ? { borderColor: 'rgba(255,51,102,0.4)' } : {}}>
                  <div style={{ fontSize: '1.4rem', marginBottom: '0.2rem' }}>{s.icon}</div>
                  <div className="stat-card__value" style={s.danger ? { color: 'var(--danger)' } : {}}>{s.value}</div>
                  <div className="stat-card__label">{s.label}</div>
                </div>
              ))}
            </div>

            {/* Reports by category */}
            {Object.keys(reportsByCategory).length > 0 && (
              <>
                <SectionHeader title="Reports by Category" />
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', marginBottom: '1.5rem' }}>
                  {Object.entries(reportsByCategory)
                    .sort((a, b) => b[1] - a[1])
                    .map(([reason, count]) => (
                      <div key={reason} style={{
                        display: 'flex', alignItems: 'center', gap: '0.75rem',
                        padding: '0.5rem 0.75rem',
                        background: 'var(--bg-card)', borderRadius: 8,
                        border: '1px solid var(--border)',
                      }}>
                        <span style={{ flex: 1, fontSize: '0.82rem' }}>{reason}</span>
                        <span style={{
                          fontFamily: 'var(--font-brand)', fontSize: '0.8rem',
                          color: 'var(--neon-blue)', fontWeight: 700,
                        }}>{count}</span>
                      </div>
                    ))}
                </div>
              </>
            )}

            {/* Recent uploads */}
            <SectionHeader title="Recent Uploads" />
            {audioPosts.slice(0, 5).map(post => (
              <AdminAudioRow
                key={post.id}
                post={post}
                onDelete={() => setConfirmDeletePost(post)}
                onHide={h => hideAudio(post, h)}
              />
            ))}

            {/* Pending reports preview */}
            {pendingReports.length > 0 && (
              <>
                <SectionHeader title="Pending Reports" />
                {pendingReports.slice(0, 3).map(r => (
                  <ReportRow
                    key={r.id}
                    report={r}
                    expanded={expandedReport === r.id}
                    onToggle={() => setExpandedReport(v => v === r.id ? null : r.id)}
                    onUpdateStatus={(status, note) => updateReport(r.id, { status }, note)}
                    onSaveNote={note => saveModNote(r, note)}
                    onHideContent={() => {
                      if (r.type === 'audio' && r.contentId) hideAudio({ id: r.contentId }, true)
                    }}
                  />
                ))}
                {pendingReports.length > 3 && (
                  <button
                    className="btn btn-ghost w-full"
                    style={{ fontSize: '0.82rem', marginTop: '0.5rem' }}
                    onClick={() => setActiveTab('reports')}
                  >
                    View all {pendingReports.length} pending reports →
                  </button>
                )}
              </>
            )}
          </div>
        )}

        {/* ══════════ REPORTS TAB ══════════ */}
        {activeTab === 'reports' && (
          <div>
            {/* Filter bar */}
            <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem', flexWrap: 'wrap' }}>
              {['all', 'pending', 'under_review', 'reviewed_action', 'reviewed_keep', 'dismissed'].map(f => (
                <button
                  key={f}
                  onClick={() => setReportFilter(f)}
                  className="btn btn-ghost"
                  style={{
                    fontSize: '0.72rem', padding: '0.3rem 0.65rem',
                    background: reportFilter === f ? 'rgba(0,170,255,0.15)' : 'transparent',
                    borderColor: reportFilter === f ? 'var(--neon-blue)' : 'var(--border)',
                    color: reportFilter === f ? 'var(--neon-blue)' : 'var(--text-secondary)',
                  }}
                >
                  {STATUS_LABELS[f] || 'All'}
                  {f !== 'all' && (
                    <span style={{ marginLeft: '0.3rem', opacity: 0.7 }}>
                      ({reports.filter(r => r.status === f).length})
                    </span>
                  )}
                </button>
              ))}
            </div>

            {filteredReports.length === 0 && (
              <EmptyState icon="🚩" message="No reports in this category." />
            )}
            {filteredReports.map(r => (
              <ReportRow
                key={r.id}
                report={r}
                expanded={expandedReport === r.id}
                onToggle={() => setExpandedReport(v => v === r.id ? null : r.id)}
                onUpdateStatus={(status, note) => updateReport(r.id, { status }, note)}
                onSaveNote={note => saveModNote(r, note)}
                onHideContent={() => {
                  if (r.type === 'audio' && r.contentId) hideAudio({ id: r.contentId }, true)
                }}
              />
            ))}
          </div>
        )}

        {/* ══════════ AUDIO TAB ══════════ */}
        {activeTab === 'audio' && (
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
            {filteredAudio.length === 0 && <EmptyState icon="🎧" message="No audio posts found." />}
            {filteredAudio.map(post => (
              <AdminAudioRow
                key={post.id}
                post={post}
                onDelete={() => setConfirmDeletePost(post)}
                onHide={h => hideAudio(post, h)}
              />
            ))}
          </div>
        )}

        {/* ══════════ USERS TAB ══════════ */}
        {activeTab === 'users' && (
          <div>
            <div className="search-bar" style={{ marginBottom: '1rem' }}>
              <Search size={16} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
              <input
                type="text"
                placeholder="Search by display name…"
                value={userSearch}
                onChange={e => setUserSearch(e.target.value)}
              />
            </div>
            {filteredUsers.length === 0 && <EmptyState icon="👥" message="No users found." />}
            {filteredUsers.map(u => (
              <div key={u.id} className="card" style={{ padding: '0.875rem', marginBottom: '0.6rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <Avatar src={u.photoURL} name={u.displayName} size={32} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: '0.875rem', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {u.displayName}
                    </div>
                    <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                      {u.audioCount || 0} sounds ·{' '}
                      {u.joinedAt?.toDate ? formatDistanceToNow(u.joinedAt.toDate(), { addSuffix: true }) : 'unknown join date'}
                    </div>
                  </div>
                  {u.disabled && (
                    <span className="badge badge-purple" style={{ fontSize: '0.6rem', flexShrink: 0 }}>Disabled</span>
                  )}
                  <button
                    className={`btn ${u.disabled ? 'btn-ghost' : 'btn-danger'}`}
                    style={{ fontSize: '0.72rem', padding: '0.3rem 0.6rem', flexShrink: 0 }}
                    onClick={() => disableUser(u.id, !u.disabled)}
                  >
                    <Ban size={12} /> {u.disabled ? 'Enable' : 'Disable'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ══════════ MOD LOG TAB ══════════ */}
        {activeTab === 'logs' && (
          <div>
            {logs.length === 0 && <EmptyState icon="📋" message="No moderation actions yet." />}
            {logs.map(log => (
              <div key={log.id} className="card" style={{ padding: '0.75rem', marginBottom: '0.5rem' }}>
                <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'flex-start' }}>
                  <div style={{
                    width: 32, height: 32, borderRadius: '50%', flexShrink: 0,
                    background: 'rgba(124,58,237,0.2)', border: '1px solid rgba(167,139,250,0.3)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                  }}>
                    <Shield size={14} style={{ color: '#a78bfa' }} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                      <span style={{
                        fontFamily: 'var(--font-ui)', fontSize: '0.78rem', fontWeight: 700,
                        color: 'var(--neon-blue)', textTransform: 'uppercase', letterSpacing: '0.05em',
                      }}>
                        {log.action?.replace(/_/g, ' ')}
                      </span>
                      <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', marginLeft: 'auto' }}>
                        {log.timestamp?.toDate ? format(log.timestamp.toDate(), 'MMM d, yyyy HH:mm') : ''}
                      </span>
                    </div>
                    {log.contentId && (
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '0.1rem' }}>
                        Target: <code style={{ fontSize: '0.65rem', opacity: 0.8 }}>{log.contentId}</code>
                      </div>
                    )}
                    {log.note && (
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '0.25rem', fontStyle: 'italic' }}>
                        "{log.note}"
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ══════════ GLOBAL APP UPDATE TAB ══════════ */}
        {activeTab === 'update' && (
          <div>
            <SectionHeader title="🌎 Global App Update" />

            {/* Current version info */}
            <div className="card" style={{ padding: '1rem', marginBottom: '0.75rem', border: '1px solid rgba(0,170,255,0.25)' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'max-content 1fr', gap: '0.55rem 1rem', fontSize: '0.8rem' }}>
                <span style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-ui)', fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                  Current Build (this tab)
                </span>
                <code style={{ color: 'var(--neon-blue)', wordBreak: 'break-all', fontSize: '0.75rem' }}>
                  {CURRENT_BUILD_VERSION}
                </code>

                <span style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-ui)', fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                  Required Version (live)
                </span>
                <code style={{ color: versionDoc?.requiredVersion === CURRENT_BUILD_VERSION ? 'var(--success)' : 'var(--warning)', wordBreak: 'break-all', fontSize: '0.75rem' }}>
                  {versionDoc?.requiredVersion || <span style={{ color: 'var(--text-muted)' }}>not set</span>}
                </code>

                <span style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-ui)', fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                  Update Status
                </span>
                <span>
                  {!versionDoc?.requiredVersion ? (
                    <span style={{ color: 'var(--text-muted)', fontSize: '0.78rem' }}>—</span>
                  ) : versionDoc.requiredVersion === CURRENT_BUILD_VERSION ? (
                    <span style={{ color: 'var(--success)', fontSize: '0.78rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                      <CheckCircle size={13} /> Up to date
                    </span>
                  ) : (
                    <span style={{ color: 'var(--warning)', fontSize: '0.78rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                      <AlertTriangle size={13} /> This build is ahead of the deployed signal
                    </span>
                  )}
                </span>

                <span style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-ui)', fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                  Last Deployed
                </span>
                <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                  {versionDoc?.deployedAt?.toDate
                    ? format(versionDoc.deployedAt.toDate(), 'MMM d, yyyy HH:mm:ss')
                    : <span style={{ color: 'var(--text-muted)' }}>never</span>}
                </span>
              </div>
            </div>

            {/* Force update control */}
            <SectionHeader title="⚡ Force Global Update" />
            <div className="card" style={{ padding: '1rem', marginBottom: '0.75rem', border: '1px solid rgba(255,170,0,0.2)' }}>
              <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginBottom: '1rem', lineHeight: 1.7 }}>
                Publishing a force-update sets <code style={{ fontSize: '0.75rem' }}>requiredVersion</code> to{' '}
                <code style={{ fontSize: '0.75rem', color: 'var(--neon-blue)' }}>{CURRENT_BUILD_VERSION}</code>{' '}
                in Firestore. Every connected ShadowVoltix client will detect the change within seconds,
                trigger a service worker update, clear stale caches, and reload to the newest code.
              </p>
              <ul style={{ fontSize: '0.78rem', color: 'var(--text-muted)', paddingLeft: '1.2rem', lineHeight: 2, marginBottom: '1rem' }}>
                <li>Clients on the same version will NOT reload.</li>
                <li>Offline clients will update when connectivity returns.</li>
                <li>No infinite reload loops — each version is only applied once per session.</li>
              </ul>
              <button
                className="btn btn-primary"
                style={{
                  display: 'flex', alignItems: 'center', gap: '0.5rem',
                  background: 'linear-gradient(135deg, rgba(255,170,0,0.2), rgba(255,170,0,0.1))',
                  border: '1px solid rgba(255,170,0,0.5)',
                  color: '#ffaa00', fontFamily: 'var(--font-ui)',
                  letterSpacing: '0.08em', fontWeight: 700,
                  opacity: forceUpdating ? 0.6 : 1,
                  cursor: forceUpdating ? 'not-allowed' : 'pointer',
                }}
                disabled={forceUpdating}
                onClick={forceGlobalUpdate}
              >
                {forceUpdating
                  ? <><RefreshCw size={14} style={{ animation: 'spin 1s linear infinite' }} /> Publishing…</>
                  : <><Zap size={14} /> FORCE GLOBAL UPDATE</>}
              </button>
            </div>

            {/* How it works */}
            <SectionHeader title="How It Works" />
            <div className="card" style={{ padding: '1rem' }}>
              <ol style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', paddingLeft: '1.4rem', lineHeight: 2.2 }}>
                <li>Deploy a new build → each build gets a unique version stamp (git hash + timestamp).</li>
                <li>Click <strong>FORCE GLOBAL UPDATE</strong> → publishes the new version to Firestore.</li>
                <li>Every open ShadowVoltix tab receives the Firestore change in real-time.</li>
                <li>The client tells the waiting service worker to activate (SKIP_WAITING).</li>
                <li>The new SW activates, deletes all stale caches, broadcasts SW_UPDATED.</li>
                <li>The tab reloads — loads fresh hashed JS/CSS/HTML from the new precache.</li>
                <li>PWA installs on Android/iPhone/desktop follow the same path.</li>
              </ol>
            </div>
          </div>
        )}

        {/* ══════════ SETTINGS TAB ══════════ */}
        {activeTab === 'settings' && (
          <div>
            <SectionHeader title="Admin Settings" />

            {/* Owner info card */}
            <div className="card" style={{ padding: '1rem', marginBottom: '0.75rem', border: '1px solid rgba(124,58,237,0.3)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.75rem' }}>
                <Shield size={18} style={{ color: '#a78bfa', flexShrink: 0 }} />
                <div style={{ fontFamily: 'var(--font-ui)', fontWeight: 700, letterSpacing: '0.06em', fontSize: '0.85rem' }}>
                  OWNER ACCOUNT
                </div>
              </div>
              <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
                <span style={{ color: 'var(--text-muted)', fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.06em', fontFamily: 'var(--font-ui)' }}>Email</span>
                <br />
                <code style={{ fontSize: '0.8rem', color: '#a78bfa' }}>{user.email}</code>
              </div>
              <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                <span style={{ color: 'var(--text-muted)', fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.06em', fontFamily: 'var(--font-ui)' }}>UID</span>
                <br />
                <code style={{ fontSize: '0.65rem', color: 'var(--text-muted)', wordBreak: 'break-all' }}>{user.uid}</code>
              </div>
            </div>

            {/* Platform info */}
            <SectionHeader title="Platform Info" />
            <div className="card" style={{ padding: '1rem', marginBottom: '0.75rem' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'max-content 1fr', gap: '0.5rem 1rem', fontSize: '0.8rem' }}>
                <span style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-ui)', fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Total Users</span>
                <span style={{ color: 'var(--text-primary)', fontFamily: 'var(--font-brand)', fontWeight: 700 }}>{stats.users}</span>
                <span style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-ui)', fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Total Audio</span>
                <span style={{ color: 'var(--text-primary)', fontFamily: 'var(--font-brand)', fontWeight: 700 }}>{stats.audio}</span>
                <span style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-ui)', fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Total Reports</span>
                <span style={{ color: 'var(--text-primary)', fontFamily: 'var(--font-brand)', fontWeight: 700 }}>{stats.totalReports}</span>
                <span style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-ui)', fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Mod Actions</span>
                <span style={{ color: 'var(--text-primary)', fontFamily: 'var(--font-brand)', fontWeight: 700 }}>{stats.moderationActions}</span>
              </div>
            </div>

            {/* Security notes */}
            <SectionHeader title="Security" />
            <div className="card" style={{ padding: '1rem', marginBottom: '0.75rem' }}>
              <ul style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', paddingLeft: '1.2rem', lineHeight: 2 }}>
                <li>Admin route protected client-side — non-owners are redirected to home.</li>
                <li>Firestore rules enforce <code style={{ fontSize: '0.75rem' }}>isAdmin()</code> on reports, moderationLogs, and all admin write operations.</li>
                <li>Admin status verified via Firebase email claim + <code style={{ fontSize: '0.75rem' }}>isOwner</code> flag in Auth context.</li>
                <li>Normal users receive a permission-denied error if they attempt to read admin data directly.</li>
              </ul>
            </div>
          </div>
        )}
      </div>

      {confirmDeletePost && (
        <ConfirmModal
          title="Delete Audio Post"
          message={`Delete "${confirmDeletePost.title}"? This will permanently remove the audio file.`}
          confirmLabel="Delete"
          loading={deletingPost}
          onConfirm={deleteAudioConfirmed}
          onCancel={() => setConfirmDeletePost(null)}
        />
      )}
    </div>
  )
}

// ── Sub-components ────────────────────────────────────────────────────

function SectionHeader({ title }) {
  return (
    <div className="section-header" style={{ marginBottom: '0.75rem', marginTop: '0.25rem' }}>
      <span className="section-title"><span>{title}</span></span>
    </div>
  )
}

function EmptyState({ icon, message }) {
  return (
    <div style={{ textAlign: 'center', padding: '2.5rem 1rem', color: 'var(--text-muted)' }}>
      <div style={{ fontSize: '2rem', marginBottom: '0.5rem' }}>{icon}</div>
      <p style={{ fontSize: '0.85rem' }}>{message}</p>
    </div>
  )
}

function AdminAudioRow({ post, onDelete, onHide }) {
  return (
    <div className="card" style={{ padding: '0.875rem', marginBottom: '0.6rem' }}>
      <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'flex-start' }}>
        {post.coverURL
          ? <img src={post.coverURL} alt="" style={{ width: 44, height: 44, objectFit: 'cover', borderRadius: 6, flexShrink: 0 }} />
          : <div style={{ width: 44, height: 44, background: 'var(--bg-surface)', borderRadius: 6, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <Music size={16} style={{ color: 'var(--neon-blue)' }} />
            </div>
        }
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: '0.85rem', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {post.title}
          </div>
          <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
            by {getArtistName(post) || 'unknown artist'}{post.albumName ? ` · ${post.albumName}` : ''} · {post.likeCount || 0} likes
            {post.hidden && <span style={{ marginLeft: '0.35rem', color: 'var(--warning)' }}>· Hidden</span>}
          </div>
        </div>
        <div style={{ display: 'flex', gap: '0.3rem', flexShrink: 0 }}>
          <button
            className="btn btn-ghost"
            style={{ padding: '0.3rem 0.5rem', width: 32, height: 32 }}
            onClick={() => onHide(!post.hidden)}
            title={post.hidden ? 'Restore' : 'Hide'}
          >
            {post.hidden ? <Eye size={13} /> : <EyeOff size={13} />}
          </button>
          <button
            className="btn btn-danger"
            style={{ padding: '0.3rem 0.5rem', width: 32, height: 32 }}
            onClick={onDelete}
            title="Delete"
          >
            <Trash2 size={13} />
          </button>
        </div>
      </div>
    </div>
  )
}

function ReportRow({ report, expanded, onToggle, onUpdateStatus, onSaveNote, onHideContent }) {
  const [note, setNote] = useState(report.moderationNote || '')
  const [noteDirty, setNoteDirty] = useState(false)

  const statusColor = STATUS_COLORS[report.status] || '#888'
  const statusLabel = STATUS_LABELS[report.status] || report.status

  return (
    <div className="card" style={{ marginBottom: '0.75rem', border: `1px solid ${report.status === 'pending' ? 'rgba(255,170,0,0.25)' : 'var(--border)'}` }}>
      {/* Summary row */}
      <div
        style={{ padding: '0.875rem', cursor: 'pointer', display: 'flex', gap: '0.75rem', alignItems: 'flex-start' }}
        onClick={onToggle}
      >
        <Flag size={14} style={{ color: statusColor, marginTop: 2, flexShrink: 0 }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.2rem' }}>
            <span style={{
              fontSize: '0.65rem', padding: '0.15rem 0.45rem', borderRadius: 10,
              background: `${statusColor}22`, color: statusColor, fontWeight: 700,
              border: `1px solid ${statusColor}44`, textTransform: 'uppercase', letterSpacing: '0.05em',
            }}>
              {statusLabel}
            </span>
            <span style={{ fontSize: '0.8rem', fontWeight: 600 }}>{report.reason}</span>
            <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', marginLeft: 'auto', flexShrink: 0 }}>
              {report.reportedAt?.toDate ? formatDistanceToNow(report.reportedAt.toDate(), { addSuffix: true }) : ''}
            </span>
          </div>
          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
            Type: <strong style={{ color: 'var(--text-secondary)' }}>{report.type}</strong>
            {report.contentId && <> · ID: <code style={{ fontSize: '0.65rem' }}>{report.contentId?.slice(0, 12)}…</code></>}
          </div>
        </div>
        <div style={{ color: 'var(--text-muted)', flexShrink: 0 }}>
          {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </div>
      </div>

      {/* Expanded detail */}
      {expanded && (
        <div style={{ padding: '0 0.875rem 0.875rem', borderTop: '1px solid var(--border)' }}>
          {/* Meta table */}
          <div style={{ display: 'grid', gridTemplateColumns: 'max-content 1fr', gap: '0.25rem 0.75rem', fontSize: '0.75rem', margin: '0.75rem 0' }}>
            <MetaRow label="Report ID"     value={report.id} mono />
            <MetaRow label="Content Type"  value={report.type} />
            <MetaRow label="Content ID"    value={report.contentId} mono />
            {report.audioId && <MetaRow label="Audio ID"   value={report.audioId} mono />}
            <MetaRow label="Reporter UID"  value={report.reportedBy} mono />
            {report.reportedUid && <MetaRow label="Reported UID" value={report.reportedUid} mono />}
            <MetaRow label="Submitted"     value={report.reportedAt?.toDate ? format(report.reportedAt.toDate(), 'MMM d, yyyy HH:mm') : '—'} />
            {report.resolvedAt?.toDate && (
              <MetaRow label="Resolved" value={format(report.resolvedAt.toDate(), 'MMM d, yyyy HH:mm')} />
            )}
          </div>

          {/* User description */}
          {report.details && (
            <div style={{
              fontSize: '0.82rem', color: 'var(--text-secondary)',
              background: 'var(--bg-surface)', padding: '0.6rem 0.75rem',
              borderRadius: 8, marginBottom: '0.75rem', fontStyle: 'italic',
            }}>
              "{report.details}"
            </div>
          )}

          {/* Moderation note */}
          <div style={{ marginBottom: '0.75rem' }}>
            <label style={{ fontSize: '0.72rem', color: 'var(--text-muted)', display: 'block', marginBottom: '0.3rem', fontFamily: 'var(--font-ui)', letterSpacing: '0.05em', textTransform: 'uppercase' }}>
              <MessageSquare size={11} style={{ marginRight: 4, verticalAlign: 'middle' }} />Internal Note
            </label>
            <textarea
              value={note}
              onChange={e => { setNote(e.target.value); setNoteDirty(true) }}
              placeholder="Add an internal moderation note…"
              rows={2}
              maxLength={500}
              style={{ fontSize: '0.82rem' }}
            />
            {noteDirty && (
              <button
                className="btn btn-ghost"
                style={{ fontSize: '0.72rem', marginTop: '0.35rem', padding: '0.3rem 0.65rem' }}
                onClick={() => { onSaveNote(note); setNoteDirty(false) }}
              >
                Save Note
              </button>
            )}
          </div>

          {/* Action buttons */}
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            {report.status !== 'under_review' && (
              <button
                className="btn btn-ghost"
                style={{ fontSize: '0.75rem', padding: '0.35rem 0.7rem', gap: '0.3rem', color: 'var(--neon-blue)', borderColor: 'rgba(0,170,255,0.3)' }}
                onClick={() => onUpdateStatus('under_review', 'Marked under review')}
              >
                <Clock size={12} /> Under Review
              </button>
            )}
            <button
              className="btn btn-ghost"
              style={{ fontSize: '0.75rem', padding: '0.35rem 0.7rem', gap: '0.3rem', color: 'var(--success)', borderColor: 'rgba(0,255,136,0.3)' }}
              onClick={() => onUpdateStatus('reviewed_keep', note)}
            >
              <CheckCircle size={12} /> Keep Content
            </button>
            <button
              className="btn btn-danger"
              style={{ fontSize: '0.75rem', padding: '0.35rem 0.7rem', gap: '0.3rem' }}
              onClick={() => onUpdateStatus('reviewed_action', note)}
            >
              <AlertTriangle size={12} /> Take Action
            </button>
            {report.type === 'audio' && report.contentId && (
              <button
                className="btn btn-ghost"
                style={{ fontSize: '0.75rem', padding: '0.35rem 0.7rem', gap: '0.3rem', color: 'var(--warning)', borderColor: 'rgba(255,170,0,0.3)' }}
                onClick={onHideContent}
              >
                <EyeOff size={12} /> Hide Content
              </button>
            )}
            <button
              className="btn btn-ghost"
              style={{ fontSize: '0.75rem', padding: '0.35rem 0.7rem', gap: '0.3rem', color: 'var(--text-muted)' }}
              onClick={() => onUpdateStatus('dismissed', note)}
            >
              <XCircle size={12} /> Dismiss
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

function MetaRow({ label, value, mono }) {
  if (!value) return null
  return (
    <>
      <span style={{ color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>{label}</span>
      <span style={mono ? { fontFamily: 'monospace', fontSize: '0.68rem', wordBreak: 'break-all', color: 'var(--text-secondary)' } : { color: 'var(--text-primary)' }}>
        {value}
      </span>
    </>
  )
}
