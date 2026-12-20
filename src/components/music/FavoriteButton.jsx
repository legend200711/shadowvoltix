import { useFavorites } from '../../contexts/FavoritesContext'
import { useToast } from '../../contexts/ToastContext'
import { IconFavorites } from '../theme/NavIcons'

// Star toggle: saves a song to Favorites (account if signed in, this device otherwise).
export default function FavoriteButton({ id, title = 'song', size = 18, className = '' }) {
  const { isFavorite, toggleFavorite } = useFavorites()
  const toast = useToast()
  const on = isFavorite(id)
  function handle(e) {
    e.stopPropagation()
    e.preventDefault()
    toggleFavorite(id)
      .then(added => toast.success(added ? 'Added to Favorites' : 'Removed from Favorites'))
      .catch(() => toast.error('Could not update Favorites.'))
  }
  return (
    <button
      type="button"
      className={`fav-btn ${on ? 'on' : ''} ${className}`}
      onClick={handle}
      aria-pressed={on}
      aria-label={on ? `Remove ${title} from Favorites` : `Add ${title} to Favorites`}
      title={on ? 'In Favorites' : 'Add to Favorites'}
    >
      <IconFavorites size={size} />
    </button>
  )
}
