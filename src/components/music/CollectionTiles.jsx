import { Link } from 'react-router-dom'
import { albumPath, artistPath } from '../../utils/tracks'
import CoverArt from '../ui/CoverArt'
import Avatar from '../ui/Avatar'

export function AlbumTile({ album }) {
  return (
    <Link to={albumPath(album.albumId)} className="album-tile music-tile music-tile--md">
      <div className="music-tile__art"><div className="square"><CoverArt src={album.coverURL} alt={album.albumName} rounded={10} /></div></div>
      <div className="music-tile__info">
        <span className="music-tile__title truncate">{album.albumName}</span>
        <span className="music-tile__artist truncate">{album.artist}{album.tracks?.length ? ` · ${album.tracks.length} songs` : ''}</span>
      </div>
    </Link>
  )
}

export function ArtistTile({ artist }) {
  return (
    <Link to={artistPath(artist.name)} className="artist-tile">
      <span className="artist-tile__ring"><Avatar name={artist.name} src={artist.photo || null} size={84} /></span>
      <span className="artist-tile__name truncate">{artist.name}</span>
      {artist.count ? <span className="artist-tile__meta">{artist.count} {artist.count === 1 ? 'song' : 'songs'}</span> : null}
    </Link>
  )
}

/** Artists from a list of posts, most songs first. */
export function artistsFrom(posts, max = 24) {
  const m = new Map()
  posts.forEach(p => {
    const name = p.artistName
    if (!name) return
    const a = m.get(name) || { name, count: 0, photo: null }
    a.count++
    if (!a.photo && p.creatorPhotoURL && p.creatorName === name) a.photo = p.creatorPhotoURL
    m.set(name, a)
  })
  return [...m.values()].sort((a, b) => b.count - a.count).slice(0, max)
}
