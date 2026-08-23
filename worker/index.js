export default {
  async fetch(request, env) {
    const corsHeaders = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, X-User-Id',
    }

    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: corsHeaders })
    }

    if (request.method !== 'PUT' && request.method !== 'DELETE') {
      return new Response('Method not allowed', { status: 405, headers: corsHeaders })
    }

    const url = new URL(request.url)
    // key = everything after the leading slash, e.g. "audio/uid/id/file.mp3"
    const key = decodeURIComponent(url.pathname.replace(/^\//, ''))

    if (!key) {
      return new Response('Missing file path', { status: 400, headers: corsHeaders })
    }

    // DELETE
    if (request.method === 'DELETE') {
      await env.BUCKET.delete(key)
      return new Response(JSON.stringify({ deleted: key }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    // PUT — validate content type
    const contentType = request.headers.get('Content-Type') || ''
    const isAudio = contentType.startsWith('audio/')
    const isImage = contentType.startsWith('image/')

    if (!isAudio && !isImage) {
      return new Response(
        JSON.stringify({ error: `Unsupported file type: ${contentType}. Only audio and image files are allowed.` }),
        { status: 415, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Size limit
    const maxSize = isAudio ? 50 * 1024 * 1024 : 5 * 1024 * 1024
    const contentLength = parseInt(request.headers.get('Content-Length') || '0')
    if (contentLength > maxSize) {
      return new Response(
        JSON.stringify({ error: `File too large. Max ${isAudio ? '50MB' : '5MB'}.` }),
        { status: 413, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    try {
      await env.BUCKET.put(key, request.body, {
        httpMetadata: { contentType },
        customMetadata: {
          uploadedBy: request.headers.get('X-User-Id') || 'anon',
          uploadedAt: new Date().toISOString()
        }
      })

      const publicUrl = `${env.PUBLIC_BASE_URL}/${key}`
      return new Response(JSON.stringify({ url: publicUrl, key }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    } catch (err) {
      return new Response(
        JSON.stringify({ error: err.message || 'Upload failed' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }
  }
}
