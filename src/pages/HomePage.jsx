import { useState, useEffect, useRef, useCallback } from 'react'
import {
  collection, query, orderBy, where, limit, startAfter,
  getDocs, onSnapshot, doc, getDoc, updateDoc, increment
} from 'firebase/firestore'
import { db } from '../firebase/config'
import AudioCard from '../components/audio/AudioCard'
import TopBar from '../components/layout/TopBar'
import { Flame, Sparkles, Music, Laugh, Mic, Headphones, Volume2, Radio } from 'lucide-react'

const CATEGORIES = [
  { id: 'all',    label: 'All',           icon: '🔊' },
  { id: 'Trending', label: 'Trending',    icon: '🔥' },
  { id: 'Music',  label: 'Music',         icon: '🎵' },
  { id: 'Beats',  label: 'Beats',         icon: '🎧' },
  { id: 'Funny',  label: 'Funny',         icon: '😂' },
  { id: 'Voice',  label: 'Voice',         icon: '🎤' },
  { id: 'Sound Effects', label: 'SFX',    icon: '🔊' },
  { id: 'Comedy', label: 'Comedy',        icon: '🎭' },
  { id: 'Other',  label: 'Other',         icon: '✨' },
]

const PAGE_SIZE = 10

export default function HomePage() {
  const [posts, setPosts] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [hasMore, setHasMore] = useState(true)
  const [category, setCategory] = useState('all')
  const lastDocRef = useRef(null)

  const buildQuery = useCallback((cat, after = null) => {
    let q
    if (cat === 'all') {
      q = query(
        collection(db, 'audioPosts'),
        where('hidden', '==', false),
        orderBy('createdAt', 'desc'),
        limit(PAGE_SIZE)
      )
    } else if (cat === 'Trending') {
      q = query(
        collection(db, 'audioPosts'),
        where('hidden', '==', false),
        orderBy('likeCount', 'desc'),
        orderBy('createdAt', 'desc'),
        limit(PAGE_SIZE)
      )
    } else {
      q = query(
        collection(db, 'audioPosts'),
        where('hidden', '==', false),
        where('category', '==', cat),
        orderBy('createdAt', 'desc'),
        limit(PAGE_SIZE)
      )
    }
    if (after) {
      // Re-query with startAfter — rebuild with cursor
      if (cat === 'all') {
        q = query(
          collection(db, 'audioPosts'),
          where('hidden', '==', false),
          orderBy('createdAt', 'desc'),
          startAfter(after),
          limit(PAGE_SIZE)
        )
      } else if (cat === 'Trending') {
        q = query(
          collection(db, 'audioPosts'),
          where('hidden', '==', false),
          orderBy('likeCount', 'desc'),
          orderBy('createdAt', 'desc'),
          startAfter(after),
          limit(PAGE_SIZE)
        )
      } else {
        q = query(
          collection(db, 'audioPosts'),
          where('hidden', '==', false),
          where('category', '==', cat),
          orderBy('createdAt', 'desc'),
          startAfter(after),
          limit(PAGE_SIZE)
        )
      }
    }
    return q
  }, [])

  // Load initial / when category changes
  useEffect(() => {
    setLoading(true)
    setPosts([])
    lastDocRef.current = null
    setHasMore(true)

    const q = buildQuery(category)
    getDocs(q).then(snap => {
      const data = snap.docs.map(d => ({ id: d.id, ...d.data() }))
      setPosts(data)
      lastDocRef.current = snap.docs[snap.docs.length - 1] || null
      setHasMore(snap.docs.length === PAGE_SIZE)
      setLoading(false)
    }).catch(() => setLoading(false))
  }, [category, buildQuery])

  async function loadMore() {
    if (!hasMore || loadingMore || !lastDocRef.current) return
    setLoadingMore(true)
    const q = buildQuery(category, lastDocRef.current)
    const snap = await getDocs(q).catch(() => null)
    if (snap) {
      const data = snap.docs.map(d => ({ id: d.id, ...d.data() }))
      setPosts(prev => [...prev, ...data])
      lastDocRef.current = snap.docs[snap.docs.length - 1] || null
      setHasMore(snap.docs.length === PAGE_SIZE)
    }
    setLoadingMore(false)
  }

  // Infinite scroll
  const loaderRef = useRef()
  useEffect(() => {
    if (!loaderRef.current) return
    const obs = new IntersectionObserver(entries => {
      if (entries[0].isIntersecting) loadMore()
    }, { threshold: 0.1 })
    obs.observe(loaderRef.current)
    return () => obs.disconnect()
  }, [hasMore, loadingMore, category])

  return (
    <div className="page-enter">
      <TopBar />

      {/* Hero */}
      <div className="hero-header">
        <div className="hero-header__brand">
          <span className="glow-text">Shadow Nexus</span>
          <br />
          <span style={{ color: 'var(--text-primary)' }}>Social</span>{' '}
          <span style={{ color: 'var(--neon-blue)' }}>DJ System</span>
        </div>
        <div className="hero-header__tagline">Music. Sounds. Chaos. Creativity.</div>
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
          <div style={{ display: 'flex', justifyContent: 'center', padding: '3rem 0' }}>
            <div className="spinner" />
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

        {/* Load more trigger */}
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
