import { memo } from 'react'
import { Link } from 'react-router-dom'
import Avatar from '../common/Avatar'

/** Round artist tile (creator account). */
function ArtistCard({ artist }) {
  const uid = artist.uid || artist.id
  const name = artist.artistName || artist.displayName || 'Artist'
  const count = Number(artist.audioCount) || 0
  return (
    <Link to={`/artist/${uid}`} className="artist-card">
      <Avatar src={artist.photoURL} name={name} size={88} className="artist-card__avatar" />
      <span className="artist-card__name truncate">{name}</span>
      <span className="artist-card__sub">{count} song{count === 1 ? '' : 's'}</span>
    </Link>
  )
}

export default memo(ArtistCard)
