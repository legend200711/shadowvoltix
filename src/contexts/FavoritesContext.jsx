// Favorites ("starred" songs) + Recently played.
//
// • Favorites: signed-in users → the reserved `__favorites` entry in the
//   existing `playlists` array on their own users/{uid} doc (allowed by the
//   current rules). Guests → this device (localStorage). A guest's device
//   favorites are merged into the account the first time they sign in.
// • Recently played lives in utils/recent.js (device only).
// No new collections, no rules changes.
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { useAuth } from './AuthContext'
import { getPlaylists, setFavoriteIds, FAVORITES_ID, MAX_PLAYLIST_TRACKS } from '../utils/playlists'
import { onCatalogChange } from '../utils/catalogEvents'

const KEY_FAV = 'sv_favorites'

function readJSON(key, fallback) {
  try { const v = JSON.parse(localStorage.getItem(key)); return Array.isArray(v) ? v : fallback } catch { return fallback }
}
function writeJSON(key, v) {
  try { localStorage.setItem(key, JSON.stringify(v)) } catch { /* ignore */ }
}

const FavoritesContext = createContext(null)

export function FavoritesProvider({ children }) {
  const { user } = useAuth()
  const [ids, setIds] = useState(() => readJSON(KEY_FAV, []))
  const [ready, setReady] = useState(!user)
  const idsRef = useRef(ids)
  idsRef.current = ids
  const saveChain = useRef(Promise.resolve())

  // Load on sign-in / out
  useEffect(() => {
    let alive = true
    if (!user) { setIds(readJSON(KEY_FAV, [])); setReady(true); return }
    setReady(false)
    getPlaylists(user.uid).then(({ playlists }) => {
      if (!alive) return
      const cloud = playlists.find(p => p.id === FAVORITES_ID)?.trackIds || []
      const local = readJSON(KEY_FAV, [])
      const merged = [...new Set([...cloud, ...local])].slice(0, MAX_PLAYLIST_TRACKS)
      setIds(merged)
      setReady(true)
      if (local.length) {
        setFavoriteIds(user.uid, merged).then(() => writeJSON(KEY_FAV, [])).catch(() => {})
      }
    }).catch(() => { if (alive) { setIds([]); setReady(true) } })
    return () => { alive = false }
  }, [user])

  const persist = useCallback(next => {
    if (!user) { writeJSON(KEY_FAV, next); return Promise.resolve() }
    // Serialise writes so quick taps can't overwrite each other.
    saveChain.current = saveChain.current.catch(() => {}).then(() => setFavoriteIds(user.uid, idsRef.current))
    return saveChain.current
  }, [user])

  const toggleFavorite = useCallback(id => {
    if (!id) return Promise.resolve(false)
    const has = idsRef.current.includes(id)
    const next = has ? idsRef.current.filter(x => x !== id) : [id, ...idsRef.current].slice(0, MAX_PLAYLIST_TRACKS)
    idsRef.current = next
    setIds(next)
    return persist(next).then(() => !has, err => {
      // Roll back on failure
      const back = has ? [id, ...idsRef.current] : idsRef.current.filter(x => x !== id)
      idsRef.current = back
      setIds(back)
      throw err
    })
  }, [persist])

  // Deleted songs drop out of favorites
  useEffect(() => onCatalogChange(({ type, ids: gone }) => {
    if (type !== 'deleted' || !gone?.length) return
    const set = new Set(gone)
    if (!idsRef.current.some(x => set.has(x))) return
    const next = idsRef.current.filter(x => !set.has(x))
    idsRef.current = next
    setIds(next)
    persist(next).catch(() => {})
  }), [persist])

  const isFavorite = useCallback(id => ids.includes(id), [ids])

  return (
    <FavoritesContext.Provider value={{ favoriteIds: ids, isFavorite, toggleFavorite, favoritesReady: ready }}>
      {children}
    </FavoritesContext.Provider>
  )
}

export function useFavorites() {
  const ctx = useContext(FavoritesContext)
  if (!ctx) throw new Error('useFavorites must be used inside FavoritesProvider')
  return ctx
}
