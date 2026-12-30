import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Search, X, Flame, Disc3, Users, ListMusic, Music2, LayoutGrid, RotateCcw } from 'lucide-react'
import { useSettings } from '../contexts/SettingsContext'
import {
  fetchRecentWindow, fetchTrending, fetchArtists, fetchPlaylistOwners, fetchCategory,
  searchTitlePrefix, searchArtistsPrefix,
} from '../services/catalog'
import { normalizePlaylists } from '../contexts/PlaylistsContext'
import { groupAlbums, getArtistName, uniqueById } from '../utils/tracks'
import { normalizeForSearch } from '../utils/sanitize'
import { CATEGORIES, CATEGORY_ICONS } from '../config/constants'
import TrackRow from '../components/audio/TrackRow'
import AudioCard from '../components/audio/AudioCard'
import AlbumCard from '../components/cards/AlbumCard'
import ArtistCard from '../components/cards/ArtistCard'
import PlaylistCard from '../components/cards/PlaylistCard'

// Firestore has no full-text search, so search combines:
//  • a server-side title prefix query (existing hidden+title index), and
//  • a substring match over the newest uploads (title, artist, album, genre,
//    tags, description), plus artist-name prefix queries on profiles.
const WINDOW = 150
const TABS = [
  { id: 'all', label: 'All' },
  { id: 'songs', label: 'Songs' },
  { id: 'artists', label: 'Artists' },
  { id: 'albums', label: 'Albums' },
  { id: 'playlists', label: 'Playlists' },
]

function matches(post, q) {
  const fields = [post.title, getArtistName(post), post.albumName, post.albumArtist, post.genre, post.category, post.description]
  if (fields.some(f => f && normalizeForSearch(f).includes(q))) return true
  return Array.isArray(post.tags) && post.tags.some(t => normalizeForSearch(t).includes(q))
}

function scorePost(post, q) {
  const title = normalizeForSearch(post.title)
  const artist = normalizeForSearch(getArtistName(post))
  if (title === q) return 0
  if (title.startsWith(q)) return 1
  if (artist.startsWith(q)) return 2
  if (title.includes(q)) return 3
  return 4
}

function useAsync(loader, deps) {
  const [state, setState] = useState({ status: 'loading', data: null })
  const [nonce, setNonce] = useState(0)
  useEffect(() => {
    let cancelled = false
    if (!loader) { setState({ status: 'idle', data: null }); return undefined }
    setState(s => ({ status: 'loading', data: s.data }))
    loader()
      .then(data => { if (!cancelled) setState({ status: 'ready', data }) })
      .catch(() => { if (!cancelled) setState({ status: 'error', data: null }) })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, nonce])
  return [state, () => setNonce(n => n + 1)]
}

