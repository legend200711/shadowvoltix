// Fit a WAV file under the upload server's per-file limit, in the browser.
//
// The upload Worker accepts up to 50 MB per file, and that limit can't change
// (the Worker is left exactly as it is). So a bigger WAV is made smaller here,
// with no audible difference: 24-bit, 32-bit and floating-point WAVs become
// 16-bit (CD quality, with dither), and only if that is still too big, a very
// high sample rate (88.2–192 kHz and up) is halved, never below 44.1 kHz.
// A 16-bit WAV at a normal rate is already CD quality: it can only get
// smaller as MP3 or M4A, which the creator exports before uploading.
//
//   planWavFit(file, limit) – reads only the header. Never throws. Returns
//     { plan, note }  the WAV can be made to fit (`plan.size` = exact new size)
//     { error }       it can't, with what to do instead
//     {}              not a WAV this can read: the caller's own message stays
//   shrinkWav(file, plan) – makes the smaller WAV (a Blob). Done just before
//     the upload, so a big album never holds many converted copies in memory.

import { formatBytes, formatDuration } from '../utils/media'

const CHUNK_FRAMES = 1 << 16
const MIN_RATE = 44100
const HALF_BAND = halfBandTaps(95)
const MP3_320_BYTES_PER_SECOND = 40000

function ascii(view, at, n) {
  let s = ''
  for (let i = 0; i < n; i++) s += String.fromCharCode(view.getUint8(at + i))
  return s
}

async function viewOf(file, start, end) {
  return new DataView(await file.slice(start, end).arrayBuffer())
}

/** The fmt and data chunks of a RIFF/WAVE file, or null. */
export async function readWavLayout(file) {
  if (!file || file.size < 44) return null
  const head = await viewOf(file, 0, 12)
  if (head.byteLength < 12 || ascii(head, 0, 4) !== 'RIFF' || ascii(head, 8, 4) !== 'WAVE') return null
  let pos = 12
  let fmt = null
  let data = null
  for (let guard = 0; pos + 8 <= file.size && guard < 64 && !(fmt && data); guard++) {
    const h = await viewOf(file, pos, pos + 8)
    const id = ascii(h, 0, 4)
    let size = h.getUint32(4, true)
    const body = pos + 8
    if (id === 'fmt ' && size >= 16) {
      const f = await viewOf(file, body, body + Math.min(size, 40))
      let tag = f.getUint16(0, true)
      // WAVE_FORMAT_EXTENSIBLE: the real format code opens the sub-format GUID
      if (tag === 0xFFFE && f.byteLength >= 26) tag = f.getUint16(24, true)
      fmt = { tag, channels: f.getUint16(2, true), rate: f.getUint32(4, true), blockAlign: f.getUint16(12, true), bits: f.getUint16(14, true) }
    } else if (id === 'data') {
      // Recorders that never wrote the final size leave 0 or 0xFFFFFFFF: take the rest of the file.
      if (!size || size === 0xFFFFFFFF || body + size > file.size) size = file.size - body
      data = { offset: body, size }
    }
    pos = body + size + (size & 1)
  }
  return fmt && data ? { ...fmt, ...data } : null
}

const isFloat = w => w.tag === 3
const readable = w =>
  w.channels >= 1 && w.channels <= 2 && w.rate >= 8000 && w.blockAlign === w.channels * (w.bits / 8) &&
  ((w.tag === 1 && (w.bits === 16 || w.bits === 24 || w.bits === 32)) || (w.tag === 3 && (w.bits === 32 || w.bits === 64)))
const khz = rate => `${Math.round(rate / 100) / 10} kHz`
const describe = w => `${w.bits}-bit${isFloat(w) ? ' float' : ''} ${khz(w.rate)}`

