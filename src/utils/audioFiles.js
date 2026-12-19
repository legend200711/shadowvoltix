// Audio / image file helpers for the Upload Studio.
//
// Limits here mirror the EXISTING infrastructure — they are not new rules:
//   • Cloudflare Worker (worker/index.js): audio ≤ 50 MB, images ≤ 5 MB,
//     Content-Type must start with audio/ or image/.
//   • storage.rules: same 50 MB / 5 MB limits.
// There is intentionally NO duration limit: the old 8-minute cap was a
// frontend-only restriction, not an infrastructure limit.

export const MAX_AUDIO_BYTES = 50 * 1024 * 1024
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024

export const AUDIO_ACCEPT = 'audio/*,.mp3,.wav,.m4a,.aac,.flac,.ogg,.oga,.opus,.webm'
export const IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp,image/gif'

// Extension → MIME. Some OSes (notably Windows for .flac / .m4a) hand the
// browser an empty file.type; the Worker rejects anything that isn't audio/*,
// so we infer a correct type from the extension.
const EXT_MIME = {
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  m4a: 'audio/mp4',
  mp4: 'audio/mp4',
  aac: 'audio/aac',
  flac: 'audio/flac',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  opus: 'audio/ogg',
  webm: 'audio/webm',
}

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']

export function fileExt(name) {
  const m = /\.([a-z0-9]{1,5})$/i.exec(String(name || ''))
  return m ? m[1].toLowerCase() : ''
}

export function audioMimeFor(file) {
  const t = (file?.type || '').toLowerCase()
  if (t.startsWith('audio/')) return t
  // video/mp4 or video/webm for audio-only files is common on some platforms
  const ext = fileExt(file?.name)
  if (EXT_MIME[ext]) return EXT_MIME[ext]
  return ''
}

export function formatBytes(n) {
  if (!n && n !== 0) return ''
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}

export function formatDuration(s) {
  if (!s || !isFinite(s) || s <= 0) return '--:--'
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = Math.floor(s % 60)
  const mm = h ? String(m).padStart(2, '0') : String(m)
  return `${h ? h + ':' : ''}${mm}:${String(sec).padStart(2, '0')}`
}

/** Validates an audio file against the existing infrastructure limits. */
export function validateAudioFile(file) {
  if (!file) return { ok: false, error: 'No file selected.' }
  const mime = audioMimeFor(file)
  if (!mime) {
    return {
      ok: false,
      error: `"${file.name}" is not a supported audio file. Use MP3, WAV, M4A, AAC, FLAC, OGG or WebM.`,
    }
  }
  if (file.size > MAX_AUDIO_BYTES) {
    return { ok: false, error: `"${file.name}" is ${formatBytes(file.size)} — the upload server accepts up to 50 MB per song.` }
  }
  if (file.size === 0) return { ok: false, error: `"${file.name}" is empty.` }
  return { ok: true, mime }
}

export function validateImageFile(file) {
  if (!file) return 'No image selected.'
  if (!IMAGE_TYPES.includes((file.type || '').toLowerCase())) return 'Artwork must be a JPG, PNG, WebP or GIF image.'
  if (file.size > MAX_IMAGE_BYTES) return 'Artwork must be under 5 MB.'
  return null
}

let probeEl = null
/** Whether THIS browser reports it can play the MIME type. */
export function canPlayHere(mime) {
  try {
    probeEl = probeEl || document.createElement('audio')
    return !!probeEl.canPlayType(mime)
  } catch {
    return false
  }
}

/**
 * Reads the duration of a local audio file without uploading it.
 * Resolves { duration: number|null }. Never rejects; never blocks an upload —
 * a browser that can't decode e.g. FLAC still lets the creator publish.
 */
export function probeAudio(file, timeoutMs = 10000) {
  return new Promise(resolve => {
    let done = false
    let url = null
    const audio = document.createElement('audio')
    const finish = (duration) => {
      if (done) return
      done = true
      clearTimeout(timer)
      audio.removeAttribute('src')
      try { audio.load() } catch { /* ignore */ }
      if (url) URL.revokeObjectURL(url)
      resolve({ duration: duration && isFinite(duration) && duration > 0 ? duration : null })
    }
    const timer = setTimeout(() => finish(null), timeoutMs)
    try {
      url = URL.createObjectURL(file)
    } catch {
      finish(null)
      return
    }
    audio.preload = 'metadata'
    audio.onloadedmetadata = () => finish(audio.duration)
    audio.onerror = () => finish(null)
    audio.src = url
  })
}

function tidyWords(s) {
  const v = s.replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim()
  return v ? v.charAt(0).toUpperCase() + v.slice(1) : ''
}

/**
 * Best-effort title / artist / track number from a file name such as
 * "03 - Artist Name - Song Title.mp3" or "Song_Title.wav".
 * Artist is only suggested when the file name clearly contains one; it is
 * never invented.
 */
export function parseFileName(name) {
  let base = String(name || '').replace(/\.[^.]+$/, '')
  let trackNumber = null
  const num = /^\s*(\d{1,3})\s*[-._)\s]\s*/.exec(base)
  if (num && base.length > num[0].length) {
    trackNumber = parseInt(num[1], 10)
    base = base.slice(num[0].length)
  }
  const parts = base.split(/\s+-\s+/)
  if (parts.length === 2 && parts[0].trim() && parts[1].trim()) {
    return { artist: tidyWords(parts[0]), title: tidyWords(parts[1]), trackNumber }
  }
  return { artist: '', title: tidyWords(base.replace(/-/g, ' ')), trackNumber }
}
