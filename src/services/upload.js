// Uploads to the EXISTING Cloudflare Worker (unchanged): PUT {worker}/{key}
// with Content-Type + X-User-Id headers; the Worker stores the file in R2 and
// answers { url, key }. Limits are enforced by the Worker (audio 50 MB,
// image 5 MB) — the app checks them first so users get a clear message.

import { UPLOAD_WORKER_URL, MAX_AUDIO_BYTES, MAX_IMAGE_BYTES } from '../config/constants'
import { formatBytes } from '../utils/media'

const STALL_MS = 90 * 1000 // no upload progress for this long → treat as failed

function serverMessage(xhr) {
  try {
    const data = JSON.parse(xhr.responseText)
    return data && data.error ? String(data.error) : ''
  } catch {
    return ''
  }
}

/**
 * Start an upload. Returns { promise, abort }.
 * promise resolves { url, key } or rejects with an Error (err.aborted for cancels).
 */
export function uploadToR2(blob, key, { contentType, userId, onProgress } = {}) {
  const type = contentType || blob.type || ''
  let xhr = null
  let stallTimer = null
  let settled = false

  const promise = new Promise((resolve, reject) => {
    const fail = (message, extra = {}) => {
      if (settled) return
      settled = true
      clearTimeout(stallTimer)
      const err = new Error(message)
      Object.assign(err, extra)
      reject(err)
    }

    const isImage = type.indexOf('image/') === 0
    const limit = isImage ? MAX_IMAGE_BYTES : MAX_AUDIO_BYTES
    if (type.indexOf('audio/') !== 0 && !isImage) { fail('Only audio and image files can be uploaded.'); return }
    if (blob.size > limit) { fail(`File is too large (${formatBytes(blob.size)}). The upload server accepts up to ${formatBytes(limit)}.`); return }

    xhr = new XMLHttpRequest()
    const armStall = () => {
      clearTimeout(stallTimer)
      stallTimer = setTimeout(() => {
        try { xhr.abort() } catch { /* ignore */ }
        fail('The upload stalled. Check your connection and retry.', { retryable: true })
      }, STALL_MS)
    }

    xhr.open('PUT', `${UPLOAD_WORKER_URL}/${key}`)
    xhr.setRequestHeader('Content-Type', type)
    if (userId) xhr.setRequestHeader('X-User-Id', userId)
    if (xhr.upload) {
      xhr.upload.onprogress = e => {
        armStall()
        if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total, e.loaded, e.total)
      }
    }
    xhr.onload = () => {
      if (settled) return
      if (xhr.status >= 200 && xhr.status < 300) {
        let data = null
        try { data = JSON.parse(xhr.responseText) } catch { /* handled below */ }
        if (!data || !data.url) { fail('The upload server sent an invalid response.', { retryable: true }); return }
        settled = true
        clearTimeout(stallTimer)
        if (onProgress) onProgress(1, blob.size, blob.size)
        resolve({ url: data.url, key: data.key || key })
        return
      }
      const msg = serverMessage(xhr)
      if (xhr.status === 413) fail(msg || 'File is too large for the upload server.')
      else if (xhr.status === 415) fail(msg || 'This file type is not accepted by the upload server.')
      else fail(msg || `Upload failed (server error ${xhr.status}).`, { retryable: xhr.status >= 500 || xhr.status === 429 })
    }
    xhr.onerror = () => fail('Network error during upload. Check your connection and retry.', { retryable: true })
    xhr.onabort = () => fail('Upload cancelled.', { aborted: true })
    armStall()
    xhr.send(blob)
  })

  return {
    promise,
    abort: () => {
      if (xhr && !settled) {
        try { xhr.abort() } catch { /* ignore */ }
      }
    },
  }
}

/** Convenience: upload and wait. */
export function uploadFile(blob, key, opts) {
  return uploadToR2(blob, key, opts).promise
}
