import { useState, useEffect, useCallback } from 'react'
import {
  collection, query, where, orderBy, limit, getDocs,
  doc, getDoc, updateDoc, increment
} from 'firebase/firestore'
import { db } from '../firebase/config'
import { Search, X } from 'lucide-react'
import AudioCard from '../components/audio/AudioCard'
import TopBar from '../components/layout/TopBar'

const SECTIONS = [
  { id: 'Trending', label: '🔥 Trending', orderField: 'likeCount' },
  { id: 'New',      label: '🆕 New Sounds', orderField: 'createdAt' },
]

const CATEGORIES = ['Music', 'Beats', 'Remix', 'DJ Mixes', 'Instrumental', 'Funny', 'Comedy', 'Voice', 'Sound Effects', 'Podcast', 'Other']

export default function DiscoverPage() {
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState([])
  const [searching, setSearching] = useState(false)
  const [searchPerformed, setSearchPerformed] = useState(false)
  const [trending, setTrending] = useState([])
  const [newSounds, setNewSounds] = useState([])
  const [catResults, setCatResults] = useState({})
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    async function loadSections() {
      try {
        const [tSnap, nSnap] = await Promise.all([
          getDocs(query(collection(db, 'audioPosts'), where('hidden', '==', false), orderBy('likeCount', 'desc'), orderBy('createdAt', 'desc'), limit(6))),
          getDocs(query(collection(db, 'audioPosts'), where('hidden', '==', false), orderBy('createdAt', 'desc'), limit(6)))
        ])
        setTrending(tSnap.docs.map(d => ({ id: d.id, ...d.data() })))
        setNewSounds(nSnap.docs.map(d => ({ id: d.id, ...d.data() })))

        // Load one per category
        const catData = {}
        await Promise.all(CATEGORIES.map(async cat => {
          const snap = await getDocs(query(
            collection(db, 'audioPosts'),
            where('hidden', '==', false),
            where('category', '==', cat),
            orderBy('createdAt', 'desc'),
            limit(5)
          ))
          catData[cat] = snap.docs.map(d => ({ id: d.id, ...d.data() }))
        }))
        setCatResults(catData)
      } finally {
        setLoading(false)
      }
    }
    loadSections()
  }, [])

  const handleSearch = useCallback(async (e) => {
    e?.preventDefault()
    if (!searchQuery.trim()) return
    setSearching(true)
    setSearchPerformed(true)
    try {
      // Firestore doesn't support full-text search natively.
      // We implement title prefix search + category match.
      const sq = searchQuery.toLowerCase().trim()
      const snap = await getDocs(query(
        collection(db, 'audioPosts'),
        where('hidden', '==', false),
        orderBy('title'),
        limit(50)
      ))
      const all = snap.docs.map(d => ({ id: d.id, ...d.data() }))
      const filtered = all.filter(p =>
        p.title?.toLowerCase().includes(sq) ||
        p.creatorName?.toLowerCase().includes(sq) ||
        p.category?.toLowerCase().includes(sq) ||
        p.tags?.some(t => t.toLowerCase().includes(sq)) ||
        p.description?.toLowerCase().includes(sq)
      )
      setSearchResults(filtered)
    } catch {
      setSearchResults([])
    } finally {
      setSearching(false)
    }
  }, [searchQuery])

  // Debounced search
  useEffect(() => {
    if (!searchQuery.trim()) { setSearchPerformed(false); setSearchResults([]); return }
    const t = setTimeout(() => handleSearch(), 500)
    return () => clearTimeout(t)
  }, [searchQuery, handleSearch])

  function clearSearch() {
    setSearchQuery('')
    setSearchResults([])
    setSearchPerformed(false)
  }

  return (
    <div className="page-enter">
      <TopBar />

      <div className="container" style={{ paddingTop: '1rem' }}>
        {/* Search */}
        <div className="search-bar" style={{ marginBottom: '1.25rem' }}>
          <Search size={18} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
          <input
            type="search"
            placeholder="Search sounds, creators, tags…"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleSearch()}
          />
          {searchQuery && (
            <button onClick={clearSearch} style={{ color: 'var(--text-muted)', flexShrink: 0 }}>
              <X size={16} />
            </button>
          )}
        </div>

        {/* Search results */}
        {searchPerformed && (
          <div>
            <div className="section-header">
              <span className="section-title">
                Search results <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem', fontFamily: 'var(--font-body)', fontWeight: 400, textTransform: 'none' }}>
                  for "{searchQuery}"
                </span>
              </span>
              {searching && <div className="spinner" style={{ width: 18, height: 18, borderWidth: 2 }} />}
            </div>
            {!searching && searchResults.length === 0 && (
              <p style={{ textAlign: 'center', color: 'var(--text-secondary)', padding: '2rem', fontSize: '0.9rem' }}>
                No sounds found. Try different keywords.
              </p>
            )}
            {searchResults.map(p => <AudioCard key={p.id} post={p} queue={searchResults} />)}
          </div>
        )}

        {/* Sections (hidden while searching) */}
        {!searchPerformed && !loading && (
          <>
            {/* Trending */}
            {trending.length > 0 && (
              <section style={{ marginBottom: '1.5rem' }}>
                <div className="section-header">
                  <span className="section-title">🔥 <span>Trending</span></span>
                </div>
                {trending.map(p => <AudioCard key={p.id} post={p} queue={trending} />)}
              </section>
            )}

            {/* New Sounds */}
            {newSounds.length > 0 && (
              <section style={{ marginBottom: '1.5rem' }}>
                <div className="section-header">
                  <span className="section-title">🆕 <span>New Sounds</span></span>
                </div>
                {newSounds.map(p => <AudioCard key={p.id} post={p} queue={newSounds} />)}
              </section>
            )}

            {/* Per category */}
            {CATEGORIES.map(cat => {
              const items = catResults[cat] || []
              if (!items.length) return null
              const icons = { Music: '🎵', Beats: '🥁', Remix: '🔁', 'DJ Mixes': '🎧', Instrumental: '🎸', Funny: '😂', Comedy: '🎭', Voice: '🎤', 'Sound Effects': '💥', Podcast: '📻', Other: '✨' }
              return (
                <section key={cat} style={{ marginBottom: '1.5rem' }}>
                  <div className="section-header">
                    <span className="section-title">{icons[cat]} <span>{cat}</span></span>
                  </div>
                  {items.map(p => <AudioCard key={p.id} post={p} queue={items} />)}
                </section>
              )
            })}
          </>
        )}

        {loading && (
          <div style={{ display: 'flex', justifyContent: 'center', padding: '3rem 0' }}>
            <div className="spinner" />
          </div>
        )}
      </div>
    </div>
  )
}
