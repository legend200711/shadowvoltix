import { useEffect, useMemo, useState } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { ChevronLeft, Play, Shuffle, Share2, Disc3, Music2 } from 'lucide-react'
import TopBar from '../components/layout/TopBar'
import TrackRow from '../components/audio/TrackRow'
import CoverArt from '../components/ui/CoverArt'
import Avatar from '../components/ui/Avatar'
import { usePlayer } from '../contexts/PlayerContext'
import { useToast } from '../contexts/ToastContext'
import { fetchArtistTracks, fetchArtistProfiles } from '../utils/catalog'
import { postToTrack, shareLink, groupAlbums, albumPath } from '../utils/tracks'
import { useCatalogRefresh } from '../utils/catalogEvents'
import { PageMessage } from './AlbumPage'

// Public artist page: /#/artist/<name>. Lists every public song published
// under this artist name, grouped into albums and singles. If a creator has
// set this as their artist name, their photo and biography are shown.
export default function ArtistPage() {
  const { name: rawName } = useParams()
  const name = decodeURIComponent(rawName || '')
  const navigate = useNavigate()
  const toast = useToast()
  const { playTrack, shuffle, toggleShuffle } = usePlayer()
  const [tracks, setTracks] = useState(null)
  const [profiles, setProfiles] = useState([])
  const [error, setError] = useState(false)

  useEffect(() => {
    let alive = true
    setTracks(null)
    setError(false)
    Promise.all([fetchArtistTracks(name), fetchArtistProfiles(name)])
      .then(([t, p]) => { if (alive) { setTracks(t); setProfiles(p) } })
      .catch(() => { if (alive) setError(true) })
    return () => { alive = false }
  }, [name])

  // Songs uploaded/deleted → refresh quietly (no spinner)
  useCatalogRefresh(() => {
    Promise.all([fetchArtistTracks(name), fetchArtistProfiles(name)])
      .then(([t, p]) => { setTracks(t); setProfiles(p) })
      .catch(() => {})
  })

  const albums = useMemo(() => (tracks ? groupAlbums(tracks) : []), [tracks])
  const singles = useMemo(() => (tracks ? tracks.filter(t => !t.albumId) : []), [tracks])

  if (error) return <PageMessage icon="📡" title="Couldn't load artist" text="Check your connection and try again." onBack={() => navigate(-1)} />
  if (!tracks) return <div className="page-loading"><div className="spinner" /></div>
  if (!tracks.length) return <PageMessage icon="🎤" title="Artist not found" text={`No public songs by "${name}" yet.`} onBack={() => navigate('/')} />

  // Prefer the profile of a creator who actually uploaded under this name
  const uploaderIds = new Set(tracks.map(t => t.uid))
  const profile = profiles.find(p => uploaderIds.has(p.uid)) || null
  const uploaders = [...new Map(tracks.map(t => [t.uid, t.creatorName])).entries()]
  const latest = tracks[0]

  function playAll(shuffled) {
    if (shuffled !== shuffle) toggleShuffle()
    const list = tracks.map(postToTrack)
    playTrack(shuffled ? list[Math.floor(Math.random() * list.length)] : list[0], list)
  }

  return (
    <div className="page-enter">
      <TopBar />
      <div className="container" style={{ paddingTop: '1rem' }}>
        <button className="btn btn-ghost sm" style={{ marginBottom: '1rem' }} onClick={() => navigate(-1)}><ChevronLeft size={16} /> Back</button>

        <div className="artist-header">
          <Avatar src={profile?.photoURL} name={name} size={112} style={{ border: '3px solid var(--neon-blue)' }} />
          <span className="eyebrow" style={{ marginTop: '0.75rem' }}><Music2 size={12} /> Artist</span>
          <h1 className="collection-title" style={{ textAlign: 'center' }}>{name}</h1>
          <div className="text-muted" style={{ fontSize: '0.8rem' }}>
            {tracks.length} song{tracks.length === 1 ? '' : 's'}{albums.length ? ` · ${albums.length} album${albums.length === 1 ? '' : 's'}` : ''}
            {latest?.releaseDate ? ` · Latest release ${latest.releaseDate}` : ''}
          </div>
          {profile?.bio && <p className="artist-bio">{profile.bio}</p>}
          <div className="collection-actions" style={{ justifyContent: 'center' }}>
            <button className="btn btn-primary" onClick={() => playAll(false)}><Play size={16} /> Play</button>
            <button className="btn btn-ghost" onClick={() => playAll(true)}><Shuffle size={16} /> Shuffle</button>
            <button className="btn btn-ghost" onClick={() => shareLink({ title: `${name} on ShadowVoltix`, path: `/artist/${encodeURIComponent(name)}` }, toast)}><Share2 size={16} /> Share</button>
          </div>
        </div>

        {albums.length > 0 && (
          <section style={{ marginBottom: '1.5rem' }}>
            <div className="section-header"><span className="section-title"><Disc3 size={16} /> <span>Albums</span></span></div>
            <div className="album-grid">
              {albums.map(a => (
                <Link key={a.albumId} to={albumPath(a.albumId)} className="album-tile">
                  <div className="square"><CoverArt src={a.coverURL} alt={a.albumName} rounded={10} /></div>
                  <div className="album-tile__title truncate">{a.albumName}</div>
                  <div className="album-tile__meta truncate">{a.releaseDate ? a.releaseDate.slice(0, 4) + ' · ' : ''}{a.tracks.length} songs</div>
                </Link>
              ))}
            </div>
          </section>
        )}

        {singles.length > 0 && (
          <section style={{ marginBottom: '1.5rem' }}>
            <div className="section-header"><span className="section-title">🎵 <span>{albums.length ? 'Singles & songs' : 'Songs'}</span></span></div>
            <div className="track-list">
              {singles.map(t => <TrackRow key={t.id} post={t} queue={singles} />)}
            </div>
          </section>
        )}

        <p className="text-muted" style={{ fontSize: '0.72rem', textAlign: 'center', paddingBottom: '1rem' }}>
          Uploaded by {uploaders.map(([uid, n], i) => (
            <span key={uid}>{i > 0 && ', '}<Link to={`/profile/${uid}`}>{n || 'creator'}</Link></span>
          ))}
        </p>
      </div>
    </div>
  )
}
