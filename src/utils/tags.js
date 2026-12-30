// Lightweight embedded-metadata reader used to pre-fill the Upload Studio.
// Supports ID3v2.2/2.3/2.4 (MP3, ADTS AAC), FLAC Vorbis comments and MP4/M4A
// iTunes atoms. It only reads the small tag sections of each file — never the
// whole audio — and fails soft: on any problem it simply returns {}.

import { readBytes } from './media'

const MAX_TAG_BYTES = 12 * 1024 * 1024
const MAX_MOOV_BYTES = 16 * 1024 * 1024

const ID3V1_GENRES = [
  'Blues', 'Classic Rock', 'Country', 'Dance', 'Disco', 'Funk', 'Grunge', 'Hip-Hop', 'Jazz', 'Metal',
  'New Age', 'Oldies', 'Other', 'Pop', 'R&B', 'Rap', 'Reggae', 'Rock', 'Techno', 'Industrial',
  'Alternative', 'Ska', 'Death Metal', 'Pranks', 'Soundtrack', 'Euro-Techno', 'Ambient', 'Trip-Hop', 'Vocal', 'Jazz+Funk',
  'Fusion', 'Trance', 'Classical', 'Instrumental', 'Acid', 'House', 'Game', 'Sound Clip', 'Gospel', 'Noise',
  'Alternative Rock', 'Bass', 'Soul', 'Punk', 'Space', 'Meditative', 'Instrumental Pop', 'Instrumental Rock', 'Ethnic', 'Gothic',
  'Darkwave', 'Techno-Industrial', 'Electronic', 'Pop-Folk', 'Eurodance', 'Dream', 'Southern Rock', 'Comedy', 'Cult', 'Gangsta',
  'Top 40', 'Christian Rap', 'Pop/Funk', 'Jungle', 'Native American', 'Cabaret', 'New Wave', 'Psychedelic', 'Rave', 'Showtunes',
  'Trailer', 'Lo-Fi', 'Tribal', 'Acid Punk', 'Acid Jazz', 'Polka', 'Retro', 'Musical', 'Rock & Roll', 'Hard Rock',
]

// ── byte helpers ─────────────────────────────────────────────────────────────
function ascii(b, start, len) {
  let s = ''
  for (let i = start; i < start + len && i < b.length; i++) s += String.fromCharCode(b[i])
  return s
}
const u32be = (b, i) => ((b[i] << 24) >>> 0) + ((b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3])
const u32le = (b, i) => ((b[i + 3] << 24) >>> 0) + ((b[i + 2] << 16) | (b[i + 1] << 8) | b[i])
const syncsafe = (b, i) => ((b[i] & 0x7f) << 21) | ((b[i + 1] & 0x7f) << 14) | ((b[i + 2] & 0x7f) << 7) | (b[i + 3] & 0x7f)

function decodeLatin1(b) {
  let s = ''
  for (let i = 0; i < b.length; i += 4096) s += String.fromCharCode.apply(null, Array.prototype.slice.call(b, i, i + 4096))
  return s
}

function decodeUtf8(b) {
  if (typeof TextDecoder !== 'undefined') {
    try { return new TextDecoder('utf-8').decode(b) } catch { /* fall through */ }
  }
  try { return decodeURIComponent(escape(decodeLatin1(b))) } catch { return decodeLatin1(b) }
}

function decodeUtf16(b, littleEndian) {
  let s = ''
  for (let i = 0; i + 1 < b.length; i += 2) {
    s += String.fromCharCode(littleEndian ? b[i] | (b[i + 1] << 8) : (b[i] << 8) | b[i + 1])
  }
  return s
}

function removeUnsync(b) {
  const out = new Uint8Array(b.length)
  let j = 0
  for (let i = 0; i < b.length; i++) {
    out[j++] = b[i]
    if (b[i] === 0xff && b[i + 1] === 0x00) i++
  }
  return out.subarray(0, j)
}

