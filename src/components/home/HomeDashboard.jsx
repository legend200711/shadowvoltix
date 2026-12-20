import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { collection, query, where, orderBy, limit, getDocs } from 'firebase/firestore'
import { Play, Pause, Flame, Sparkles, Zap } from 'lucide-react'
import { db } from '../../firebase/config'
import { usePlayer } from '../../contexts/PlayerContext'
import { useSettings } from '../../contexts/SettingsContext'
import { useAuth } from '../../contexts/AuthContext'
import { fetchRecentCatalog } from '../../utils/catalog'
import { useCatalogRefresh } from '../../utils/catalogEvents'
import { useRecentlyPlayed } from '../../utils/recent'
import { groupAlbums, postToTrack } from '../../utils/tracks'
import Shelf from '../music/Shelf'
import MusicTile from '../music/MusicTile'
import FavoriteButton from '../music/FavoriteButton'
import { AlbumTile, ArtistTile, artistsFrom } from '../music/CollectionTiles'
import CoverArt from '../ui/CoverArt'
import ArtistLink from '../ui/ArtistLink'
import { IconArtists, IconAlbums, IconPlaylists, IconLibrary, IconUpload } from '../theme/NavIcons'
import { openUploadStudio, openAuth } from '../layout/navItems'

// Landing dashboard. Two small reads (recent pool — shared/cached with search —
// and top-liked), both on existing indexes. Everything else is derived locally.
function useDashboardData() {
  const { lowData } = useSettings()
  const [recent, setRecent] = useState(null)
  const [trending, setTrending] = useState([])
  const [refreshKey, setRefreshKey] = useState(0)

  useEffect(() => {
    let alive = true
    fetchRecentCatalog(lowData ? 40 : 80).then(r => { if (alive) setRecent(r) }).catch(() => { if (alive) setRecent([]) })
    getDocs(query(collection(db, 'audioPosts'), where('hidden', '==', false), orderBy('likeCount', 'desc'), orderBy('createdAt', 'desc'), limit(lowData ? 8 : 12)))
      .then(snap => { if (alive) setTrending(snap.docs.map(d => ({ id: d.id, ...d.data() }))) })
      .catch(() => {})
    return () => { alive = false }
  }, [lowData, refreshKey])
  useCatalogRefresh(() => setRefreshKey(k => k + 1))
  return { recent, trending }
}

// Auto-generated "Mixes for you" from what's on the platform right now.
function buildMixes(recent, trending) {
  const mixes = []
  if (recent.length >= 2) mixes.push({ key: 'fresh', name: 'Fresh Drops', desc: 'The newest releases', tracks: recent.slice(0, 25), hue: 205 })
  if (trending.length >= 2) mixes.push({ key: 'loved', name: 'Most Loved', desc: 'What listeners like most', tracks: trending, hue: 225 })
  const byGenre = new Map()
  recent.forEach(p => {
    const g = p.genre || p.category
    if (!g) return
    if (!byGenre.has(g)) byGenre.set(g, [])
    byGenre.get(g).push(p)
  })
  ;[...byGenre.entries()].filter(([, t]) => t.length >= 2).sort((a, b) => b[1].length - a[1].length).slice(0, 4)
    .forEach(([g, t], i) => mixes.push({ key: `g-${g}`, name: `${g} Mix`, desc: `${t.length} tracks`, tracks: t, hue: [190, 215, 240, 200][i] }))
  return mixes
}

function MixTile({ mix }) {
  const { playTrack, track, playing, togglePlay } = usePlayer()
  const ids = useMemo(() => new Set(mix.tracks.map(t => t.id)), [mix])
  const active = track && ids.has(track.id)
  function play() {
    if (active) { togglePlay(); return }
    const q = mix.tracks.map(postToTrack)
    playTrack(q[0], q)
  }
  return (
    <button className={`mix-tile ${active ? 'current' : ''}`} onClick={play} aria-label={`${active && playing ? 'Pause' : 'Play'} ${mix.name}`}>
      <span className="mix-tile__art" style={{ '--mix-hue': mix.hue }}>
        <Zap size={30} />
        <span className="mix-tile__count">{mix.tracks.length}</span>
      </span>
      <span className="mix-tile__name truncate">{mix.name}</span>
      <span className="mix-tile__desc truncate">{mix.desc}</span>
    </button>
  )
}

