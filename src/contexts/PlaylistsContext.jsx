import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { doc, runTransaction } from 'firebase/firestore'
import { db } from '../firebase/config'
import { useAuth } from './AuthContext'
import { safeStorage } from '../utils/storage'
import { cleanText, cleanMultiline } from '../utils/sanitize'
import { randomId } from '../utils/tracks'
import { MAX_PUBLIC_PLAYLISTS, MAX_PLAYLIST_TRACKS, PLAYLIST_NAME_MAX, PLAYLIST_DESC_MAX } from '../config/constants'
import { invalidateCatalog } from '../services/catalog'

// ─────────────────────────────────────────────────────────────────────────────
// Playlists — built on the EXISTING data model, no new collections or rules:
//
//  • Public playlists are stored on the owner's own users/{uid} document as a
//    `playlists` array (+ `publicPlaylistCount`). The existing rules already
//    let a user update their own profile, and profiles are publicly readable,
//    so guests can open and play public playlists.
//  • Private playlists are kept on this device only (localStorage). Because
//    profile documents are public, storing them in Firestore would expose them.
//    Making private playlists sync across devices would need a new Firestore
//    collection + rules, which is out of scope (Firebase must not be changed).
// ─────────────────────────────────────────────────────────────────────────────

const PlaylistsContext = createContext(null)

const localKey = uid => `sv_playlists_${uid}`

export function normalizePlaylists(list) {
  if (!Array.isArray(list)) return []
  return list
    .filter(p => p && typeof p.id === 'string' && p.id)
    .map(p => ({
      id: p.id,
      name: cleanText(p.name, PLAYLIST_NAME_MAX) || 'Untitled playlist',
      description: cleanMultiline(p.description, PLAYLIST_DESC_MAX),
      trackIds: Array.isArray(p.trackIds) ? p.trackIds.filter(t => typeof t === 'string').slice(0, MAX_PLAYLIST_TRACKS) : [],
      coverURL: typeof p.coverURL === 'string' ? p.coverURL : null,
      createdAt: Number(p.createdAt) || 0,
      updatedAt: Number(p.updatedAt) || 0,
    }))
}

function addUnique(ids, tracks) {
  const set = new Set(ids)
  const out = ids.slice()
  for (const t of tracks) {
    if (t && t.id && !set.has(t.id) && out.length < MAX_PLAYLIST_TRACKS) {
      set.add(t.id)
      out.push(t.id)
    }
  }
  return out
}

