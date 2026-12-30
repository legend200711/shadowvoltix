// Input sanitising for user-entered text (titles, names, bios, descriptions…).
//
// React already escapes everything it renders, so these helpers are about
// keeping stored data clean: they remove control characters, invisible /
// bidirectional-override characters (used for spoofing), collapse whitespace
// and enforce length limits without splitting emoji surrogate pairs.

// C0/C1 control characters except \t \n \r (handled separately)
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g
// Zero-width chars, bidi embeddings/overrides/isolates, word joiners, BOM
const INVISIBLE_CHARS = /[\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g

/** Number of Unicode code points (what a person would call "characters"). */
export function codePointLength(value) {
  return Array.from(String(value || '')).length
}

/** Truncate to maxLen UTF-16 units without leaving half of a surrogate pair. */
export function truncate(value, maxLen) {
  const s = String(value || '')
  if (!maxLen || s.length <= maxLen) return s
  let cut = maxLen
  const code = s.charCodeAt(cut - 1)
  if (code >= 0xd800 && code <= 0xdbff) cut -= 1
  return s.slice(0, cut)
}

/** Single-line text: titles, names, genres. */
export function cleanText(value, maxLen = 200) {
  if (value == null) return ''
  const s = String(value)
    .replace(CONTROL_CHARS, '')
    .replace(INVISIBLE_CHARS, '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
  return truncate(s, maxLen).trim()
}

/** Multi-line text: descriptions and bios. Keeps up to one blank line. */
export function cleanMultiline(value, maxLen = 500) {
  if (value == null) return ''
  const s = String(value)
    .replace(/\r\n?/g, '\n')
    .replace(CONTROL_CHARS, '')
    .replace(INVISIBLE_CHARS, '')
    .replace(/\t/g, ' ')
    .replace(/[ ]{2,}/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  return truncate(s, maxLen).trim()
}

/** "bass, Chill Vibes,  remix" → ['bass', 'chillvibes', 'remix'] (same rules as before). */
export function parseTags(value, max = 10) {
  const seen = new Set()
  return String(value || '')
    .split(',')
    .map(t => t.trim().toLowerCase().replace(/[^a-z0-9]/g, ''))
    .filter(t => t && t.length <= 30 && !seen.has(t) && seen.add(t))
    .slice(0, max)
}

/** Normalise for search: lowercase, strip accents, collapse spaces. */
export function normalizeForSearch(value) {
  let s = String(value || '').toLowerCase()
  try { s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '') } catch { /* very old engines */ }
  return s.replace(/\s+/g, ' ').trim()
}
