import { useState, useEffect, useRef } from 'react'
import {
  collection, query, orderBy, where, limit, onSnapshot
} from 'firebase/firestore'
import { db } from '../firebase/config'
import AudioCard from '../components/audio/AudioCard'
import TopBar from '../components/layout/TopBar'
import { onCatalogChange } from '../utils/catalogEvents'
import HomeDashboard, { HomeHero } from '../components/home/HomeDashboard'

const CATEGORIES = [
  { id: 'all',            label: 'All',          icon: '🔊' },
  { id: 'Trending',       label: 'Trending',      icon: '🔥' },
  { id: 'Music',          label: 'Music',         icon: '🎵' },
  { id: 'Beats',          label: 'Beats',         icon: '🥁' },
  { id: 'Remix',          label: 'Remixes',       icon: '🔁' },
  { id: 'DJ Mixes',       label: 'DJ Mixes',      icon: '🎧' },
  { id: 'Instrumental',   label: 'Instrumentals', icon: '🎸' },
  { id: 'Funny',          label: 'Funny',         icon: '😂' },
  { id: 'Comedy',         label: 'Comedy',        icon: '🎭' },
  { id: 'Voice',          label: 'Voice',         icon: '🎤' },
  { id: 'Sound Effects',  label: 'SFX',           icon: '💥' },
  { id: 'Podcast',        label: 'Podcasts',      icon: '📻' },
  { id: 'Other',          label: 'Other',         icon: '✨' },
]

const PAGE_SIZE = 10
const LOAD_TIMEOUT_MS = 12000  // 12 seconds max before showing error

// One live query per category; "load more" just raises the limit, so the whole
// visible feed stays live (new uploads appear, deleted/hidden songs vanish).
// Same filters/orderings as before → same existing composite indexes.
function buildQuery(cat, size) {
  const col = collection(db, 'audioPosts')
  if (cat === 'all') {
    return query(col, where('hidden', '==', false), orderBy('createdAt', 'desc'), limit(size))
  }
  if (cat === 'Trending') {
    return query(col, where('hidden', '==', false), orderBy('likeCount', 'desc'), orderBy('createdAt', 'desc'), limit(size))
  }
  return query(col, where('hidden', '==', false), where('category', '==', cat), orderBy('createdAt', 'desc'), limit(size))
}

function classifyError(err) {
  const code = err?.code || ''
  if (code === 'permission-denied')       return 'permission'
  if (code === 'unavailable')             return 'offline'
  if (code === 'not-found')               return 'not-found'
  if (code === 'failed-precondition')     return 'index'   // missing index
  if (code === 'resource-exhausted')      return 'quota'
  return 'unknown'
}

const ERROR_MESSAGES = {
  'permission':  'Permission denied. Check your Firestore security rules.',
  'offline':     'Unable to connect to ShadowVoltix Audio. Check your connection.',
  'not-found':   'Firestore database not found. Please create the database in Firebase Console.',
  'index':       'A required database index is missing. Run: firebase deploy --only firestore:indexes',
  'quota':       'Firebase quota exceeded. Please try again later.',
  'timeout':     'Request timed out. Unable to connect to ShadowVoltix Audio.',
  'unknown':     'Unable to connect to ShadowVoltix Audio.',
}