function SearchResults({ term }) {
  const q = normalizeForSearch(term)
  const [tab, setTab] = useState('all')
  const [state, retry] = useAsync(() => Promise.all([
    searchTitlePrefix(term).catch(() => []),
    fetchRecentWindow(WINDOW).catch(() => []),
    searchArtistsPrefix(term).catch(() => []),
    fetchPlaylistOwners(20).catch(() => []),
  ]), [term])

  const results = useMemo(() => {
    if (!state.data) return null
    const [prefix, recent, users, owners] = state.data
    const songs = uniqueById(prefix.concat(recent.filter(p => matches(p, q))))
      .filter(p => p.hidden !== true)
      .sort((a, b) => scorePost(a, q) - scorePost(b, q))
    const albumsFromSongs = groupAlbums(recent.filter(p => p.albumId && (matches(p, q))))
    const albums = albumsFromSongs.filter(a => normalizeForSearch(a.albumName).includes(q) || normalizeForSearch(a.artistName).includes(q))

    // Artists: profiles matching by name, plus credited names on matching songs.
    const artistMap = new Map()
    users.forEach(u => artistMap.set(u.id, { ...u, uid: u.id }))
    recent.forEach(p => {
      const name = getArtistName(p)
      if (name && normalizeForSearch(name).includes(q) && !artistMap.has(p.uid)) {
        artistMap.set(p.uid, { uid: p.uid, id: p.uid, displayName: name, photoURL: p.creatorPhotoURL || null, audioCount: recent.filter(x => x.uid === p.uid).length })
      }
    })
    const artists = Array.from(artistMap.values())

    const playlists = []
    owners.forEach(o => normalizePlaylists(o.playlists).forEach(pl => {
      if (normalizeForSearch(pl.name).includes(q) || normalizeForSearch(pl.description).includes(q)) {
        playlists.push({ playlist: pl, ownerUid: o.id, ownerName: o.artistName || o.displayName })
      }
    }))
    return { songs, albums, artists, playlists }
  }, [state.data, q])

  if (state.status === 'loading' && !results) {
    return <div className="page-center page-center--inline"><div className="spinner" aria-label="Searching" /></div>
  }
  if (state.status === 'error') {
    return <p className="notice notice--error">Search failed. <button type="button" className="link-btn" onClick={retry}><RotateCcw size={13} /> Retry</button></p>
  }
  if (!results) return null

  const counts = { songs: results.songs.length, artists: results.artists.length, albums: results.albums.length, playlists: results.playlists.length }
  const total = counts.songs + counts.artists + counts.albums + counts.playlists
  if (!total) {
    return (
      <div className="empty-state empty-state--inline">
        <Search size={28} className="text-muted" aria-hidden="true" />
        <p className="text-muted">Nothing found for “{term}”. Try a song title, an artist name or a genre.</p>
      </div>
    )
  }

  const show = id => tab === 'all' || tab === id
  return (
    <div className="search-results" aria-live="polite">
      <div className="chips" role="tablist" aria-label="Result type">
        {TABS.map(t => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={`chip${tab === t.id ? ' active' : ''}`}
            onClick={() => setTab(t.id)}
            disabled={t.id !== 'all' && !counts[t.id]}
          >
            {t.label}{t.id !== 'all' ? ` ${counts[t.id]}` : ''}
          </button>
        ))}
      </div>

      {show('artists') && counts.artists > 0 && (
        <section className="section">
          <div className="section-header"><h2 className="section-title"><Users size={18} aria-hidden="true" /> Artists</h2></div>
          <div className="card-row">
            {(tab === 'all' ? results.artists.slice(0, 8) : results.artists).map(a => <ArtistCard key={a.uid} artist={a} />)}
          </div>
        </section>
      )}
      {show('songs') && counts.songs > 0 && (
        <section className="section">
          <div className="section-header"><h2 className="section-title"><Music2 size={18} aria-hidden="true" /> Songs</h2></div>
          <div className="track-list">
            {(tab === 'all' ? results.songs.slice(0, 8) : results.songs).map(t => <TrackRow key={t.id} track={t} list={results.songs} showAlbum />)}
          </div>
          {tab === 'all' && counts.songs > 8 && <button type="button" className="link-btn" onClick={() => setTab('songs')}>See all {counts.songs} songs</button>}
        </section>
      )}
      {show('albums') && counts.albums > 0 && (
        <section className="section">
          <div className="section-header"><h2 className="section-title"><Disc3 size={18} aria-hidden="true" /> Albums</h2></div>
          <div className="card-grid">
            {results.albums.map(a => <AlbumCard key={a.albumId} album={a} />)}
          </div>
        </section>
      )}
      {show('playlists') && counts.playlists > 0 && (
        <section className="section">
          <div className="section-header"><h2 className="section-title"><ListMusic size={18} aria-hidden="true" /> Playlists</h2></div>
          <div className="card-grid">
            {results.playlists.map(p => <PlaylistCard key={`${p.ownerUid}:${p.playlist.id}`} playlist={p.playlist} ownerUid={p.ownerUid} ownerName={p.ownerName} />)}
          </div>
        </section>
      )}
      <p className="field-hint">Search looks at song titles, artists, albums, genres and tags.</p>
    </div>
  )
}

function CategoryBrowser({ category, onClose }) {
  const [state, retry] = useAsync(() => fetchCategory(category, 24), [category])
  return (
    <section className="section">
      <div className="section-header">
        <h2 className="section-title"><span aria-hidden="true">{CATEGORY_ICONS[category]}</span> {category}</h2>
        <button type="button" className="link-btn" onClick={onClose}><X size={13} /> Close</button>
      </div>
      {state.status === 'loading' && <div className="page-center page-center--inline"><div className="spinner" /></div>}
      {state.status === 'error' && <p className="notice notice--error">Could not load {category}. <button type="button" className="link-btn" onClick={retry}>Retry</button></p>}
      {state.status === 'ready' && !state.data.length && <p className="empty-note">No {category} uploads yet.</p>}
      {state.status === 'ready' && state.data.length > 0 && (
        <div className="track-list">
          {state.data.map(t => <TrackRow key={t.id} track={t} list={state.data} showAlbum />)}
        </div>
      )}
    </section>
  )
}

