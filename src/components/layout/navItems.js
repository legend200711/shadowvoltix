// Single source of truth for the main navigation (desktop rail + mobile menu).
import {
  IconHome, IconDiscover, IconLibrary, IconAlbums, IconArtists, IconPlaylists,
  IconUpload, IconFavorites, IconProfile, IconSettings,
} from '../theme/NavIcons'

export const OPEN_UPLOAD_EVENT = 'sv:open-upload'
export const OPEN_AUTH_EVENT = 'sv:open-auth'

/** Opens the Upload Studio (or the sign-in modal for guests). Handled in GlobalModals. */
export function openUploadStudio() {
  window.dispatchEvent(new Event(OPEN_UPLOAD_EVENT))
}
export function openAuth() {
  window.dispatchEvent(new Event(OPEN_AUTH_EVENT))
}

export function mainNav(user) {
  return [
    { key: 'home', label: 'Home', to: '/', end: true, Icon: IconHome },
    { key: 'discover', label: 'Discover', to: '/discover', Icon: IconDiscover },
    { key: 'library', label: 'Music Library', to: '/library', Icon: IconLibrary },
    { key: 'albums', label: 'Albums', to: '/albums', Icon: IconAlbums },
    { key: 'artists', label: 'Artists', to: '/artists', Icon: IconArtists },
    { key: 'playlists', label: 'Playlists', to: '/playlists', Icon: IconPlaylists },
    { key: 'upload', label: 'Upload Studio', action: openUploadStudio, Icon: IconUpload, accent: true },
    { key: 'favorites', label: 'Favorites', to: '/favorites', Icon: IconFavorites },
    user
      ? { key: 'profile', label: 'Profile', to: `/profile/${user.uid}`, Icon: IconProfile }
      : { key: 'signin', label: 'Sign in', action: openAuth, Icon: IconProfile },
  ]
}

export const settingsNav = { key: 'settings', label: 'Settings', to: '/settings', Icon: IconSettings }
