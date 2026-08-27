import { useState, useEffect, useRef, useCallback } from 'react'
import {
  collection, query, orderBy, where, limit, startAfter,
  getDocs
} from 'firebase/firestore'
import { db } from '../firebase/config'
import AudioCard from '../components/audio/AudioCard'
import TopBar from '../components/layout/TopBar'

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

function buildQuery(cat, after = null) {
  let base
  if (cat === 'all') {
    base = query(
      collection(db, 'audioPosts'),
      where('hidden', '==', false),
      orderBy('createdAt', 'desc'),
      limit(PAGE_SIZE)
    )
  } else if (cat === 'Trending') {
    base = query(
      collection(db, 'audioPosts'),
      where('hidden', '==', false),
      orderBy('likeCount', 'desc'),
      orderBy('createdAt', 'desc'),
      limit(PAGE_SIZE)
    )
  } else {
    base = query(
      collection(db, 'audioPosts'),
      where('hidden', '==', false),
      where('category', '==', cat),
      orderBy('createdAt', 'desc'),
      limit(PAGE_SIZE)
    )
  }

  if (!after) return base

  if (cat === 'all') {
    return query(
      collection(db, 'audioPosts'),
      where('hidden', '==', false),
      orderBy('createdAt', 'desc'),
      startAfter(after),
      limit(PAGE_SIZE)
    )
  } else if (cat === 'Trending') {
    return query(
      collection(db, 'audioPosts'),
      where('hidden', '==', false),
      orderBy('likeCount', 'desc'),
      orderBy('createdAt', 'desc'),
      startAfter(after),
      limit(PAGE_SIZE)
    )
  } else {
    return query(
      collection(db, 'audioPosts'),
      where('hidden', '==', false),
      where('category', '==', cat),
      orderBy('createdAt', 'desc'),
      startAfter(after),
      limit(PAGE_SIZE)
    )
  }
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
  const lastDocRef                  = useRef(null)
  const timeoutRef                  = useRef(null)

  // ── Initial load / category change ──────────────────────────────
  useEffect(() => {
    setLoading(true)
    setError(null)
    setPosts([])
    lastDocRef.current = null
    setHasMore(true)

    // Hard timeout — never spin forever
    timeoutRef.current = setTimeout(() => {
      setLoading(false)
      setError('timeout')
    }, LOAD_TIMEOUT_MS)

    getDocs(buildQuery(category))
      .then(snap => {
        clearTimeout(timeoutRef.current)
        const data = snap.docs.map(d => ({ id: d.id, ...d.data() }))
        setPosts(data)
        lastDocRef.current = snap.docs[snap.docs.length - 1] || null
        setHasMore(snap.docs.length === PAGE_SIZE)
        setLoading(false)
        setError(null)
      })
      .catch(err => {
        clearTimeout(timeoutRef.current)
        console.error('[HomePage] Firestore error:', err?.code, err?.message)
        setLoading(false)
        setError(classifyError(err))
      })

    return () => clearTimeout(timeoutRef.current)
  }, [category])

  // ── Load more ────────────────────────────────────────────────────
  async function loadMore() {
    if (!hasMore || loadingMore || !lastDocRef.current) return
    setLoadingMore(true)
    try {
      const snap = await getDocs(buildQuery(category, lastDocRef.current))
      const data = snap.docs.map(d => ({ id: d.id, ...d.data() }))
      setPosts(prev => [...prev, ...data])
      lastDocRef.current = snap.docs[snap.docs.length - 1] || null
      setHasMore(snap.docs.length === PAGE_SIZE)
    } catch (err) {
      console.error('[HomePage] loadMore error:', err?.code, err?.message)
      // Don't replace the feed — just stop loading more
    } finally {
      setLoadingMore(false)
    }
  }

  // ── Infinite scroll ──────────────────────────────────────────────
  const loaderRef = useRef()
  useEffect(() => {
    if (!loaderRef.current) return
    const obs = new IntersectionObserver(entries => {
      if (entries[0].isIntersecting) loadMore()
    }, { threshold: 0.1 })
    obs.observe(loaderRef.current)
    return () => obs.disconnect()
  }, [hasMore, loadingMore, category])

  // ── Render ───────────────────────────────────────────────────────
  return (
    <div className="page-enter">
      <TopBar />

      {/* Hero */}
      <div className="hero-header">
        <div className="hero-header__brand">
          <span className="glow-text">ShadowVoltix</span>
        </div>
        <div className="hero-header__tagline">Music. Beats. Remixes. Comedy. Podcasts. Anything audio.</div>
      </div>

      {/* Category chips */}
      <div className="container" style={{ marginBottom: '1rem' }}>
        <div className="chips">
          {CATEGORIES.map(cat => (
            <button
              key={cat.id}
              className={`chip ${category === cat.id ? 'active' : ''}`}
              onClick={() => setCategory(cat.id)}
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
                    <a href="https://console.firebase.google.com/project/tsssssssssssssss-6f760/firestore" target="_blank" rel="noopener noreferrer">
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
              onClick={() => setCategory(c => c)}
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