/** Split an ID3 encoded string section into its parts (v2.4 allows several). */
function decodeId3Text(body, encoding) {
  let parts = []
  if (encoding === 1 || encoding === 2) {
    // UTF-16 (with BOM) / UTF-16BE — terminator is two zero bytes on an even boundary
    let start = 0
    for (let i = 0; i <= body.length; i += 2) {
      if (i >= body.length - 1 || (body[i] === 0 && body[i + 1] === 0)) {
        let seg = body.subarray(start, i)
        let le = false
        if (encoding === 1) {
          if (seg[0] === 0xff && seg[1] === 0xfe) { le = true; seg = seg.subarray(2) }
          else if (seg[0] === 0xfe && seg[1] === 0xff) seg = seg.subarray(2)
          else le = true // missing BOM: most writers use little endian
        }
        parts.push(decodeUtf16(seg, le))
        start = i + 2
      }
    }
  } else {
    let start = 0
    for (let i = 0; i <= body.length; i++) {
      if (i === body.length || body[i] === 0) {
        const seg = body.subarray(start, i)
        parts.push(encoding === 3 ? decodeUtf8(seg) : decodeLatin1(seg))
        start = i + 1
      }
    }
  }
  parts = parts.map(p => p.replace(/^\uFEFF/, '').trim()).filter(Boolean)
  return parts
}

function cleanGenre(raw) {
  let g = String(raw || '').trim()
  if (!g) return ''
  const m = /^\((\d{1,3})\)(.*)$/.exec(g)
  if (m) g = m[2].trim() || ID3V1_GENRES[Number(m[1])] || ''
  else if (/^\d{1,3}$/.test(g)) g = ID3V1_GENRES[Number(g)] || ''
  if (g === '(RX)' || g === 'RX') g = 'Remix'
  if (g === '(CR)' || g === 'CR') g = 'Cover'
  return g
}

function parseNumberPair(value) {
  const m = /^\s*(\d{1,3})(?:\s*\/\s*(\d{1,3}))?/.exec(String(value || ''))
  return m ? { n: Number(m[1]) || 0, total: Number(m[2]) || 0 } : { n: 0, total: 0 }
}

function parseDate(value) {
  const m = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?/.exec(String(value || '').trim())
  if (!m) return ''
  return m[1] + (m[2] ? '-' + m[2] + (m[3] ? '-' + m[3] : '') : '')
}

// ── ID3v2 ────────────────────────────────────────────────────────────────────
async function readId3(file) {
  const header = await readBytes(file, 0, 10)
  if (ascii(header, 0, 3) !== 'ID3') return null
  const major = header[3]
  if (major < 2 || major > 4) return null
  const flags = header[5]
  const size = Math.min(syncsafe(header, 6), MAX_TAG_BYTES)
  if (size <= 0) return null
  let data = await readBytes(file, 10, size)
  if ((flags & 0x80) && major < 4) data = removeUnsync(data)

  let pos = 0
  if (flags & 0x40) {
    if (major === 3) pos = 4 + u32be(data, 0)
    else if (major === 4) pos = syncsafe(data, 0)
  }

  const out = {}
  const pictures = []
  while (pos < data.length) {
    let id, frameSize, fmt = 0, headerLen
    if (major === 2) {
      if (pos + 6 > data.length) break
      id = ascii(data, pos, 3)
      frameSize = (data[pos + 3] << 16) | (data[pos + 4] << 8) | data[pos + 5]
      headerLen = 6
    } else {
      if (pos + 10 > data.length) break
      id = ascii(data, pos, 4)
      frameSize = major === 4 ? syncsafe(data, pos + 4) : u32be(data, pos + 4)
      fmt = data[pos + 9]
      headerLen = 10
    }
    if (!/^[A-Z0-9]{3,4}$/.test(id) || frameSize <= 0) break // reached padding
    const start = pos + headerLen
    pos = start + frameSize
    let body = data.subarray(start, Math.min(pos, data.length))

    if (major === 3) {
      if (fmt & 0xc0) continue // compressed / encrypted
      if (fmt & 0x20) body = body.subarray(1)
    } else if (major === 4) {
      if (fmt & 0x0c) continue
      if (fmt & 0x40) body = body.subarray(1)
      if (fmt & 0x01) body = body.subarray(4)
      if ((fmt & 0x02) || (flags & 0x80)) body = removeUnsync(body)
    }
    if (body.length < 2) continue

    if (id === 'APIC' || id === 'PIC') {
      const enc = body[0]
      let i = 1
      let mime
      if (id === 'PIC') {
        const fmtName = ascii(body, 1, 3).toUpperCase()
        mime = fmtName === 'PNG' ? 'image/png' : 'image/jpeg'
        i = 4
      } else {
        const mEnd = body.indexOf(0, 1)
        if (mEnd < 0) continue
        mime = ascii(body, 1, mEnd - 1).toLowerCase() || 'image/jpeg'
        if (!mime.includes('/')) mime = 'image/' + (mime === 'png' ? 'png' : 'jpeg')
        i = mEnd + 1
      }
      const picType = body[i]
      i += 1
      // skip description
      if (enc === 1 || enc === 2) {
        while (i + 1 < body.length && !(body[i] === 0 && body[i + 1] === 0)) i += 2
        i += 2
      } else {
        while (i < body.length && body[i] !== 0) i += 1
        i += 1
      }
      if (i < body.length) pictures.push({ type: picType, mime, data: body.subarray(i) })
      continue
    }

    if (id[0] !== 'T') continue
    const parts = decodeId3Text(body.subarray(1), body[0])
    if (!parts.length) continue
    const first = parts[0]
    switch (id) {
      case 'TIT2': case 'TT2': out.title = first; break
      case 'TPE1': case 'TP1': out.artist = parts.join(', '); break
      case 'TPE2': case 'TP2': out.albumArtist = first; break
      case 'TALB': case 'TAL': out.album = first; break
      case 'TRCK': case 'TRK': { const p = parseNumberPair(first); out.trackNumber = p.n; out.trackTotal = p.total; break }
      case 'TPOS': case 'TPA': { const p = parseNumberPair(first); out.discNumber = p.n; break }
      case 'TCON': case 'TCO': out.genre = cleanGenre(first); break
      case 'TDRL': out.releaseDate = parseDate(first) || out.releaseDate; break
      case 'TDRC': case 'TYER': case 'TYE': case 'TDOR': case 'TORY':
        if (!out.releaseDate) out.releaseDate = parseDate(first)
        break
      default: break
    }
  }
  if (pictures.length) {
    const front = pictures.find(p => p.type === 3) || pictures[0]
    out.picture = { mime: front.mime, data: front.data }
  }
  return out
}

