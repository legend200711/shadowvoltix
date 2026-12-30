// Read-only catalogue queries with a small in-memory cache.
//
// Every query here is served by an index that ALREADY exists
// (firestore.indexes.json is untouched) or by Firestore's automatic
// single-field indexes / equality index merging:
//   recent        hidden ==, orderBy createdAt desc          → composite (hidden, createdAt)
//   trending      hidden ==, orderBy likeCount, createdAt    → composite (hidden, likeCount, createdAt)
//   creator       uid ==, hidden ==, orderBy createdAt desc  → composite (uid, hidden, createdAt)
//   title prefix  hidden ==, orderBy title                   → composite (hidden, title)
//   album tracks  albumId ==, hidden ==   (no orderBy)       → single-field index merge
//   artists       users: audioCount > 0, orderBy audioCount  → single-field
//   playlists     users: publicPlaylistCount > 0, orderBy …  → single-field
//   by id         documentId() in [...]                      → single-field

import {
  collection, query, where, orderBy, limit, getDocs, getDoc, doc,
  startAt, endAt, documentId,
} from 'firebase/firestore'
import { db } from '../firebase/config'
import { sortTracksInAlbum, uniqueById } from '../utils/tracks'

const TTL = 3 * 60 * 1000
const cache = new Map()

function cached(key, loader, ttl = TTL) {
  const now = Date.now()
  const hit = cache.get(key)
  if (hit && now - hit.at < ttl) return hit.promise
  const promise = loader().catch(err => {
    cache.delete(key)
    throw err
  })
  cache.set(key, { at: now, promise })
  return promise
}

/** Drop cached results (all, or those whose key starts with prefix). */
export function invalidateCatalog(prefix) {
  if (!prefix) { cache.clear(); return }
  for (const key of Array.from(cache.keys())) if (key.startsWith(prefix)) cache.delete(key)
}

export function withTimeout(promise, ms = 15000, message = 'The request timed out. Check your connection and try again.') {
  let timer
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const err = new Error(message)
      err.code = 'timeout'
      reject(err)
    }, ms)
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

const postsCol = () => collection(db, 'audioPosts')
const mapDocs = snap => snap.docs.map(d => ({ id: d.id, ...d.data() }))
const visible = list => list.filter(p => p && p.hidden !== true)

/** Newest public tracks — shared by Home, Discover and search. */
export function fetchRecentWindow(size = 200) {
  return cached(`recent:${size}`, async () => {
    const snap = await withTimeout(getDocs(query(postsCol(), where('hidden', '==', false), orderBy('createdAt', 'desc'), limit(size))))
    return mapDocs(snap)
  })
}

export function fetchTrending(size = 12) {
  return cached(`trending:${size}`, async () => {
    const snap = await withTimeout(getDocs(query(postsCol(), where('hidden', '==', false), orderBy('likeCount', 'desc'), orderBy('createdAt', 'desc'), limit(size))))
    return mapDocs(snap)
  })
}

export function fetchCategory(category, size = 12) {
  return cached(`cat:${category}:${size}`, async () => {
    const snap = await withTimeout(getDocs(query(postsCol(), where('hidden', '==', false), where('category', '==', category), orderBy('createdAt', 'desc'), limit(size))))
    return mapDocs(snap)
  })
}

/** All public tracks of an album (plus the owner's hidden ones when ownerUid is given). */
export function fetchAlbumTracks(albumId, { ownerUid = null } = {}) {
  return cached(`album:${albumId}:${ownerUid || ''}`, async () => {
    const reqs = [getDocs(query(postsCol(), where('albumId', '==', albumId), where('hidden', '==', false), limit(300)))]
    if (ownerUid) reqs.push(getDocs(query(postsCol(), where('albumId', '==', albumId), where('uid', '==', ownerUid), limit(300))))
    const snaps = await withTimeout(Promise.all(reqs))
    const all = uniqueById(snaps.flatMap(mapDocs))
    const list = ownerUid ? all.filter(p => p.hidden !== true || p.uid === ownerUid) : visible(all)
    return sortTracksInAlbum(list)
  }, 60 * 1000)
}