/** Plan the smallest change that fits: 16-bit first, then halve a very high sample rate. */
export async function planWavFit(file, limit) {
  try {
    const w = await readWavLayout(file)
    if (!w || !readable(w)) return {}
    const frames = Math.floor(w.size / w.blockAlign)
    if (!frames) return {}
    const seconds = frames / w.rate
    const sizeAt = factor => 44 + Math.floor(frames / factor) * w.channels * 2
    let factor = 1
    while (sizeAt(factor) > limit && w.rate / factor / 2 >= MIN_RATE && (w.rate / factor) % 2 === 0) factor *= 2
    const mp3 = `MP3 (320 kbps, about ${formatBytes(Math.round(seconds * MP3_320_BYTES_PER_SECOND))})`
    if (sizeAt(factor) > limit) {
      const head = `File is ${formatBytes(file.size)} — the upload server accepts up to ${formatBytes(limit)} per file.`
      const cdQuality = w.tag === 1 && w.bits === 16 && w.rate <= 48000
      return {
        error: cdQuality
          ? `${head} This WAV is already CD quality, so it can’t be made smaller here without losing quality. Export this ${formatDuration(seconds)} track as ${mp3} or M4A instead.`
          : `${head} Even at CD quality this ${formatDuration(seconds)} track would be ${formatBytes(sizeAt(factor))}. Export it as ${mp3} or M4A instead.`,
      }
    }
    const rate = w.rate / factor
    const plan = { ...w, frames, seconds, factor, rate, size: sizeAt(factor) }
    const to = `16-bit${factor > 1 ? ` ${khz(rate)}` : ''}`
    return {
      plan,
      note: `Made smaller to fit the ${formatBytes(limit)} upload limit: ${describe(w)} → ${to} WAV (CD quality), ${formatBytes(file.size)} → ${formatBytes(plan.size)}. No audible difference.`,
    }
  } catch {
    return {}
  }
}

// ── conversion ───────────────────────────────────────────────────────────────

/** Low-pass for halving the sample rate (half-band, Blackman window): nothing folds back into the audible range. */
function halfBandTaps(n) {
  const m = (n - 1) / 2
  const h = new Float64Array(n)
  let sum = 0
  for (let i = 0; i < n; i++) {
    const k = i - m
    const ideal = k === 0 ? 0.5 : (k % 2 === 0 ? 0 : Math.sin((Math.PI * k) / 2) / (Math.PI * k))
    const w = 0.42 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1)) + 0.08 * Math.cos((4 * Math.PI * i) / (n - 1))
    h[i] = ideal * w
    sum += h[i]
  }
  for (let i = 0; i < n; i++) h[i] /= sum
  return h
}

/**
 * Halve the sample rate of one channel, fed chunk by chunk. `total` is the
 * channel's length; the last chunk is pushed with `last` so exactly
 * floor(total / 2) samples come out.
 */
export function halver(total) {
  const n = HALF_BAND.length
  const m = (n - 1) / 2
  const at = []
  const coef = []
  for (let i = 0; i < n; i++) if (HALF_BAND[i] !== 0) { at.push(i); coef.push(HALF_BAND[i]) }
  const totalOut = Math.floor(total / 2)
  let buf = new Float32Array(m) // silence before the first sample
  let bufStart = -m             // stream position of buf[0]
  let next = 0                  // next output; it is centred on input 2 × next
  return (input, last = false) => {
    const joined = new Float32Array(buf.length + input.length + (last ? m : 0))
    joined.set(buf)
    joined.set(input, buf.length)
    const avail = bufStart + joined.length
    const upTo = Math.min(totalOut - 1, Math.floor((avail - m - 1) / 2))
    const count = Math.max(0, upTo - next + 1)
    const out = new Float32Array(count)
    for (let r = 0; r < count; r++) {
      const x0 = 2 * (next + r) - m - bufStart
      let acc = 0
      for (let t = 0; t < at.length; t++) acc += coef[t] * joined[x0 + at[t]]
      out[r] = acc
    }
    next += count
    const keepFrom = 2 * next - m
    buf = joined.slice(keepFrom - bufStart)
    bufStart = keepFrom
    return out
  }
}

/** Triangular dither (±1 step of 16-bit): turns rounding error into steady, inaudible noise. */
export function ditherSource(seed = 0x9e3779b9) {
  let s = (seed >>> 0) || 1
  const step = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296 }
  return () => step() + step() - 1
}

