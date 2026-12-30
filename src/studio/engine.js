// Upload Studio engine: file processing, uploads and publishing.
// Loaded on demand (only creators who open the studio download this code).
//
// Everything here uses the EXISTING infrastructure unchanged:
//   • files → existing Cloudflare Worker → R2 (same key layout as before:
//     audio/{uid}/{postId}/audio.{ext}, covers/{uid}/{id}/…)
//   • metadata → existing `audioPosts` collection, satisfying the existing
//     create rule (title 2–80 chars, uid = signed-in user, likeCount and
//     commentCount 0, no videoURL). New fields are optional additions.

import { doc, collection, setDoc, updateDoc, increment, serverTimestamp } from 'firebase/firestore'
import { db } from '../firebase/config'
import { inspectAudioFile, probeAudioDuration, prepareImage } from '../utils/media'
import { readAudioTags, pictureToBlob } from '../utils/tags'
import { uploadToR2, uploadFile } from '../services/upload'
import { deleteR2File } from '../utils/deleteAudioPost'
import { cleanText, cleanMultiline, parseTags } from '../utils/sanitize'
import {
  validateTitle, validateArtistName, validateAlbumName, validateGenre,
  validateReleaseDate, normalizeReleaseDate, isPlaceholderArtist,
} from '../utils/validation'
import { invalidateCatalog } from '../services/catalog'
import { randomId } from '../utils/tracks'
import { CATEGORIES, TITLE_MAX, ARTIST_MAX, ALBUM_MAX, GENRE_MAX, DESCRIPTION_MAX } from '../config/constants'

export { deleteR2File }

/** Firestore document id generated locally — also used as the R2 folder name. */
export function newPostId() {
  return doc(collection(db, 'audioPosts')).id
}

export function newAlbumId() {
  return randomId(20)
}

function capitalise(s) {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s
}

/**
 * "03 - Night Drive.mp3" → { title: 'Night Drive', trackNumber: 3 }
 * "99 Problems.mp3" stays "99 Problems" (no separator, no leading zero).
 * "DJ Legend - Night Drive.wav" → title 'DJ Legend - Night Drive' with
 * dashParts ['DJ Legend', 'Night Drive']; the studio only strips the artist
 * part when it matches the creator's artist name (titles such as
 * "Song - Remix" are never cut).
 */
export function parseFileName(name) {
  let base = String(name || '').replace(/\.[a-z0-9]{1,5}$/i, '')
  base = base.replace(/_/g, ' ').replace(/\s+/g, ' ').trim()
  let trackNumber = 0
  const m = /^(?:(?:track|trk)\s*)?(\d{1,3})(?:\s*[-–.]\s*(\d{1,3}))?(\s*[-–—._)]\s*|\s+)(.+)$/i.exec(base)
  if (m) {
    const hasSeparator = /[-–—._)]/.test(m[3])
    const leadingZero = /^0\d/.test(m[1])
    // "1-04 Song" (disc-track) counts; "1-2 Punch" stays a title
    const discTrack = !!m[2] && m[2].length >= 2
    if (hasSeparator || leadingZero || discTrack) {
      trackNumber = Number(m[2] || m[1]) || 0
      base = m[4].trim()
    }
  }
  const parts = base.split(/\s+[-–—]\s+/)
  const dashParts = parts.length === 2 && parts[0] && parts[1] ? [parts[0].trim(), parts[1].trim()] : null
  return { title: capitalise(base), trackNumber, dashParts }
}

/** Pick title/artist from a parsed file name given the artist we would suggest. */
export function titleFromParsed(parsed, suggestedArtist) {
  if (parsed.dashParts) {
    const [before, after] = parsed.dashParts
    if (suggestedArtist && before.toLowerCase() === suggestedArtist.toLowerCase()) return { title: capitalise(after), artist: '' }
    if (!suggestedArtist) return { title: capitalise(after), artist: before }
  }
  return { title: parsed.title, artist: '' }
}

/** Natural "01, 2, 10" ordering for file names. */
export function naturalCompare(a, b) {
  try {
    return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' })
  } catch {
    return String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0
  }
}

/** Artist to pre-fill: tag → profile artist name → profile display name (never a placeholder). */
export function suggestArtist(profile, tagArtist) {
  const candidates = [tagArtist, profile && profile.artistName, profile && profile.displayName]
  for (const c of candidates) {
    const v = cleanText(c, ARTIST_MAX)
    if (v && !isPlaceholderArtist(v)) return v
  }
  return ''
}

/**
 * Inspect one file: format check, duration, embedded tags/artwork.
 * Never throws; returns { ok, inspection, duration, tags, picture }.
 */
export async function processFile(file, { withArtwork = true } = {}) {
  const inspection = await inspectAudioFile(file)
  if (!inspection.ok) return { ok: false, inspection }
  const duration = await probeAudioDuration(file)
  const tags = await readAudioTags(file, inspection.format)
  let picture = null
  if (withArtwork && tags.picture) {
    const blob = pictureToBlob(tags.picture)
    if (blob) {
      try { picture = await prepareImage(blob, { maxSize: 1000 }) } catch { picture = null }
    }
  }
  delete tags.picture
  return { ok: true, inspection, duration, tags, picture }
}

