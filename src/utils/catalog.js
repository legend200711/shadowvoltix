// Read-only catalog queries for public (guest-accessible) browsing.
//
// Every query here works with the EXISTING firestore.rules and
// firestore.indexes.json — no new indexes or rules are needed:
//   • audioPosts `list` is public (rules: `allow list: if true`).
//   • Equality on a single field (albumId, artistName) uses Firestore's
//     automatic single-field indexes; hidden posts are filtered client-side.
//   • hidden+createdAt and hidden+title composite indexes already exist.
//   • users documents are publicly readable.
import {
  collection, query, where, orderBy, limit, getDocs, startAt, endAt, documentId,
} from 'firebase/firestore'
import { db } from '../firebase/config'
import { isVisible, sortByTrackNumber, createdMs, artistOf } from './tracks'

const posts = () => collection(db, 'audioPosts')
const toList = snap => snap.docs.map(d => ({ id: d.id, ...d.data() }))

export async function fetchAlbumTracks(albumId) {
  const snap = await getDocs(query(posts(), where('albumId', '==', albumId), limit(300)))
  return toList(snap).filter(isVisible).sort(sortByTrackNumber)
}

export async function fetchArtistTracks(name) {
  const snap = await getDocs(query(posts(), where('artistName', '==', name), limit(300)))
  return toList(snap).filter(isVisible).sort((a, b) => createdMs(b) - createdMs(a))
}

/** Profiles whose artistName matches (used to show photo/bio on the artist page). */
export async function fetchArtistProfiles(name) {
  try {
    const snap = await getDocs(query(collection(db, 'users'), where('artistName', '==', name), limit(5)))
    return snap.docs.map(d => ({ uid: d.id, ...d.data() })).filter(p => !p.disabled)
  } catch {
    return []
  }
}

export async function fetchUserTracks(uid, max = 100) {
  const snap = await getDocs(query(
    posts(), where('uid', '==', uid), where('hidden', '==', false),
    orderBy('createdAt', 'desc'), limit(max)
  ))
  return toList(snap)
}

/** Loads posts by id, preserving the given order. Batches of 30 (Firestore 'in' limit). */
export async function fetchPostsByIds(ids) {
  const unique = [...new Set(ids.filter(Boolean))]
  const found = new Map()
  for (let i = 0; i < unique.length; i += 30) {
    const chunk = unique.slice(i, i + 30)
    const snap = await getDocs(query(posts(), where(documentId(), 'in', chunk)))
    snap.docs.forEach(d => found.set(d.id, { id: d.id, ...d.data() }))
  }
  return ids.map(id => found.get(id)).filter(isVisible)
}

// ── Search ────────────────────────────────────────────────────────────────────
// Firestore has no full-text search. We combine:
//   1. a cached pool of the most recent public posts (one query, cached 3 min)
//   2. title prefix queries (hidden+title index) for a few casings
//   3. an exact artistName match
// …then filter client-side across title, artist, album, uploader, genre, tags.
let recentCache = { at: 0, size: 0, items: [] }
const RECENT_TTL = 3 * 60 * 1000

async function recentPool(size) {
  if (recentCache.items.length && recentCache.size >= size && Date.now() - recentCache.at < RECENT_TTL) {
    return recentCache.items
  }
  const snap = await getDocs(query(posts(), where('hidden', '==', false), orderBy('createdAt', 'desc'), limit(size)))
  recentCache = { at: Date.now(), size, items: toList(snap) }
  return recentCache.items
}

/** Most recent public posts (shared 3-minute cache with search). */
export function fetchRecentCatalog(size = 120) {
  return recentPool(size)
}

function casings(q) {
  const lower = q.toLowerCase()
  const cap = lower.charAt(0).toUpperCase() + lower.slice(1)
  const title = lower.replace(/\b\w/g, c => c.toUpperCase())
  return [...new Set([q, lower, cap, title, q.toUpperCase()])]
}

function matches(p, q) {
  const hay = [
    p.title, p.artistName, p.albumArtist, p.albumName, p.creatorName,
    p.category, p.genre, p.description, ...(p.tags || []),
  ].filter(Boolean).join(' \u0001 ').toLowerCase()
  return q.split(/\s+/).every(word => hay.includes(word))
}

export async function searchCatalog(rawQuery, { lowData = false } = {}) {
  const q = rawQuery.trim()
  if (!q) return { songs: [], artists: [], albums: [] }
  const lower = q.toLowerCase()

  const tasks = [recentPool(lowData ? 80 : 200).catch(() => [])]
  for (const c of casings(q).slice(0, lowData ? 2 : 5)) {
    tasks.push(getDocs(query(
      posts(), where('hidden', '==', false), orderBy('title'),
      startAt(c), endAt(c + '\uf8ff'), limit(20)
    )).then(toList).catch(() => []))
  }
  for (const c of casings(q).slice(0, lowData ? 1 : 3)) {
    tasks.push(getDocs(query(posts(), where('artistName', '==', c), limit(50))).then(toList).catch(() => []))
  }

  const results = await Promise.all(tasks)
  const byId = new Map()
  results.flat().forEach(p => { if (isVisible(p)) byId.set(p.id, p) })
  const songs = [...byId.values()].filter(p => matches(p, lower))

  // Rank: title starts-with > artist match > other; then newest
  const rank = p => (p.title?.toLowerCase().startsWith(lower) ? 0
    : artistOf(p).toLowerCase().includes(lower) ? 1 : 2)
  songs.sort((a, b) => rank(a) - rank(b) || createdMs(b) - createdMs(a))

  const artistMap = new Map()
  const albumMap = new Map()
  for (const p of songs) {
    const name = p.artistName
    if (name && name.toLowerCase().includes(lower)) {
      const a = artistMap.get(name) || { name, count: 0, coverURL: null, photoURL: null }
      a.count++
      a.coverURL = a.coverURL || p.coverURL || null
      artistMap.set(name, a)
    }
    if (p.albumId) {
      const al = albumMap.get(p.albumId) || {
        albumId: p.albumId, albumName: p.albumName, artist: p.albumArtist || artistOf(p),
        coverURL: p.coverURL || null, count: 0,
      }
      al.count++
      albumMap.set(p.albumId, al)
    }
  }
  return {
    songs: songs.slice(0, 60),
    artists: [...artistMap.values()].slice(0, 12),
    albums: [...albumMap.values()].filter(a =>
      a.albumName?.toLowerCase().includes(lower) || a.artist?.toLowerCase().includes(lower)
    ).slice(0, 12),
  }
}

export function invalidateRecentCache() {
  recentCache = { at: 0, size: 0, items: [] }
}