export default function DiscoverPage() {
  const [params, setParams] = useSearchParams()
  const { lowData } = useSettings()
  const inputRef = useRef(null)
  const initial = params.get('q') || ''
  const [text, setText] = useState(initial)
  const [term, setTerm] = useState(initial.trim())
  const [category, setCategory] = useState(() => (CATEGORIES.includes(params.get('cat')) ? params.get('cat') : ''))

  // /discover?focus=search (top bar search button) focuses the box.
  useEffect(() => {
    if (params.get('focus') === 'search' && inputRef.current) {
      try { inputRef.current.focus() } catch { /* ignore */ }
      const next = new URLSearchParams(params)
      next.delete('focus')
      setParams(next, { replace: true })
    }
  }, [params, setParams])

  // Debounce typing; keep ?q= in the URL so searches can be shared and survive "back".
  useEffect(() => {
    const t = setTimeout(() => {
      const v = text.trim()
      setTerm(v.length >= 2 ? v : '')
      const next = new URLSearchParams(params)
      if (v.length >= 2) next.set('q', v); else next.delete('q')
      if (next.toString() !== params.toString()) setParams(next, { replace: true })
    }, 350)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text])

  const searching = term.length >= 2

  const [trending] = useAsync(searching ? null : () => fetchTrending(8), [searching])
  const [artists] = useAsync(searching ? null : () => fetchArtists(16), [searching])
  const [recent] = useAsync(searching || lowData ? null : () => fetchRecentWindow(WINDOW), [searching, lowData])
  const [owners] = useAsync(searching || lowData ? null : () => fetchPlaylistOwners(12), [searching, lowData])

  const newAlbums = useMemo(() => (recent.data ? groupAlbums(recent.data).filter(a => a.trackCount > 0).slice(0, 10) : []), [recent.data])
  const newSingles = useMemo(() => (recent.data ? recent.data.filter(p => !p.albumId).slice(0, 8) : []), [recent.data])
  const playlists = useMemo(() => {
    const out = []
    ;(owners.data || []).forEach(o => normalizePlaylists(o.playlists).forEach(pl => {
      if (pl.trackIds.length) out.push({ playlist: pl, ownerUid: o.id, ownerName: o.artistName || o.displayName })
    }))
    return out.sort((a, b) => (b.playlist.updatedAt || 0) - (a.playlist.updatedAt || 0)).slice(0, 10)
  }, [owners.data])

  const pickCategory = c => {
    setCategory(c)
    const next = new URLSearchParams(params)
    if (c) next.set('cat', c); else next.delete('cat')
    setParams(next, { replace: true })
  }

  return (
    <div className="page discover-page">
      <form className="search-bar" role="search" onSubmit={e => { e.preventDefault(); setTerm(text.trim().length >= 2 ? text.trim() : '') }}>
        <Search size={18} className="text-muted" aria-hidden="true" />
        <input
          ref={inputRef}
          type="search"
          inputMode="search"
          enterKeyHint="search"
          placeholder="Search songs, artists, albums, playlists…"
          aria-label="Search"
          value={text}
          onChange={e => setText(e.target.value)}
          autoComplete="off"
        />
        {text && (
          <button type="button" className="search-bar__clear" onClick={() => { setText(''); setTerm('') }} aria-label="Clear search">
            <X size={16} />
          </button>
        )}
      </form>

      {searching ? (
        <SearchResults term={term} />
      ) : (
        <>
          <section className="section">
            <div className="section-header"><h2 className="section-title"><LayoutGrid size={18} aria-hidden="true" /> Browse</h2></div>
            <div className="category-grid">
              {CATEGORIES.map(c => (
                <button
                  key={c}
                  type="button"
                  className={`category-tile${category === c ? ' is-active' : ''}`}
                  onClick={() => pickCategory(category === c ? '' : c)}
                  aria-pressed={category === c}
                >
                  <span className="category-tile__icon" aria-hidden="true">{CATEGORY_ICONS[c]}</span>
                  <span>{c}</span>
                </button>
              ))}
            </div>
          </section>

          {category && <CategoryBrowser category={category} onClose={() => pickCategory('')} />}

          {trending.status === 'ready' && trending.data.length > 0 && (
            <section className="section">
              <div className="section-header"><h2 className="section-title"><Flame size={18} aria-hidden="true" /> Trending</h2></div>
              <div className="track-list">
                {trending.data.map((t, i) => <TrackRow key={t.id} track={t} list={trending.data} index={i + 1} showAlbum />)}
              </div>
            </section>
          )}

          {newAlbums.length > 0 && (
            <section className="section">
              <div className="section-header"><h2 className="section-title"><Disc3 size={18} aria-hidden="true" /> New albums &amp; EPs</h2></div>
              <div className="card-row">
                {newAlbums.map(a => <AlbumCard key={a.albumId} album={a} />)}
              </div>
            </section>
          )}

          {artists.status === 'ready' && artists.data.length > 0 && (
            <section className="section">
              <div className="section-header"><h2 className="section-title"><Users size={18} aria-hidden="true" /> Artists</h2></div>
              <div className="card-row">
                {artists.data.map(a => <ArtistCard key={a.id} artist={{ ...a, uid: a.id }} />)}
              </div>
            </section>
          )}

          {playlists.length > 0 && (
            <section className="section">
              <div className="section-header"><h2 className="section-title"><ListMusic size={18} aria-hidden="true" /> Community playlists</h2></div>
              <div className="card-row">
                {playlists.map(p => <PlaylistCard key={`${p.ownerUid}:${p.playlist.id}`} playlist={p.playlist} ownerUid={p.ownerUid} ownerName={p.ownerName} />)}
              </div>
            </section>
          )}

          {newSingles.length > 0 && (
            <section className="section">
              <div className="section-header"><h2 className="section-title"><Music2 size={18} aria-hidden="true" /> New songs</h2></div>
              {newSingles.map(p => <AudioCard key={p.id} post={p} queue={newSingles} />)}
            </section>
          )}

          {(trending.status === 'loading' || artists.status === 'loading') && (
            <div className="page-center page-center--inline"><div className="spinner" aria-label="Loading" /></div>
          )}
          {trending.status === 'error' && artists.status === 'error' && (
            <p className="notice notice--error">Could not load music. Check your connection, then pull to refresh or reopen this page.</p>
          )}
        </>
      )}
    </div>
  )
}