// ── FLAC ─────────────────────────────────────────────────────────────────────
function parseVorbisComments(b, out) {
  let i = 0
  const vendorLen = u32le(b, i); i += 4 + vendorLen
  const count = u32le(b, i); i += 4
  for (let n = 0; n < count && i + 4 <= b.length; n++) {
    const len = u32le(b, i); i += 4
    const entry = decodeUtf8(b.subarray(i, i + len)); i += len
    const eq = entry.indexOf('=')
    if (eq <= 0) continue
    const key = entry.slice(0, eq).toUpperCase()
    const value = entry.slice(eq + 1).trim()
    if (!value) continue
    if (key === 'TITLE' && !out.title) out.title = value
    else if (key === 'ARTIST') out.artist = out.artist ? `${out.artist}, ${value}` : value
    else if ((key === 'ALBUMARTIST' || key === 'ALBUM ARTIST' || key === 'ALBUM_ARTIST') && !out.albumArtist) out.albumArtist = value
    else if (key === 'ALBUM' && !out.album) out.album = value
    else if (key === 'TRACKNUMBER') { const p = parseNumberPair(value); out.trackNumber = p.n; if (p.total) out.trackTotal = p.total }
    else if ((key === 'TRACKTOTAL' || key === 'TOTALTRACKS') && !out.trackTotal) out.trackTotal = Number(value) || 0
    else if (key === 'DISCNUMBER') out.discNumber = parseNumberPair(value).n
    else if (key === 'GENRE' && !out.genre) out.genre = cleanGenre(value)
    else if ((key === 'DATE' || key === 'YEAR') && !out.releaseDate) out.releaseDate = parseDate(value)
  }
}

async function readFlac(file) {
  const magic = await readBytes(file, 0, 4)
  if (ascii(magic, 0, 4) !== 'fLaC') return null
  const out = {}
  let pos = 4
  for (let guard = 0; guard < 64 && pos + 4 <= file.size; guard++) {
    const h = await readBytes(file, pos, 4)
    if (h.length < 4) break
    const last = (h[0] & 0x80) !== 0
    const type = h[0] & 0x7f
    const len = (h[1] << 16) | (h[2] << 8) | h[3]
    pos += 4
    if (len > 0 && len <= MAX_TAG_BYTES) {
      if (type === 4) {
        parseVorbisComments(await readBytes(file, pos, len), out)
      } else if (type === 6 && !out.picture) {
        const b = await readBytes(file, pos, len)
        let i = 0
        const picType = u32be(b, i); i += 4
        const mimeLen = u32be(b, i); i += 4
        const mime = ascii(b, i, mimeLen).toLowerCase() || 'image/jpeg'; i += mimeLen
        const descLen = u32be(b, i); i += 4 + descLen
        i += 16 // width, height, depth, colours
        const dataLen = u32be(b, i); i += 4
        if (dataLen > 0 && i + dataLen <= b.length && (picType === 3 || picType === 0)) {
          out.picture = { mime, data: b.subarray(i, i + dataLen) }
        }
      }
    }
    pos += len
    if (last) break
  }
  return out
}

