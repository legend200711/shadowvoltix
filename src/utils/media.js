// File inspection helpers for uploads: format detection (by magic bytes, not
// just the file name), duration probing and artwork optimisation.
//
// Limits enforced here mirror the EXISTING Cloudflare Worker limits
// (audio ≤ 50 MB, images ≤ 5 MB, Content-Type must be audio/* or image/*).
// There is intentionally NO duration limit.

import { MAX_AUDIO_BYTES, MAX_IMAGE_BYTES } from '../config/constants'

// ── Audio formats ────────────────────────────────────────────────────────────
// mime: the Content-Type sent to the Worker (it is stored on the R2 object and
// served back to listeners, so we always send a standard value).
const AUDIO_FORMATS = {
  mp3:  { mime: 'audio/mpeg', label: 'MP3' },
  wav:  { mime: 'audio/wav',  label: 'WAV' },
  m4a:  { mime: 'audio/mp4',  label: 'M4A' },
  aac:  { mime: 'audio/aac',  label: 'AAC' },
  flac: { mime: 'audio/flac', label: 'FLAC' },
  ogg:  { mime: 'audio/ogg',  label: 'OGG', appleWarning: true },
  opus: { mime: 'audio/ogg',  label: 'Opus', appleWarning: true },
  webm: { mime: 'audio/webm', label: 'WebM', appleWarning: true },
  aiff: { mime: 'audio/aiff', label: 'AIFF', limitedSupport: true },
}

const EXT_TO_FORMAT = {
  mp3: 'mp3', mpga: 'mp3', mpeg: 'mp3',
  wav: 'wav', wave: 'wav',
  m4a: 'm4a', m4b: 'm4a', mp4: 'm4a', '3gp': 'm4a',
  aac: 'aac', adts: 'aac',
  flac: 'flac',
  ogg: 'ogg', oga: 'ogg',
  opus: 'opus',
  webm: 'webm', weba: 'webm',
  aif: 'aiff', aiff: 'aiff', aifc: 'aiff',
}

const MIME_TO_FORMAT = {
  'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/mpeg3': 'mp3', 'audio/x-mpeg': 'mp3', 'audio/x-mp3': 'mp3',
  'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/wave': 'wav', 'audio/vnd.wave': 'wav',
  'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/m4a': 'm4a', 'audio/x-mp4': 'm4a',
  'audio/aac': 'aac', 'audio/x-aac': 'aac', 'audio/aacp': 'aac',
  'audio/flac': 'flac', 'audio/x-flac': 'flac',
  'audio/ogg': 'ogg', 'audio/vorbis': 'ogg', 'audio/opus': 'opus',
  'audio/webm': 'webm',
  'audio/aiff': 'aiff', 'audio/x-aiff': 'aiff',
}

export const AUDIO_ACCEPT =
  'audio/*,.mp3,.wav,.m4a,.aac,.flac,.ogg,.oga,.opus,.webm,.aif,.aiff'

export const SUPPORTED_AUDIO_LABEL = 'MP3, WAV, M4A, AAC, FLAC (also OGG, Opus, WebM)'

export function fileExtension(name) {
  const m = /\.([a-z0-9]{1,5})$/i.exec(String(name || ''))
  return m ? m[1].toLowerCase() : ''
}

/** Cheap pre-filter for files picked from a folder (the real check is inspectAudioFile). */
export function isLikelyAudioFile(file) {
  if (!file) return false
  const type = String(file.type || '').toLowerCase()
  if (type.startsWith('video/')) return false
  return type.startsWith('audio/') || !!EXT_TO_FORMAT[fileExtension(file.name)]
}

/** "cover.jpg", "folder.png", "front.jpeg"… — artwork that often sits next to album files. */
export function isLikelyCoverImage(file) {
  if (!file) return false
  const name = String(file.name || '').toLowerCase()
  return /^(cover|folder|front|album|artwork)[^/]*\.(jpe?g|png|webp)$/.test(name)
}

