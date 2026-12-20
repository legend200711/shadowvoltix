import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { Link } from 'react-router-dom'
import {
  collection, query, where, orderBy, limit, getDocs
} from 'firebase/firestore'
import { db } from '../firebase/config'
import { Search, X, Disc3, Mic2 } from 'lucide-react'
import AudioCard from '../components/audio/AudioCard'
import TrackRow from '../components/audio/TrackRow'
import CoverArt from '../components/ui/CoverArt'
import Avatar from '../components/ui/Avatar'
import TopBar from '../components/layout/TopBar'
import { useSettings } from '../contexts/SettingsContext'
import { searchCatalog } from '../utils/catalog'
import { useCatalogRefresh } from '../utils/catalogEvents'
import { groupAlbums, albumPath, artistPath } from '../utils/tracks'

const SECTIONS = [
  { id: 'Trending', label: '🔥 Trending', orderField: 'likeCount' },
  { id: 'New',      label: '🆕 New Sounds', orderField: 'createdAt' },
]

const CATEGORIES = ['Music', 'Beats', 'Remix', 'DJ Mixes', 'Instrumental', 'Funny', 'Comedy', 'Voice', 'Sound Effects', 'Podcast', 'Other']

export default function DiscoverPage() {
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState([])
  const [searchArtists, setSearchArtists] = useState([])
  const [searchAlbums, setSearchAlbums] = useState([])
  const [recent, setRecent] = useState([])
  const { lowData } = useSettings()
  const searchSeq = useRef(0)
  const [searching, setSearching] = useState(false)
  const [searchPerformed, setSearchPerformed] = useState(false)
  const [trending, setTrending] = useState([])
  const [newSounds, setNewSounds] = useState([])
  const [catResults, setCatResults] = useState({})
  const [loading, setLoading] = useState(true)
  const [refreshKey, setRefreshKey] = useState(0)

  useEffect(() => {
    async function loadSections() {
      try {
        const [tSnap, nSnap] = await Promise.all([
          getDocs(query(collection(db, 'audioPosts'), where('hidden', '==', false), orderBy('likeCount', 'desc'), orderBy('createdAt', 'desc'), limit(6))),
          // A larger "recent" page also powers the Albums / Artists browse rows
          getDocs(query(collection(db, 'audioPosts'), where('hidden', '==', false), orderBy('createdAt', 'desc'), limit(lowData ? 12 : 40)))
        ])
        setTrending(tSnap.docs.map(d => ({ id: d.id, ...d.data() })))
        const recentList = nSnap.docs.map(d => ({ id: d.id, ...d.data() }))
        setRecent(recentList)
        setNewSounds(recentList.slice(0, 6))

        // Low-Data Mode: skip the 11 per-category queries
        if (lowData) return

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
  }, [lowData, refreshKey])

  const browseAlbums = useMemo(() => groupAlbums(recent).slice(0, 8), [recent])
  const browseArtists = useMemo(() => {
    const m = new Map()
    recent.forEach(p => {
      if (!p.artistName) return
      const a = m.get(p.artistName) || { name: p.artistName, count: 0, photo: null }
      a.count++
      m.set(p.artistName, a)
    })
    return [...m.values()].sort((a, b) => b.count - a.count).slice(0, 12)
  }, [recent])

  const handleSearch = useCallback(async (e) => {
    e?.preventDefault()
    if (!searchQuery.trim()) return
    const seq = ++searchSeq.current
    setSearching(true)
    setSearchPerformed(true)
    try {
      // Firestore has no full-text search: searchCatalog combines a cached
      // recent pool, title-prefix and exact-artist queries, then filters
      // client-side over title, artist, album, uploader, genre and tags.
      const r = await searchCatalog(searchQuery, { lowData })
      if (seq !== searchSeq.current) return   // a newer search superseded this one
      setSearchResults(r.songs)
      setSearchArtists(r.artists)
      setSearchAlbums(r.albums)
    } catch {
      if (seq !== searchSeq.current) return
      setSearchResults([])
      setSearchArtists([])
      setSearchAlbums([])
    } finally {
      if (seq === searchSeq.current) setSearching(false)
    }
  }, [searchQuery, lowData])

  // Songs uploaded/deleted → refresh the browse rows and any open search
  useCatalogRefresh(() => {
    setRefreshKey(k => k + 1)
    if (searchQuery.trim()) handleSearch()
  })

  // Debounced search
  useEffect(() => {
    if (!searchQuery.trim()) { setSearchPerformed(false); setSearchResults([]); return }
    const t = setTimeout(() => handleSearch(), lowData ? 800 : 450)
    return () => clearTimeout(t)
  }, [searchQuery, handleSearch, lowData])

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
            placeholder="Search songs, artists, albums…"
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
            {searchArtists.length > 0 && (
              <div style={{ marginBottom: '1rem' }}>
                <div className="form-label" style={{ marginBottom: '0.4rem' }}>Artists</div>
                <div className="chips">
                  {searchArtists.map(a => (
                    <Link key={a.name} to={artistPath(a.name)} className="chip artist-chip">
                      <Avatar name={a.name} size={22} /> {a.name}
                    </Link>
                  ))}
                </div>
              </div>
            )}
            {searchAlbums.length > 0 && (
              <div style={{ marginBottom: '1rem' }}>
                <div className="form-label" style={{ marginBottom: '0.4rem' }}>Albums</div>
                <div className="album-grid">
                  {searchAlbums.map(a => (
                    <Link key={a.albumId} to={albumPath(a.albumId)} className="album-tile">
                      <div className="square"><CoverArt src={a.coverURL} alt={a.albumName} rounded={10} /></div>
                      <div className="album-tile__title truncate">{a.albumName}</div>
                      <div className="album-tile__meta truncate">{a.artist}</div>
                    </Link>
                  ))}
                </div>
              </div>
            )}
            {searchResults.length > 0 && <div className="form-label" style={{ marginBottom: '0.4rem' }}>Songs</div>}
            <div className="track-list">
              {searchResults.map(p => <TrackRow key={p.id} post={p} queue={searchResults} showAlbum />)}
            </div>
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

            {/* Artists */}
            {browseArtists.length > 0 && (
              <section style={{ marginBottom: '1.5rem' }}>
                <div className="section-header">
                  <span className="section-title"><Mic2 size={16} /> <span>Artists</span></span>
                </div>
                <div className="chips">
                  {browseArtists.map(a => (
                    <Link key={a.name} to={artistPath(a.name)} className="chip artist-chip">
                      <Avatar name={a.name} size={22} /> {a.name}
                    </Link>
                  ))}
                </div>
              </section>
            )}

            {/* Albums */}
            {browseAlbums.length > 0 && (
              <section style={{ marginBottom: '1.5rem' }}>
                <div className="section-header">
                  <span className="section-title"><Disc3 size={16} /> <span>New Albums</span></span>
                </div>
                <div className="album-grid">
                  {browseAlbums.map(a => (
                    <Link key={a.albumId} to={albumPath(a.albumId)} className="album-tile">
                      <div className="square"><CoverArt src={a.coverURL} alt={a.albumName} rounded={10} /></div>
                      <div className="album-tile__title truncate">{a.albumName}</div>
                      <div className="album-tile__meta truncate">{a.artist}</div>
                    </Link>
                  ))}
                </div>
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
