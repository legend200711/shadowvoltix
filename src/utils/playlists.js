// Playlists are stored on the owner's EXISTING users/{uid} document in a
// `playlists` array. firestore.rules already let a signed-in user update their
// own users document (any field except owner/admin), and users documents are
// publicly readable — so no rules change is required.
//
// Because users documents are publicly readable, an "unlisted" playlist is
// hidden from the app UI but is NOT secret. The UI says so.
import { doc, getDoc, updateDoc } from 'firebase/firestore'
import { db } from '../firebase/config'
import { cleanText, cleanMultiline } from './sanitize'

export const MAX_PLAYLISTS = 50
// Favorites live in the same array as a reserved, never-public playlist.
export const FAVORITES_ID = '__favorites'
export const isUserPlaylist = p => p && p.id !== FAVORITES_ID
export const MAX_PLAYLIST_TRACKS = 500

function newId() {
  return 'pl_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8)
}

export async function getPlaylists(uid) {
  const snap = await getDoc(doc(db, 'users', uid))
  if (!snap.exists()) return { profile: null, playlists: [] }
  const data = snap.data()
  return { profile: data, playlists: Array.isArray(data.playlists) ? data.playlists : [] }
}

async function mutate(uid, fn) {
  const { playlists } = await getPlaylists(uid)
  const next = fn(playlists.map(p => ({ ...p, trackIds: [...(p.trackIds || [])] })))
  await updateDoc(doc(db, 'users', uid), { playlists: next })
  return next
}

export function createPlaylist(uid, { name, description = '', isPublic = true }) {
  const n = cleanText(name, 60)
  if (!n) throw new Error('Playlist name is required.')
  return mutate(uid, list => {
    if (list.length >= MAX_PLAYLISTS) throw new Error(`You can have up to ${MAX_PLAYLISTS} playlists.`)
    const now = Date.now()
    return [...list, {
      id: newId(), name: n, description: cleanMultiline(description, 300),
      isPublic: !!isPublic, trackIds: [], createdAt: now, updatedAt: now,
    }]
  })
}

export function updatePlaylist(uid, id, fields) {
  return mutate(uid, list => list.map(p => {
    if (p.id !== id) return p
    const out = { ...p, updatedAt: Date.now() }
    if ('name' in fields) {
      const n = cleanText(fields.name, 60)
      if (!n) throw new Error('Playlist name is required.')
      out.name = n
    }
    if ('description' in fields) out.description = cleanMultiline(fields.description, 300)
    if ('isPublic' in fields) out.isPublic = !!fields.isPublic
    if ('trackIds' in fields) out.trackIds = fields.trackIds.slice(0, MAX_PLAYLIST_TRACKS)
    return out
  }))
}

export function deletePlaylist(uid, id) {
  return mutate(uid, list => list.filter(p => p.id !== id))
}

export function addTrackToPlaylist(uid, id, trackId) {
  return mutate(uid, list => list.map(p => {
    if (p.id !== id) return p
    if (p.trackIds.includes(trackId)) return p
    if (p.trackIds.length >= MAX_PLAYLIST_TRACKS) throw new Error('This playlist is full.')
    return { ...p, trackIds: [...p.trackIds, trackId], updatedAt: Date.now() }
  }))
}

export function removeTrackFromPlaylist(uid, id, trackId) {
  return mutate(uid, list => list.map(p =>
    p.id === id ? { ...p, trackIds: p.trackIds.filter(t => t !== trackId), updatedAt: Date.now() } : p
  ))
}

/** Replace the Favorites track list (creates the reserved entry if needed). */
export function setFavoriteIds(uid, trackIds) {
  return mutate(uid, list => {
    const now = Date.now()
    const ids = [...new Set(trackIds)].slice(0, MAX_PLAYLIST_TRACKS)
    const i = list.findIndex(p => p.id === FAVORITES_ID)
    if (i === -1) return [...list, { id: FAVORITES_ID, name: 'Favorites', description: '', isPublic: false, trackIds: ids, createdAt: now, updatedAt: now }]
    const out = list.slice()
    out[i] = { ...out[i], isPublic: false, trackIds: ids, updatedAt: now }
    return out
  })
}