/** Read the first `length` bytes of a Blob (FileReader works on very old browsers). */
export function readBytes(blob, start = 0, length = 64) {
  return new Promise((resolve, reject) => {
    try {
      const slice = blob.slice(start, start + length)
      const reader = new FileReader()
      reader.onload = () => resolve(new Uint8Array(reader.result))
      reader.onerror = () => reject(reader.error || new Error('Could not read file.'))
      reader.readAsArrayBuffer(slice)
    } catch (err) {
      reject(err)
    }
  })
}

function ascii(bytes, start, len) {
  let s = ''
  for (let i = start; i < start + len && i < bytes.length; i++) s += String.fromCharCode(bytes[i])
  return s
}

/** Detect an audio container from its first bytes. Returns a format key or ''. */
export function sniffAudio(b) {
  if (!b || b.length < 4) return ''
  const head4 = ascii(b, 0, 4)
  if (head4 === 'fLaC') return 'flac'
  if ((head4 === 'RIFF' || head4 === 'RF64' || head4 === 'BW64') && ascii(b, 8, 4) === 'WAVE') return 'wav'
  if (head4 === 'OggS') return ascii(b, 28, 8) === 'OpusHead' ? 'opus' : 'ogg'
  if (head4 === 'FORM' && /^AIF[FC]$/.test(ascii(b, 8, 4))) return 'aiff'
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return 'webm'
  if (ascii(b, 4, 4) === 'ftyp') return 'm4a'
  if (ascii(b, 0, 3) === 'ID3') return 'id3' // MP3 (or rarely ID3-tagged AAC)
  if (b[0] === 0xff) {
    if ((b[1] & 0xf6) === 0xf0) return 'aac'            // ADTS: sync + layer 00
    if ((b[1] & 0xe0) === 0xe0 && (b[1] & 0x06) !== 0) return 'mp3' // MPEG audio frame
  }
  return ''
}

/** Returns the brand of an ISO-BMFF file ("M4A ", "isom", "qt  ", …) or ''. */
function mp4Brand(b) {
  return ascii(b, 4, 4) === 'ftyp' ? ascii(b, 8, 4) : ''
}

const VIDEO_BRANDS = /^(avc1|iso[2-9]|mp41|qt  |MSNV|3gp|dash|M4V )/i

/**
 * Inspect an audio file before upload.
 * Resolves { ok, format, mime, label, ext, error, warning }.
 * `maxBytes` is the upload server's limit; a caller that first makes the file
 * smaller (a big WAV, see studio/wavfit.js) checks the content without it.
 */
