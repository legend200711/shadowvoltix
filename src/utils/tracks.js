// Helpers for working with audioPosts documents as music tracks/albums.
// New optional fields written by the Upload Studio (all additive — older
// posts simply do not have them):
//   artistName, albumId, albumName, albumArtist, trackNumber, genre,
//   releaseDate, r2AlbumCoverKey, rightsConfirmed, uploadSource

import { cleanText } from './sanitize'

/** The artist credited on a track. Falls back to the uploader's display name for older posts. */
export function getArtistName(post) {
  if (!post) return ''
  return cleanText(post.artistName, 100) || cleanText(post.creatorName, 100) || ''
}

/** The artist credited on an album (album artist, else the track artist). */
export function getAlbumArtist(post) {
  if (!post) return ''
  return cleanText(post.albumArtist, 100) || getArtistName(post)
}

export function tsToMillis(ts) {
  if (!ts) return 0
  if (typeof ts === 'number') return ts
  if (typeof ts.toMillis === 'function') return ts.toMillis()
  if (typeof ts.seconds === 'number') return ts.seconds * 1000 + Math.floor((ts.nanoseconds || 0) / 1e6)
  if (ts instanceof Date) return ts.getTime()
  const n = Date.parse(ts)
  return isNaN(n) ? 0 : n
}

export function tsToDate(ts) {
  const ms = tsToMillis(ts)
  return ms ? new Date(ms) : null
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** '2024-05-17' → 'May 17, 2024' · '2024-05' → 'May 2024' · '2024' → '2024' */
export function formatReleaseDate(value) {
  const m = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/.exec(String(value || '').trim())
  if (!m) return ''
  if (!m[2]) return m[1]
  const month = MONTHS[Number(m[2]) - 1] || ''
  if (!m[3]) return `${month} ${m[1]}`
  return `${month} ${Number(m[3])}, ${m[1]}`
}

export function releaseYear(post) {
  const m = /^(\d{4})/.exec(String((post && post.releaseDate) || ''))
  if (m) return m[1]
  const d = tsToDate(post && post.createdAt)
  return d ? String(d.getFullYear()) : ''
}

/** Sort key for "newest first" that prefers the declared release date. */
export function releaseSortValue(post) {
  const rd = String((post && post.releaseDate) || '')
  if (rd) {
    const t = Date.parse(rd.length === 4 ? `${rd}-01-01` : rd.length === 7 ? `${rd}-01` : rd)
    if (!isNaN(t)) return t
  }
  return tsToMillis(post && post.createdAt)
}

export function sortTracksInAlbum(tracks) {
  return tracks.slice().sort((a, b) => {
    const ta = Number(a.trackNumber) || 9999
    const tb = Number(b.trackNumber) || 9999
    if (ta !== tb) return ta - tb
    return tsToMillis(a.createdAt) - tsToMillis(b.createdAt)
  })
}

/**
 * Group tracks into albums. Returns an array of
 * { albumId, albumName, artistName, uid, coverURL, releaseDate, tracks, trackCount, latest }
 * newest first. Tracks without albumId are ignored.
 */
export function groupAlbums(posts) {
  const map = new Map()
  for (const p of posts || []) {
    if (!p || !p.albumId) continue
    let a = map.get(p.albumId)
    if (!a) {
      a = { albumId: p.albumId, albumName: '', artistName: '', uid: p.uid, coverURL: null, releaseDate: '', tracks: [], latest: 0 }
      map.set(p.albumId, a)
    }
    a.tracks.push(p)
    a.latest = Math.max(a.latest, tsToMillis(p.createdAt))
  }
  const out = []
  for (const a of map.values()) {
    a.tracks = sortTracksInAlbum(a.tracks)
    const first = a.tracks[0]
    a.albumName = cleanText(first.albumName, 120) || 'Untitled album'
    a.artistName = getAlbumArtist(first)
    a.coverURL = (a.tracks.find(t => t.coverURL) || {}).coverURL || null
    a.releaseDate = (a.tracks.find(t => t.releaseDate) || {}).releaseDate || ''
    a.trackCount = a.tracks.length
    a.duration = a.tracks.reduce((sum, t) => sum + (Number(t.duration) || 0), 0)
    out.push(a)
  }
  return out.sort((x, y) => y.latest - x.latest)
}

/** De-duplicate a list of posts by id, keeping the first occurrence. */
export function uniqueById(list) {
  const seen = new Set()
  const out = []
  for (const item of list || []) {
    if (!item || !item.id || seen.has(item.id)) continue
    seen.add(item.id)
    out.push(item)
  }
  return out
}

/** Minimal snapshot of a track for local lists (recently played, device playlists). */
export function trackSnapshot(t) {
  if (!t || !t.id) return null
  return {
    id: t.id,
    title: t.title || '',
    artistName: getArtistName(t),
    creatorName: t.creatorName || '',
    uid: t.uid || '',
    coverURL: t.coverURL || null,
    audioURL: t.audioURL || '',
    duration: Number(t.duration) || 0,
    albumId: t.albumId || null,
    albumName: t.albumName || null,
    trackNumber: t.trackNumber || null,
    category: t.category || null,
  }
}

/** Generate a short random id (album ids, playlist ids). */
export function randomId(len = 16) {
  const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
  let out = ''
  const cryptoObj = typeof window !== 'undefined' && (window.crypto || window.msCrypto)
  if (cryptoObj && cryptoObj.getRandomValues) {
    const arr = new Uint8Array(len)
    cryptoObj.getRandomValues(arr)
    for (let i = 0; i < len; i++) out += chars[arr[i] % chars.length]
    return out
  }
  for (let i = 0; i < len; i++) out += chars[Math.floor(Math.random() * chars.length)]
  return out
}