/** Start uploading the audio file of a studio item. Returns { promise, abort }. */
export function startAudioUpload(item, uid, onProgress) {
  const key = `audio/${uid}/${item.id}/audio.${item.inspection.ext}`
  const job = uploadToR2(item.file, key, { contentType: item.inspection.mime, userId: uid, onProgress })
  return { promise: job.promise, abort: job.abort, key }
}

// ── validation ───────────────────────────────────────────────────────────────

export function validateAlbum(album) {
  const errors = {}
  const name = validateAlbumName(album.name, { required: true })
  if (name) errors.name = name
  const artist = validateArtistName(album.artistName)
  if (artist) errors.artistName = artist.replace('Artist name', 'Album artist')
  const genre = validateGenre(album.genre)
  if (genre) errors.genre = genre
  const date = validateReleaseDate(normalizeReleaseDate(album.releaseDate))
  if (date) errors.releaseDate = date
  return errors
}

export function validateItemMeta(meta, mode) {
  const errors = {}
  const t = validateTitle(meta.title)
  if (t) errors.title = t
  const a = validateArtistName(meta.artistName)
  if (a) errors.artistName = a
  const g = validateGenre(meta.genre)
  if (g) errors.genre = g
  if (mode !== 'album') {
    const d = validateReleaseDate(normalizeReleaseDate(meta.releaseDate))
    if (d) errors.releaseDate = d
  }
  return errors
}

// ── publishing ───────────────────────────────────────────────────────────────

/** Upload the shared album artwork once. Returns { url, key }. */
export async function uploadAlbumCover(album, uid) {
  const c = album.cover
  const key = `covers/${uid}/${album.albumId}/album-cover-${Date.now()}.${c.ext}`
  return uploadFile(c.blob, key, { contentType: c.mime, userId: uid })
}

/** Upload a per-track cover. Returns { url, key }. */
export async function uploadTrackCover(item, uid) {
  const c = item.cover
  const key = `covers/${uid}/${item.id}/cover.${c.ext}`
  return uploadFile(c.blob, key, { contentType: c.mime, userId: uid })
}

/**
 * Build the Firestore document for a studio item.
 * `albumInfo` (album mode) = { albumId, name, artistName, genre, releaseDate, description, category, coverURL, coverKey }
 */
export function buildPostData({ item, albumInfo, user, profile, trackCover }) {
  const meta = item.meta
  const isAlbum = !!albumInfo
  const title = cleanText(meta.title, TITLE_MAX)
  const artistName = cleanText(meta.artistName, ARTIST_MAX)
  const category = CATEGORIES.includes(meta.category) ? meta.category
    : (isAlbum && CATEGORIES.includes(albumInfo.category) ? albumInfo.category : 'Music')
  const genre = cleanText(meta.genre || (isAlbum ? albumInfo.genre : ''), GENRE_MAX)
  const releaseDate = normalizeReleaseDate(isAlbum ? albumInfo.releaseDate : meta.releaseDate)
  const description = cleanMultiline(meta.description || '', DESCRIPTION_MAX)

  const data = {
    title,
    description,
    category,
    tags: parseTags(meta.tags),
    audioURL: item.audioURL,
    coverURL: trackCover ? trackCover.url : (isAlbum && albumInfo.coverURL ? albumInfo.coverURL : null),
    duration: item.duration && isFinite(item.duration) ? Math.round(item.duration * 100) / 100 : null,
    fileSize: item.file ? item.file.size : (item.fileSize || null),
    uid: user.uid,
    creatorName: (profile && profile.displayName) || user.displayName || artistName,
    creatorPhotoURL: (profile && profile.photoURL) || user.photoURL || null,
    artistName,
    genre,
    releaseDate,
    likeCount: 0,
    commentCount: 0,
    playCount: 0,
    createdAt: serverTimestamp(),
    // Radio submissions start hidden; the station admin decides what airs
    // (the on-air list itself lives in the admin-written station document).
    hidden: true,
    radioReview: 'pending',
    r2AudioKey: item.r2AudioKey,
    r2CoverKey: trackCover ? trackCover.key : null,
    storageProvider: 'r2',
    audioFormat: item.inspection ? item.inspection.format : null,
    rightsConfirmed: true,
    rightsConfirmedAt: serverTimestamp(),
    uploadSource: 'studio-v2',
  }
  if (isAlbum) {
    data.albumId = albumInfo.albumId
    data.albumName = cleanText(albumInfo.name, ALBUM_MAX)
    data.albumArtist = cleanText(albumInfo.artistName, ARTIST_MAX)
    data.trackNumber = item.trackNumber || null
    data.r2AlbumCoverKey = albumInfo.coverKey || null
    if (!description && albumInfo.description) data.description = cleanMultiline(albumInfo.description, DESCRIPTION_MAX)
  }
  return data
}

/** Write the post document (id = item.id) and bump the creator's upload count. */
export async function writePost(item, data, uid) {
  await setDoc(doc(db, 'audioPosts', item.id), data)
  updateDoc(doc(db, 'users', uid), { audioCount: increment(1) }).catch(() => {})
  invalidateCatalog()
}

/** Turn a Firestore/Worker error into something a creator can act on. */
export function publishErrorMessage(err) {
  if (!err) return 'Publishing failed. Please try again.'
  if (err.code === 'permission-denied') return 'Publishing was refused. Your account may be disabled, or the title is not 2–80 characters.'
  if (err.code === 'unavailable' || err.code === 'deadline-exceeded') return 'No connection to the database. Check your connection and retry.'
  return err.message || 'Publishing failed. Please try again.'
}