export async function inspectAudioFile(file, { maxBytes = MAX_AUDIO_BYTES } = {}) {
  const result = { ok: false, format: '', mime: '', label: '', ext: '', error: '', warning: '' }
  if (!file) { result.error = 'No file selected.'; return result }

  const ext = fileExtension(file.name)
  const typeLower = String(file.type || '').toLowerCase()

  if (typeLower.startsWith('video/') && ext !== 'm4a' && ext !== 'webm') {
    result.error = 'Video files are not supported. Export the audio as MP3 or M4A first.'
    return result
  }
  if (file.size === 0) { result.error = 'This file is empty.'; return result }
  if (file.size > maxBytes) {
    result.error = `File is ${formatBytes(file.size)} — the upload server accepts up to ${formatBytes(MAX_AUDIO_BYTES)} per file. Try MP3 or M4A for long tracks.`
    return result
  }

  let head = null
  try { head = await readBytes(file, 0, 64) } catch { /* fall back to name/type */ }

  let format = head ? sniffAudio(head) : ''
  if (format === 'id3') format = EXT_TO_FORMAT[ext] === 'aac' ? 'aac' : (EXT_TO_FORMAT[ext] === 'flac' ? 'flac' : 'mp3')
  if (format === 'm4a' && head) {
    const brand = mp4Brand(head)
    const declaredVideo = typeLower.startsWith('video/') || ext === 'mp4' || ext === 'm4v' || ext === 'mov'
    if (declaredVideo && VIDEO_BRANDS.test(brand)) {
      result.error = 'This looks like a video file. Export the audio as M4A or MP3 first.'
      return result
    }
  }
  if (format === 'webm' && typeLower.startsWith('video/')) {
    result.error = 'This looks like a video file. Export the audio as MP3 or M4A first.'
    return result
  }
  if (!format) {
    // Could not recognise the bytes: only trust a clear audio name/type.
    const fromType = MIME_TO_FORMAT[typeLower]
    const fromExt = EXT_TO_FORMAT[ext]
    if (head && head.length >= 4) {
      const h = ascii(head, 0, 4)
      if (h === 'MThd') { result.error = 'MIDI files are not audio recordings and cannot be played.'; return result }
      if (h === '#!AM') { result.error = 'AMR voice recordings are not supported. Please convert to MP3 or M4A.'; return result }
      if (h.startsWith('PK') || h === '%PDF' || h.startsWith('<') || h.startsWith('MZ')) {
        result.error = 'This file is not an audio file.'
        return result
      }
    }
    format = fromType || fromExt || ''
    if (!format) {
      result.error = `Unsupported file type${ext ? ` (.${ext})` : ''}. Please use ${SUPPORTED_AUDIO_LABEL}.`
      return result
    }
    result.warning = 'The file format could not be verified. If it fails to play, convert it to MP3.'
  }

  const info = AUDIO_FORMATS[format]
  result.ok = true
  result.format = format
  result.mime = info.mime
  result.label = info.label
  result.ext = format === 'opus' ? 'opus' : (format === 'm4a' ? 'm4a' : format)
  if (info.appleWarning) {
    result.warning = `${info.label} files may not play on some iPhones and Macs. MP3 or M4A works everywhere.`
  } else if (info.limitedSupport) {
    result.warning = `${info.label} only plays in Safari. MP3, M4A or WAV is recommended.`
  }
  return result
}

/**
 * Probe duration with a temporary <audio> element. Resolves a number of
 * seconds, or null when the browser cannot decode the file (the upload is
 * still allowed — another device may be able to play it).
 */
export function probeAudioDuration(file, timeoutMs = 10000) {
  return new Promise(resolve => {
    let url = ''
    let done = false
    let audio = null
    const finish = (value) => {
      if (done) return
      done = true
      clearTimeout(timer)
      try {
        if (audio) {
          audio.onloadedmetadata = null
          audio.onerror = null
          audio.removeAttribute('src')
          audio.load()
        }
      } catch { /* ignore */ }
      try { if (url) URL.revokeObjectURL(url) } catch { /* ignore */ }
      resolve(value)
    }
    const timer = setTimeout(() => finish(null), timeoutMs)
    try {
      url = URL.createObjectURL(file)
      audio = document.createElement('audio')
      audio.preload = 'metadata'
      audio.muted = true
      audio.onloadedmetadata = () => {
        const d = audio.duration
        finish(isFinite(d) && d > 0 ? d : null)
      }
      audio.onerror = () => finish(null)
      audio.src = url
    } catch {
      finish(null)
    }
  })
}

// ── Images ───────────────────────────────────────────────────────────────────

export const IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp,image/gif,.jpg,.jpeg,.png,.webp,.gif'

export function sniffImage(b) {
  if (!b || b.length < 4) return ''
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg'
  if (b[0] === 0x89 && ascii(b, 1, 3) === 'PNG') return 'png'
  if (ascii(b, 0, 4) === 'GIF8') return 'gif'
  if (ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'WEBP') return 'webp'
  if (ascii(b, 0, 2) === 'BM') return 'bmp'
  if (ascii(b, 4, 4) === 'ftyp') {
    const brand = ascii(b, 8, 4)
    if (/^(heic|heix|hevc|mif1|msf1)$/.test(brand)) return 'heic'
    if (/^(avif|avis)$/.test(brand)) return 'avif'
  }
  return ''
}

const IMAGE_MIME = { jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', avif: 'image/avif', heic: 'image/heic' }

function loadImageElement(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob)
    const img = new Image()
    img.onload = () => resolve({ img, url })
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('decode')) }
    img.src = url
  })
}

