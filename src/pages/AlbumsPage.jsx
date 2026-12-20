import { useEffect, useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import TopBar from '../components/layout/TopBar'
import { AlbumTile } from '../components/music/CollectionTiles'
import { IconAlbums } from '../components/theme/NavIcons'
import { fetchRecentCatalog } from '../utils/catalog'
import { groupAlbums } from '../utils/tracks'
import { useCatalogRefresh } from '../utils/catalogEvents'
import { useSettings } from '../contexts/SettingsContext'

// Browse albums from the newest public uploads (one cached query; Firestore has
// no "list all albums" without a new collection, which we don't add).
export default function AlbumsPage() {
  const { lowData } = useSettings()
  const [posts, setPosts] = useState(null)
  const [error, setError] = useState(false)
  const [filter, setFilter] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)

  useEffect(() => {
    let alive = true
    fetchRecentCatalog(lowData ? 120 : 300)
      .then(p => { if (alive) { setPosts(p); setError(false) } })
      .catch(() => { if (alive) setError(true) })
    return () => { alive = false }
  }, [lowData, refreshKey])
  useCatalogRefresh(() => setRefreshKey(k => k + 1))

  const albums = useMemo(() => {
    const all = groupAlbums(posts || [])
    const q = filter.trim().toLowerCase()
    return q ? all.filter(a => `${a.albumName} ${a.artist}`.toLowerCase().includes(q)) : all
  }, [posts, filter])

  return (
    <div className="page-enter">
      <TopBar />
      <div className="container page-pad">
        <header className="page-head">
          <h1 className="page-head__title"><IconAlbums size={22} /> Albums</h1>
          <p className="page-head__sub">New and recent releases from ShadowVoltix artists.</p>
        </header>
        <div className="search-bar" style={{ marginBottom: '1rem' }}>
          <Search size={18} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
          <input type="search" placeholder="Filter albums or artists…" value={filter} onChange={e => setFilter(e.target.value)} aria-label="Filter albums" />
        </div>
        {error ? (
          <div className="empty-card">Couldn’t load albums. Check your connection.</div>
        ) : posts === null ? (
          <div className="page-loading"><div className="spinner" /></div>
        ) : albums.length === 0 ? (
          <div className="empty-card">{filter ? 'No albums match that filter.' : 'No albums yet — creators can publish one from the Upload Studio.'}</div>
        ) : (
          <div className="tile-grid">{albums.map(a => <AlbumTile key={a.albumId} album={a} />)}</div>
        )}
      </div>
    </div>
  )
}
