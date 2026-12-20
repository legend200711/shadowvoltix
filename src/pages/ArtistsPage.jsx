import { useEffect, useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import TopBar from '../components/layout/TopBar'
import { ArtistTile, artistsFrom } from '../components/music/CollectionTiles'
import { IconArtists } from '../components/theme/NavIcons'
import { fetchRecentCatalog } from '../utils/catalog'
import { useCatalogRefresh } from '../utils/catalogEvents'
import { useSettings } from '../contexts/SettingsContext'

export default function ArtistsPage() {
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

  const artists = useMemo(() => {
    const all = artistsFrom(posts || [], 200)
    const q = filter.trim().toLowerCase()
    return q ? all.filter(a => a.name.toLowerCase().includes(q)) : all
  }, [posts, filter])

  return (
    <div className="page-enter">
      <TopBar />
      <div className="container page-pad">
        <header className="page-head">
          <h1 className="page-head__title"><IconArtists size={22} /> Artists</h1>
          <p className="page-head__sub">The voices behind the storm.</p>
        </header>
        <div className="search-bar" style={{ marginBottom: '1rem' }}>
          <Search size={18} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
          <input type="search" placeholder="Filter artists…" value={filter} onChange={e => setFilter(e.target.value)} aria-label="Filter artists" />
        </div>
        {error ? (
          <div className="empty-card">Couldn’t load artists. Check your connection.</div>
        ) : posts === null ? (
          <div className="page-loading"><div className="spinner" /></div>
        ) : artists.length === 0 ? (
          <div className="empty-card">{filter ? 'No artists match that filter.' : 'No artists yet.'}</div>
        ) : (
          <div className="artist-grid">{artists.map(a => <ArtistTile key={a.name} artist={a} />)}</div>
        )}
      </div>
    </div>
  )
}
