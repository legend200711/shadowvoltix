// Metadata validation shared by the Upload Studio, track/album editors and the
// profile editor. Every validator returns an error string, or '' when valid.

import { cleanText, codePointLength } from './sanitize'
import { TITLE_MIN, TITLE_MAX, ARTIST_MAX, ALBUM_MAX, GENRE_MAX } from '../config/constants'

// Values that must never be accepted as an artist name (case/space-insensitive).
const PLACEHOLDER_ARTISTS = new Set([
  'unknown', 'unknown artist', 'unknownartist', 'artist', 'artist name', 'various', 'n/a', 'na',
  'none', 'null', 'undefined', 'nil', 'untitled', 'anonymous', 'no artist', 'noname', 'no name',
  'test', '-', '--', '?', '??', '...', 'tbd', 'tba',
])

function hasVisibleChars(s) {
  // At least one letter or number in any script (Unicode property escapes are
  // lowered by the build for older browsers; fall back to a simple check).
  try {
    return /[\p{L}\p{N}]/u.test(s)
  } catch {
    return /[A-Za-z0-9\u00C0-\uFFFF]/.test(s)
  }
}

export function isPlaceholderArtist(name) {
  const key = cleanText(name, ARTIST_MAX).toLowerCase().replace(/\s+/g, ' ').trim()
  return PLACEHOLDER_ARTISTS.has(key)
}

export function validateTitle(value) {
  const v = cleanText(value, TITLE_MAX + 20)
  if (!v) return 'Song title is required.'
  if (!hasVisibleChars(v)) return 'Song title must contain letters or numbers.'
  const len = v.length // Firestore rules measure string size in UTF-16 units
  if (len < TITLE_MIN) return `Song title must be at least ${TITLE_MIN} characters.`
  if (len > TITLE_MAX) return `Song title must be ${TITLE_MAX} characters or fewer.`
  return ''
}

export function validateArtistName(value) {
  const v = cleanText(value, ARTIST_MAX + 20)
  if (!v) return 'Artist name is required.'
  if (!hasVisibleChars(v)) return 'Artist name must contain letters or numbers.'
  if (isPlaceholderArtist(v)) return 'Please enter the real artist name (placeholders like "Unknown Artist" are not allowed).'
  if (codePointLength(v) > ARTIST_MAX) return `Artist name must be ${ARTIST_MAX} characters or fewer.`
  return ''
}

export function validateAlbumName(value, { required = false } = {}) {
  const v = cleanText(value, ALBUM_MAX + 20)
  if (!v) return required ? 'Album name is required.' : ''
  if (!hasVisibleChars(v)) return 'Album name must contain letters or numbers.'
  if (codePointLength(v) > ALBUM_MAX) return `Album name must be ${ALBUM_MAX} characters or fewer.`
  return ''
}

export function validateGenre(value) {
  const v = cleanText(value, GENRE_MAX + 20)
  if (v && codePointLength(v) > GENRE_MAX) return `Genre must be ${GENRE_MAX} characters or fewer.`
  return ''
}

/** Accepts '', 'YYYY', 'YYYY-MM' or 'YYYY-MM-DD'. */
export function validateReleaseDate(value) {
  const v = String(value || '').trim()
  if (!v) return ''
  const m = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/.exec(v)
  if (!m) return 'Release date must look like 2024, 2024-05 or 2024-05-17.'
  const year = Number(m[1])
  const now = new Date()
  if (year < 1900 || year > now.getFullYear() + 2) return 'Release year looks wrong.'
  if (m[2]) {
    const month = Number(m[2])
    if (month < 1 || month > 12) return 'Release month must be 01–12.'
    if (m[3]) {
      const day = Number(m[3])
      const d = new Date(year, month - 1, day)
      if (d.getMonth() !== month - 1 || d.getDate() !== day) return 'That release date does not exist.'
    }
  }
  return ''
}

/** Normalises a <input type="date"> or free text value into YYYY[-MM[-DD]]. */
export function normalizeReleaseDate(value) {
  const v = String(value || '').trim()
  if (!v) return ''
  const m = /^(\d{4})(?:[-/.](\d{1,2})(?:[-/.](\d{1,2}))?)?/.exec(v)
  if (!m) return v
  let out = m[1]
  if (m[2]) out += '-' + m[2].padStart(2, '0')
  if (m[2] && m[3]) out += '-' + m[3].padStart(2, '0')
  return out
}