function Spotlight({ post, queue }) {
  const { track, playing, buffering, playTrack, togglePlay } = usePlayer()
  const isCurrent = track?.id === post.id
  function play() {
    if (isCurrent) { togglePlay(); return }
    playTrack(postToTrack(post), queue.map(postToTrack))
  }
  return (
    <section className="spotlight" aria-label="Featured">
      <Link to={`/play/${post.id}`} className="spotlight__art">
        <div className="square"><CoverArt src={post.coverURL} alt={post.title} rounded={12} priority /></div>
      </Link>
      <div className="spotlight__body">
        <span className="eyebrow">Featured</span>
        <Link to={`/play/${post.id}`} className="spotlight__title">{post.title}</Link>
        <ArtistLink post={post} className="spotlight__artist artist-link" />
        {post.albumName && <span className="spotlight__meta truncate">{post.albumName}</span>}
        <div className="spotlight__actions">
          <button className="btn btn-primary" onClick={play} aria-label={isCurrent && playing ? `Pause ${post.title}` : `Play ${post.title}`}>
            {isCurrent && buffering ? <span className="spinner spinner-sm spinner-light" /> : isCurrent && playing ? <Pause size={16} /> : <Play size={16} />}
            {isCurrent && playing ? 'Pause' : 'Play now'}
          </button>
          <FavoriteButton id={post.id} title={post.title} size={18} className="fav-btn--boxed" />
        </div>
      </div>
    </section>
  )
}

export function HomeHero() {
  const { user } = useAuth()
  return (
    <section className="home-hero">
      <span className="home-hero__eyebrow">⚡ Out of the shadows</span>
      <h1 className="home-hero__title"><span className="glow-text">ShadowVoltix</span> <span className="home-hero__sub">Audio</span></h1>
      <p className="home-hero__tagline">Music. Beats. Remixes. Comedy. Podcasts. Anything audio.</p>
      <div className="home-hero__actions">
        <Link to="/discover" className="btn btn-primary">Explore music</Link>
        <button className="btn btn-ghost" onClick={user ? openUploadStudio : openAuth}><IconUpload size={16} /> Upload Studio</button>
      </div>
    </section>
  )
}

export default function HomeDashboard() {
  const { recent, trending } = useDashboardData()
  const played = useRecentlyPlayed()
  const list = recent || []
  const featured = useMemo(() => trending.find(p => p.coverURL) || list.find(p => p.coverURL) || trending[0] || list[0], [trending, list])
  const albums = useMemo(() => groupAlbums(list).slice(0, 12), [list])
  const artists = useMemo(() => artistsFrom(list, 12), [list])
  const mixes = useMemo(() => buildMixes(list, trending), [list, trending])
  const released = useMemo(() => list.slice(0, 14), [list])

  if (recent === null) return <div className="dash-skeleton" aria-hidden="true" />

  return (
    <div className="dashboard">
      {featured && <Spotlight post={featured} queue={trending.length ? trending : list} />}

      {played.length > 0 && (
        <Shelf title="Recently played" icon={<IconLibrary size={18} />} to="/library">
          {played.slice(0, 12).map(t => <MusicTile key={t.id} item={t} queue={played} size="sm" />)}
        </Shelf>
      )}
      {trending.length > 0 && (
        <Shelf title="Trending" icon={<Flame size={18} />} to="/discover">
          {trending.map(p => <MusicTile key={p.id} item={p} queue={trending} />)}
        </Shelf>
      )}
      {released.length > 0 && (
        <Shelf title="Recently released" icon={<Sparkles size={18} />}>
          {released.map(p => <MusicTile key={p.id} item={p} queue={released} />)}
        </Shelf>
      )}
      {artists.length > 0 && (
        <Shelf title="Featured artists" icon={<IconArtists size={18} />} to="/artists">
          {artists.map(a => <ArtistTile key={a.name} artist={a} />)}
        </Shelf>
      )}
      {albums.length > 0 && (
        <Shelf title="New albums" icon={<IconAlbums size={18} />} to="/albums">
          {albums.map(a => <AlbumTile key={a.albumId} album={a} />)}
        </Shelf>
      )}
      {mixes.length > 0 && (
        <Shelf title="Mixes for you" icon={<IconPlaylists size={18} />} to="/playlists">
          {mixes.map(m => <MixTile key={m.key} mix={m} />)}
        </Shelf>
      )}
    </div>
  )
}