/** A creator's uploads, newest first. includeHidden adds moderator-hidden posts (owner view). */
export function fetchCreatorPosts(uid, { size = 100, includeHidden = false } = {}) {
  return cached(`creator:${uid}:${size}:${includeHidden ? 1 : 0}`, async () => {
    const reqs = [getDocs(query(postsCol(), where('uid', '==', uid), where('hidden', '==', false), orderBy('createdAt', 'desc'), limit(size)))]
    if (includeHidden) reqs.push(getDocs(query(postsCol(), where('uid', '==', uid), where('hidden', '==', true), orderBy('createdAt', 'desc'), limit(size))))
    const snaps = await withTimeout(Promise.all(reqs))
    return uniqueById(snaps.flatMap(mapDocs))
  }, 60 * 1000)
}

/** Creators with at least one upload, most uploads first. */
export function fetchArtists(size = 24) {
  return cached(`artists:${size}`, async () => {
    const snap = await withTimeout(getDocs(query(collection(db, 'users'), where('audioCount', '>', 0), orderBy('audioCount', 'desc'), limit(size))))
    return mapDocs(snap).filter(u => u.disabled !== true)
  })
}

/** Users who have shared public playlists. */
export function fetchPlaylistOwners(size = 20) {
  return cached(`plOwners:${size}`, async () => {
    const snap = await withTimeout(getDocs(query(collection(db, 'users'), where('publicPlaylistCount', '>', 0), orderBy('publicPlaylistCount', 'desc'), limit(size))))
    return mapDocs(snap).filter(u => u.disabled !== true)
  })
}

export function fetchUser(uid) {
  if (!uid) return Promise.resolve(null)
  return cached(`user:${uid}`, async () => {
    const snap = await withTimeout(getDoc(doc(db, 'users', uid)))
    return snap.exists() ? { id: snap.id, ...snap.data() } : null
  }, 60 * 1000)
}

/** Fetch posts by id (≤30 per request), skipping hidden/deleted ones. Keeps input order. */
export async function fetchPostsByIds(ids) {
  const unique = Array.from(new Set((ids || []).filter(Boolean)))
  if (!unique.length) return []
  const chunks = []
  for (let i = 0; i < unique.length; i += 30) chunks.push(unique.slice(i, i + 30))
  const snaps = await withTimeout(Promise.all(chunks.map(c => getDocs(query(postsCol(), where(documentId(), 'in', c))))))
  const byId = new Map()
  for (const p of visible(snaps.flatMap(mapDocs))) byId.set(p.id, p)
  return unique.map(id => byId.get(id)).filter(Boolean)
}

function capitalise(s) {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s
}

/** Server-side title prefix search (case variants), using the (hidden, title) index. */
export function searchTitlePrefix(term, size = 20) {
  const t = String(term || '').trim()
  if (t.length < 2) return Promise.resolve([])
  const variants = Array.from(new Set([t, capitalise(t), t.toLowerCase(), capitalise(t.toLowerCase())]))
  return cached(`title:${t}`, async () => {
    const snaps = await withTimeout(Promise.all(variants.map(v =>
      getDocs(query(postsCol(), where('hidden', '==', false), orderBy('title'), startAt(v), endAt(v + '\uf8ff'), limit(size))))))
    return uniqueById(snaps.flatMap(mapDocs))
  }, 60 * 1000)
}

/** Artist/user name prefix search (users collection, single-field index). */
export function searchArtistsPrefix(term, size = 10) {
  const t = String(term || '').trim()
  if (t.length < 2) return Promise.resolve([])
  const variants = Array.from(new Set([t, capitalise(t), t.toLowerCase(), capitalise(t.toLowerCase())]))
  return cached(`artistSearch:${t}`, async () => {
    const reqs = []
    for (const v of variants) {
      reqs.push(getDocs(query(collection(db, 'users'), orderBy('artistName'), startAt(v), endAt(v + '\uf8ff'), limit(size))))
      reqs.push(getDocs(query(collection(db, 'users'), orderBy('displayName'), startAt(v), endAt(v + '\uf8ff'), limit(size))))
    }
    const snaps = await withTimeout(Promise.all(reqs))
    return uniqueById(snaps.flatMap(mapDocs)).filter(u => u.disabled !== true && (u.audioCount || 0) > 0)
  }, 60 * 1000)
}