export default function HomePage() {
  const [posts, setPosts]           = useState([])
  const [loading, setLoading]       = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [hasMore, setHasMore]       = useState(true)
  const [category, setCategory]     = useState('all')
  const [error, setError]           = useState(null)   // null | error string
  const [pageCount, setPageCount]   = useState(1)
  const [retryKey, setRetryKey]     = useState(0)
  const timeoutRef                  = useRef(null)
  const loadedRef                   = useRef(false)

  // ── Category change: reset, then the live feed re-subscribes ─────
  function selectCategory(id) {
    if (id === category) return
    clearTimeout(timeoutRef.current)
    loadedRef.current = false
    setLoading(true)
    setError(null)
    setPosts([])
    setHasMore(true)
    setLoadingMore(false)
    setPageCount(1)
    setCategory(id)
  }

  // ── Live feed (initial load, load more, everyone's uploads/deletes) ──
  useEffect(() => {
    const size = PAGE_SIZE * pageCount
    if (!loadedRef.current) {
      // Hard timeout — never spin forever on the first load
      timeoutRef.current = setTimeout(() => {
        if (!loadedRef.current) { setLoading(false); setError('timeout') }
      }, LOAD_TIMEOUT_MS)
    }
    const unsub = onSnapshot(
      buildQuery(category, size),
      snap => {
        clearTimeout(timeoutRef.current)
        // Skip the brief cache-only snapshot when it's empty on first load
        if (!loadedRef.current && snap.empty && snap.metadata.fromCache) return
        loadedRef.current = true
        setPosts(snap.docs.map(d => ({ id: d.id, ...d.data() })))
        setHasMore(snap.docs.length >= size)
        setLoading(false)
        setLoadingMore(false)
        setError(null)
      },
      err => {
        clearTimeout(timeoutRef.current)
        console.error('[HomePage] Firestore error:', err?.code, err?.message)
        setLoadingMore(false)
        if (!loadedRef.current) {
          setLoading(false)
          setError(classifyError(err))
        }
      }
    )
    return () => { clearTimeout(timeoutRef.current); unsub() }
  }, [category, pageCount, retryKey])

  // Deletes made in this app disappear instantly, even before the listener
  // reports them (and in case a stale cache would show them briefly).
  useEffect(() => onCatalogChange(({ type, ids }) => {
    if (type !== 'deleted' || !ids?.length) return
    const gone = new Set(ids)
    setPosts(prev => prev.filter(p => !gone.has(p.id)))
  }), [])

  // ── Load more ────────────────────────────────────────────────────
  function loadMore() {
    if (!hasMore || loadingMore || loading) return
    setLoadingMore(true)
    setPageCount(n => n + 1)
  }

  // ── Infinite scroll ──────────────────────────────────────────────
  const loaderRef = useRef()
  const loadMoreRef = useRef(loadMore)
  useEffect(() => { loadMoreRef.current = loadMore })
  useEffect(() => {
    if (!loaderRef.current) return
    // Re-created when loading state changes so a loader already in view fires again
    const obs = new IntersectionObserver(entries => {
      if (entries[0].isIntersecting) loadMoreRef.current()
    }, { threshold: 0.1 })
    obs.observe(loaderRef.current)
    return () => obs.disconnect()
  }, [hasMore, loadingMore, loading, category])

  // ── Render ───────────────────────────────────────────────────────
  return (
    <div className="page-enter">
      <TopBar />

      <HomeHero />
      <div className="container container--wide">
        <HomeDashboard />
      </div>

      {/* All sounds — live feed */}
      <div className="container" id="all-sounds">
        <div className="shelf__head">
          <h2 className="shelf__title"><span>All sounds</span> <span className="live-dot" aria-label="Live">LIVE</span></h2>
        </div>
      </div>

      {/* Category chips */}
      <div className="container" style={{ marginBottom: '1rem' }}>
        <div className="chips">
          {CATEGORIES.map(cat => (
            <button
              key={cat.id}
              className={`chip ${category === cat.id ? 'active' : ''}`}
              onClick={() => selectCategory(cat.id)}
            >
              <span>{cat.icon}</span> {cat.label}
            </button>
          ))}
        </div>
      </div>

      {/* Feed */}
      <div className="container">
        {loading ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '3rem 0', gap: '1rem' }}>
            <div className="spinner" />
            <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Loading sounds…</p>
          </div>
        ) : error ? (
          <div style={{ textAlign: 'center', padding: '3rem 1rem' }}>
            <div style={{ fontSize: '2.5rem', marginBottom: '0.75rem' }}>📡</div>
            <h3 style={{ fontFamily: 'var(--font-brand)', fontSize: '1rem', letterSpacing: '0.08em', marginBottom: '0.5rem', color: 'var(--danger)' }}>
              Connection Error
            </h3>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '1.5rem', maxWidth: 320, margin: '0 auto 1.5rem' }}>
              {ERROR_MESSAGES[error] || ERROR_MESSAGES.unknown}
            </p>
            {error === 'not-found' || error === 'index' ? (
              <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', padding: '0.875rem', marginBottom: '1.25rem', fontSize: '0.78rem', color: 'var(--text-secondary)', textAlign: 'left', maxWidth: 360, margin: '0 auto 1.25rem' }}>
                {error === 'not-found' && (
                  <>
                    <strong style={{ color: 'var(--neon-blue)' }}>Fix:</strong> Go to{' '}
                    <a href="https://console.firebase.google.com/project/shadowvoltix/firestore" target="_blank" rel="noopener noreferrer">
                      Firebase Console → Firestore
                    </a>{' '}
                    and click <strong>Create database</strong>.
                  </>
                )}
                {error === 'index' && (
                  <>
                    <strong style={{ color: 'var(--neon-blue)' }}>Fix:</strong> Run{' '}
                    <code style={{ background: 'var(--bg-surface)', padding: '0.1rem 0.3rem', borderRadius: 3 }}>
                      firebase deploy --only firestore:indexes
                    </code>{' '}
                    in your project directory.
                  </>
                )}
              </div>
            ) : null}
            <button
              className="btn btn-primary"
              onClick={() => { setLoading(true); setError(null); loadedRef.current = false; setRetryKey(k => k + 1) }}
            >
              ↺ Retry
            </button>
          </div>
        ) : posts.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '3rem 1rem' }}>
            <div style={{ fontSize: '3rem', marginBottom: '0.75rem' }}>🎧</div>
            <h3 style={{ fontFamily: 'var(--font-brand)', fontSize: '1rem', letterSpacing: '0.08em', marginBottom: '0.5rem' }}>
              No sounds yet
            </h3>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
              {category === 'all' ? 'Be the first to drop a sound!' : `No ${category} sounds uploaded yet.`}
            </p>
          </div>
        ) : (
          posts.map(post => (
            <AudioCard key={post.id} post={post} queue={posts} />
          ))
        )}

        <div ref={loaderRef} style={{ height: 1 }} />
        {loadingMore && (
          <div style={{ display: 'flex', justifyContent: 'center', padding: '1rem' }}>
            <div className="spinner" style={{ width: 24, height: 24, borderWidth: 2 }} />
          </div>
        )}
        {!loading && !hasMore && posts.length > 0 && (
          <p style={{ textAlign: 'center', fontSize: '0.8rem', color: 'var(--text-muted)', padding: '1rem' }}>
            You've reached the end of the feed.
          </p>
        )}
      </div>
    </div>
  )
}