function canvasToBlob(canvas, type, quality) {
  return new Promise(resolve => {
    try {
      if (canvas.toBlob) {
        canvas.toBlob(b => resolve(b), type, quality)
        return
      }
      const dataUrl = canvas.toDataURL(type, quality)
      const bin = atob(dataUrl.split(',')[1])
      const arr = new Uint8Array(bin.length)
      for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i)
      resolve(new Blob([arr], { type }))
    } catch {
      resolve(null)
    }
  })
}

/**
 * Validate and optimise an artwork/avatar image before upload.
 * Large images are resized (default max 1200px) and re-encoded as JPEG so
 * listeners on slow connections download far less data.
 * Resolves { blob, mime, ext, width, height } or throws an Error with a
 * user-friendly message.
 */
export async function prepareImage(file, { maxSize = 1200, quality = 0.86, keepUnder = 350 * 1024 } = {}) {
  if (!file) throw new Error('No image selected.')
  let head = null
  try { head = await readBytes(file, 0, 32) } catch { /* ignore */ }
  const kind = head ? sniffImage(head) : ''
  const declared = String(file.type || '').toLowerCase()
  if (!kind && !declared.startsWith('image/')) throw new Error('Artwork must be an image (JPG, PNG or WebP).')

  let loaded
  try {
    loaded = await loadImageElement(file)
  } catch {
    if (kind === 'heic') throw new Error('HEIC photos are not supported by this browser. Please choose a JPG or PNG.')
    throw new Error('This image could not be opened. Please choose a JPG, PNG or WebP file.')
  }
  const { img, url } = loaded
  try {
    const w = img.naturalWidth || img.width
    const h = img.naturalHeight || img.height
    if (!w || !h) throw new Error('This image could not be opened. Please choose a JPG, PNG or WebP file.')

    const scale = Math.min(1, maxSize / Math.max(w, h))
    const directOk = scale === 1 && file.size <= keepUnder && (kind === 'jpeg' || kind === 'png' || kind === 'webp')
    if (directOk) {
      return { blob: file, mime: IMAGE_MIME[kind], ext: kind === 'jpeg' ? 'jpg' : kind, width: w, height: h }
    }

    const tw = Math.max(1, Math.round(w * scale))
    const th = Math.max(1, Math.round(h * scale))
    const canvas = document.createElement('canvas')
    canvas.width = tw
    canvas.height = th
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('canvas')
    ctx.fillStyle = '#0a0a0f' // transparent areas become the app background, not black
    ctx.fillRect(0, 0, tw, th)
    ctx.drawImage(img, 0, 0, tw, th)
    const blob = await canvasToBlob(canvas, 'image/jpeg', quality)
    canvas.width = canvas.height = 0 // release memory on old iOS
    if (blob && blob.size > 0 && blob.size <= MAX_IMAGE_BYTES) {
      return { blob, mime: 'image/jpeg', ext: 'jpg', width: tw, height: th }
    }
    // Encoding failed: fall back to the original if the server will accept it.
    if (file.size <= MAX_IMAGE_BYTES && IMAGE_MIME[kind]) {
      return { blob: file, mime: IMAGE_MIME[kind], ext: kind === 'jpeg' ? 'jpg' : kind, width: w, height: h }
    }
    throw new Error(`Image is too large (max ${formatBytes(MAX_IMAGE_BYTES)}).`)
  } catch (err) {
    if (err && err.message && err.message !== 'canvas') throw err
    if (file.size <= MAX_IMAGE_BYTES && IMAGE_MIME[kind]) {
      return { blob: file, mime: IMAGE_MIME[kind], ext: kind === 'jpeg' ? 'jpg' : kind, width: 0, height: 0 }
    }
    throw new Error('This image could not be processed. Please choose a smaller JPG or PNG.')
  } finally {
    URL.revokeObjectURL(url)
  }
}

// ── Formatting ───────────────────────────────────────────────────────────────

export function formatBytes(bytes) {
  const n = Number(bytes) || 0
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`
  return `${(n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`
}

export function formatDuration(seconds) {
  const s = Number(seconds)
  if (!isFinite(s) || s <= 0) return ''
  const total = Math.floor(s)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const sec = String(total % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`
}