/** One chunk of interleaved samples → one Float32Array per channel, in 16-bit steps. */
function decodeChunk(buf, w, frames) {
  const ch = w.channels
  const out = []
  for (let c = 0; c < ch; c++) out.push(new Float32Array(frames))
  const count = frames * ch
  if (w.tag === 1 && w.bits === 24) {
    const b = new Uint8Array(buf, 0, count * 3)
    for (let f = 0, j = 0; f < frames; f++) {
      for (let c = 0; c < ch; c++, j += 3) out[c][f] = (((b[j] | (b[j + 1] << 8) | (b[j + 2] << 16)) << 8) >> 8) / 256
    }
    return out
  }
  let a
  let scale
  if (w.tag === 1 && w.bits === 16) { a = new Int16Array(buf, 0, count); scale = 1 }
  else if (w.tag === 1) { a = new Int32Array(buf, 0, count); scale = 1 / 65536 }
  else if (w.bits === 32) { a = new Float32Array(buf, 0, count); scale = 32768 }
  else { a = new Float64Array(buf, 0, count); scale = 32768 }
  for (let f = 0, i = 0; f < frames; f++) {
    for (let c = 0; c < ch; c++, i++) out[c][f] = a[i] * scale
  }
  return out
}

function wavHeader(channels, rate, dataBytes) {
  const h = new DataView(new ArrayBuffer(44))
  const put = (at, s) => { for (let i = 0; i < 4; i++) h.setUint8(at + i, s.charCodeAt(i)) }
  put(0, 'RIFF'); h.setUint32(4, 36 + dataBytes, true); put(8, 'WAVE')
  put(12, 'fmt '); h.setUint32(16, 16, true); h.setUint16(20, 1, true); h.setUint16(22, channels, true)
  h.setUint32(24, rate, true); h.setUint32(28, rate * channels * 2, true); h.setUint16(32, channels * 2, true); h.setUint16(34, 16, true)
  put(36, 'data'); h.setUint32(40, dataBytes, true)
  return h.buffer
}

/**
 * Make the smaller WAV that `plan` describes. Rejects if the result doesn't
 * come out as planned, or with err.aborted once `cancelled()` returns true.
 */
export async function shrinkWav(file, plan, { cancelled } = {}) {
  const { channels, blockAlign, offset, frames, factor } = plan
  const outFrames = Math.floor(frames / factor)
  const chains = []
  for (let c = 0; c < channels; c++) {
    const chain = []
    for (let f = factor, len = frames; f > 1; f /= 2, len = Math.floor(len / 2)) chain.push(halver(len))
    chains.push(chain)
  }
  // A 16-bit file that only loses extra chunks is copied exactly: no dither.
  const dither = plan.tag === 1 && plan.bits === 16 && factor === 1 ? () => 0 : ditherSource()
  const parts = [wavHeader(channels, plan.rate, outFrames * channels * 2)]
  // Halving the rate costs more per sample: smaller pieces keep each one short on slow phones.
  const step = factor > 1 ? CHUNK_FRAMES / (2 * factor) : CHUNK_FRAMES
  let batch = []
  let batchBytes = 0
  let written = 0
  for (let start = 0; start < frames; start += step) {
    if (cancelled && cancelled()) throw Object.assign(new Error('Upload cancelled.'), { aborted: true })
    const n = Math.min(step, frames - start)
    const last = start + n >= frames
    const buf = await file.slice(offset + start * blockAlign, offset + (start + n) * blockAlign).arrayBuffer()
    const chans = decodeChunk(buf, plan, n).map((x, c) => chains[c].reduce((acc, stage) => stage(acc, last), x))
    const len = chans[0].length
    const pcm = new Int16Array(len * channels)
    for (let f = 0, i = 0; f < len; f++) {
      for (let c = 0; c < channels; c++, i++) {
        const v = Math.round(chans[c][f] + dither())
        pcm[i] = v > 32767 ? 32767 : (v < -32768 ? -32768 : v)
      }
    }
    batch.push(pcm)
    batchBytes += pcm.byteLength
    written += len
    // Hand finished audio to the browser's Blob storage every few MB, so memory stays low.
    if (batchBytes >= 8 * 1024 * 1024) { parts.push(new Blob(batch)); batch = []; batchBytes = 0 }
  }
  if (batch.length) parts.push(new Blob(batch))
  const blob = new Blob(parts, { type: 'audio/wav' })
  if (written !== outFrames || blob.size !== plan.size) throw new Error('The WAV could not be converted. Export it as MP3 or M4A instead.')
  return blob
}