// ── MP4 / M4A ────────────────────────────────────────────────────────────────
function childAtoms(b, start, end) {
  const list = []
  let i = start
  while (i + 8 <= end) {
    let size = u32be(b, i)
    const type = ascii(b, i + 4, 4)
    let header = 8
    if (size === 1) { size = u32be(b, i + 8) * 4294967296 + u32be(b, i + 12); header = 16 }
    else if (size === 0) size = end - i
    if (size < header || i + size > end) break
    list.push({ type, start: i + header, end: i + size })
    i += size
  }
  return list
}

function findIlst(b) {
  const top = childAtoms(b, 0, b.length)
  const metas = []
  for (const a of top) {
    if (a.type === 'meta') metas.push(a)
    if (a.type === 'udta') for (const c of childAtoms(b, a.start, a.end)) if (c.type === 'meta') metas.push(c)
  }
  for (const m of metas) {
    // ISO 'meta' is a full box (4 bytes version/flags); QuickTime 'meta' is not.
    const isFull = ascii(b, m.start + 4, 4) !== 'hdlr'
    for (const c of childAtoms(b, m.start + (isFull ? 4 : 0), m.end)) if (c.type === 'ilst') return c
  }
  return null
}

async function readMp4(file) {
  let pos = 0
  let moov = null
  for (let guard = 0; guard < 64 && pos + 8 <= file.size; guard++) {
    const h = await readBytes(file, pos, 16)
    if (h.length < 8) break
    let size = u32be(h, 0)
    const type = ascii(h, 4, 4)
    let header = 8
    if (size === 1) { size = u32be(h, 8) * 4294967296 + u32be(h, 12); header = 16 }
    else if (size === 0) size = file.size - pos
    if (size < header) break
    if (type === 'moov') {
      if (size - header > MAX_MOOV_BYTES) return null
      moov = await readBytes(file, pos + header, size - header)
      break
    }
    pos += size
  }
  if (!moov) return null
  const ilst = findIlst(moov)
  if (!ilst) return {}
  const out = {}
  for (const item of childAtoms(moov, ilst.start, ilst.end)) {
    const data = childAtoms(moov, item.start, item.end).find(a => a.type === 'data')
    if (!data || data.end - data.start < 8) continue
    const kind = u32be(moov, data.start) & 0xffffff
    const value = moov.subarray(data.start + 8, data.end)
    const text = () => decodeUtf8(value).trim()
    switch (item.type) {
      case '\u00A9nam': out.title = text(); break
      case '\u00A9ART': out.artist = text(); break
      case 'aART': out.albumArtist = text(); break
      case '\u00A9alb': out.album = text(); break
      case '\u00A9gen': out.genre = cleanGenre(text()); break
      case 'gnre': if (value.length >= 2) out.genre = out.genre || ID3V1_GENRES[((value[0] << 8) | value[1]) - 1] || ''; break
      case '\u00A9day': out.releaseDate = parseDate(text()); break
      case 'trkn': if (value.length >= 6) { out.trackNumber = (value[2] << 8) | value[3]; out.trackTotal = (value[4] << 8) | value[5] } break
      case 'disk': if (value.length >= 4) out.discNumber = (value[2] << 8) | value[3]; break
      case 'covr':
        if (!out.picture && value.length > 0) out.picture = { mime: kind === 14 ? 'image/png' : 'image/jpeg', data: value }
        break
      default: break
    }
  }
  return out
}

/**
 * Read embedded tags. Resolves an object that may contain:
 * title, artist, albumArtist, album, trackNumber, trackTotal, discNumber,
 * genre, releaseDate and picture ({ mime, data: Uint8Array }).
 */
export async function readAudioTags(file, format) {
  try {
    let tags = null
    if (format === 'mp3' || format === 'aac') tags = await readId3(file)
    else if (format === 'flac') tags = (await readFlac(file)) || (await readId3(file))
    else if (format === 'm4a') tags = await readMp4(file)
    return tags || {}
  } catch {
    return {}
  }
}

/** Turn an embedded picture into a Blob that prepareImage() can process. */
export function pictureToBlob(picture) {
  if (!picture || !picture.data || !picture.data.length) return null
  try {
    return new Blob([picture.data], { type: picture.mime || 'image/jpeg' })
  } catch {
    return null
  }
}