export function PlaylistsProvider({ children }) {
  const { user, profile, refreshProfile } = useAuth()
  const uid = user ? user.uid : null
  const [local, setLocal] = useState([])
  const [optimistic, setOptimistic] = useState(null) // public list shown until the profile refresh lands

  useEffect(() => {
    setLocal(uid ? normalizePlaylists(safeStorage.getJSON(localKey(uid), [])) : [])
    setOptimistic(null)
  }, [uid])

  useEffect(() => { setOptimistic(null) }, [profile])

  const publicLists = useMemo(
    () => optimistic || normalizePlaylists(profile && profile.playlists),
    [optimistic, profile]
  )

  const playlists = useMemo(() => [
    ...publicLists.map(p => ({ ...p, isPublic: true })),
    ...local.map(p => ({ ...p, isPublic: false })),
  ].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)), [publicLists, local])

  const saveLocal = useCallback(next => {
    if (!uid) return
    setLocal(next)
    safeStorage.setJSON(localKey(uid), next)
  }, [uid])

  const mutatePublic = useCallback(async fn => {
    if (!uid) throw new Error('Sign in to save playlists.')
    const ref = doc(db, 'users', uid)
    let result = null
    await runTransaction(db, async tx => {
      const snap = await tx.get(ref)
      const current = normalizePlaylists(snap.exists() ? snap.data().playlists : [])
      const next = fn(current)
      if (next.length > MAX_PUBLIC_PLAYLISTS) throw new Error(`You can share up to ${MAX_PUBLIC_PLAYLISTS} public playlists.`)
      result = next
      tx.update(ref, { playlists: next, publicPlaylistCount: next.length })
    })
    setOptimistic(result)
    invalidateCatalog('plOwners')
    invalidateCatalog(`user:${uid}`)
    refreshProfile().catch(() => {})
    return result
  }, [uid, refreshProfile])

  const findList = useCallback(id => playlists.find(p => p.id === id) || null, [playlists])

  const createPlaylist = useCallback(async ({ name, description = '', isPublic = false, tracks = [] }) => {
    if (!uid) throw new Error('Sign in to create playlists.')
    const cleanName = cleanText(name, PLAYLIST_NAME_MAX)
    if (!cleanName) throw new Error('Give your playlist a name.')
    const now = Date.now()
    const list = {
      id: randomId(12),
      name: cleanName,
      description: cleanMultiline(description, PLAYLIST_DESC_MAX),
      trackIds: addUnique([], tracks),
      coverURL: (tracks.find(t => t && t.coverURL) || {}).coverURL || null,
      createdAt: now,
      updatedAt: now,
    }
    if (isPublic) await mutatePublic(cur => [list, ...cur])
    else saveLocal([list, ...local])
    return list
  }, [uid, mutatePublic, saveLocal, local])

  const updateList = useCallback(async (id, fn) => {
    const target = findList(id)
    if (!target) throw new Error('Playlist not found.')
    const apply = p => {
      const next = fn(p)
      return { ...next, updatedAt: Date.now() }
    }
    if (target.isPublic) await mutatePublic(cur => cur.map(p => (p.id === id ? apply(p) : p)))
    else saveLocal(local.map(p => (p.id === id ? apply(p) : p)))
  }, [findList, mutatePublic, saveLocal, local])

  const addTracks = useCallback(async (id, tracks) => {
    const list = (Array.isArray(tracks) ? tracks : [tracks]).filter(Boolean)
    let added = 0
    await updateList(id, p => {
      const trackIds = addUnique(p.trackIds, list)
      added = trackIds.length - p.trackIds.length
      const coverURL = p.coverURL || (list.find(t => t.coverURL) || {}).coverURL || null
      return { ...p, trackIds, coverURL }
    })
    return added
  }, [updateList])

  const removeTrack = useCallback((id, trackId) =>
    updateList(id, p => ({ ...p, trackIds: p.trackIds.filter(t => t !== trackId) })), [updateList])

  const moveTrack = useCallback((id, from, to) =>
    updateList(id, p => {
      const ids = p.trackIds.slice()
      if (from < 0 || to < 0 || from >= ids.length || to >= ids.length) return p
      const [x] = ids.splice(from, 1)
      ids.splice(to, 0, x)
      return { ...p, trackIds: ids }
    }), [updateList])

  const renamePlaylist = useCallback((id, { name, description }) =>
    updateList(id, p => ({
      ...p,
      name: cleanText(name, PLAYLIST_NAME_MAX) || p.name,
      description: description === undefined ? p.description : cleanMultiline(description, PLAYLIST_DESC_MAX),
    })), [updateList])

  const deletePlaylist = useCallback(async id => {
    const target = findList(id)
    if (!target) return
    if (target.isPublic) await mutatePublic(cur => cur.filter(p => p.id !== id))
    else saveLocal(local.filter(p => p.id !== id))
  }, [findList, mutatePublic, saveLocal, local])

  /** Move a playlist between "public (profile)" and "private (this device)". */
  const setVisibility = useCallback(async (id, makePublic) => {
    const target = findList(id)
    if (!target || target.isPublic === makePublic) return
    const { isPublic: _ignored, ...data } = target
    const moved = { ...data, updatedAt: Date.now() }
    if (makePublic) {
      await mutatePublic(cur => [moved, ...cur.filter(p => p.id !== id)])
      saveLocal(local.filter(p => p.id !== id))
    } else {
      saveLocal([moved, ...local.filter(p => p.id !== id)])
      await mutatePublic(cur => cur.filter(p => p.id !== id))
    }
  }, [findList, mutatePublic, saveLocal, local])

  const value = useMemo(() => ({
    playlists, signedIn: !!uid, findList,
    createPlaylist, addTracks, removeTrack, moveTrack, renamePlaylist, deletePlaylist, setVisibility,
  }), [playlists, uid, findList, createPlaylist, addTracks, removeTrack, moveTrack, renamePlaylist, deletePlaylist, setVisibility])

  return <PlaylistsContext.Provider value={value}>{children}</PlaylistsContext.Provider>
}

export function usePlaylists() {
  const ctx = useContext(PlaylistsContext)
  if (!ctx) throw new Error('usePlaylists must be used inside PlaylistsProvider')
  return ctx
}
