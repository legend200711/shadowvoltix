// Text sanitising helpers for user-entered metadata.
// React already escapes everything it renders, so these exist to keep stored
// data tidy and predictable: no control / bidi-override characters, no runaway
// whitespace, and hard length caps that match what the UI and Firestore rules
// expect (e.g. titles are 2–80 chars in firestore.rules).

// C0/C1 control chars, zero-width chars and bidi override/isolate characters.
// eslint-disable-next-line no-control-regex
const UNSAFE_INLINE = /[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g
// Same set but keeps \n (0x0A) for multi-line fields.
// eslint-disable-next-line no-control-regex
const UNSAFE_MULTILINE = /[\u0000-\u0009\u000B-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g

/** Single-line text: strips unsafe chars, collapses whitespace, trims, caps length. */
export function cleanText(value, max = 120) {
  return String(value ?? '')
    .replace(UNSAFE_INLINE, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
    .trim()
}

/** Multi-line text (descriptions, bios): keeps line breaks, max 2 blank lines in a row. */
export function cleanMultiline(value, max = 1000) {
  return String(value ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(UNSAFE_MULTILINE, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, max)
    .trim()
}

/** Tags: lowercase alphanumerics, max 10. Mirrors the original UploadModal parsing. */
export function cleanTags(value) {
  return String(value ?? '')
    .split(',')
    .map(t => t.trim().toLowerCase().replace(/[^a-z0-9]/g, ''))
    .filter(Boolean)
    .slice(0, 10)
}

/** ISO date (YYYY-MM-DD) or '' if invalid. */
export function cleanDate(value) {
  const v = String(value ?? '').trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return ''
  const d = new Date(v + 'T00:00:00Z')
  return isNaN(d.getTime()) ? '' : v
}

// Placeholder artist names we refuse to publish under. The platform must never
// put a song out as "Unknown Artist" — the creator has to name the artist.
const PLACEHOLDER_ARTISTS = /^(unknown|unknown artist|unknown artists|artist|no artist|n\/?a|none|null|undefined|untitled|anonymous|-+|\?+|\.+)$/i

export function isPlaceholderArtist(name) {
  return PLACEHOLDER_ARTISTS.test(cleanText(name))
}

/**
 * Returns an error message for an artist name, or null when it is acceptable.
 */
export function artistNameError(name) {
  const v = cleanText(name, 80)
  if (!v) return 'Artist name is required.'
  if (isPlaceholderArtist(v)) return `"${v}" is not allowed — enter the real artist name.`
  return null
}

/** Returns an error message for a song title, or null. Matches firestore.rules (2–80). */
export function titleError(title) {
  const v = cleanText(title, 80)
  if (!v) return 'Song title is required.'
  if (v.length < 2) return 'Title must be at least 2 characters.'
  return null
}

/** Safe file extension (lowercase alphanumerics only) for storage keys. */
export function safeExt(fileName, fallback = 'bin') {
  const m = /\.([a-z0-9]{1,5})$/i.exec(String(fileName || ''))
  return m ? m[1].toLowerCase() : fallback
}
