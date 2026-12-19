// Shared helpers for turning Firestore audioPosts into playable tracks,
// building links, and sharing.

/**
 * Display artist for a post. New uploads always carry artistName (required by
 * the Upload Studio). Legacy posts created before artist names existed fall
 * back to the uploader's display name — never to "Unknown Artist".
 */
export function artistOf(post) {
  return post?.artistName || post?.albumArtist || post?.creatorName || ''
}

export function artistPath(name) {
  return `/artist/${encodeURIComponent(name)}`
}

/** Where an artist name should link to: artist page if named, else uploader profile. */
export function artistLinkFor(post) {
  if (post?.artistName) return artistPath(post.artistName)
  if (post?.uid) return `/profile/${post.uid}`
  return null
}

export function albumPath(albumId) {
  return `/album/${encodeURIComponent(albumId)}`
}

export function isVisible(post) {
  return post && post.hidden !== true
}

/** Normalised track object used by the player / queue. */
export function postToTrack(p) {
  return {
    id: p.id,
    title: p.title,
    artistName: artistOf(p),
    artistLink: artistLinkFor(p),
    creatorName: p.creatorName,
    uid: p.uid,
    photoURL: p.creatorPhotoURL || null,
    coverURL: p.coverURL || null,
    audioURL: p.audioURL,
    albumId: p.albumId || null,
    albumName: p.albumName || null,
    duration: p.duration || null,
  }
}

/** Absolute URL to an in-app route, respecting the deploy base path + HashRouter. */
export function appUrl(path) {
  const base = import.meta.env.BASE_URL || '/'
  return `${window.location.origin}${base}#${path.startsWith('/') ? path : '/' + path}`
}

/** Share via Web Share API, falling back to clipboard, then to a prompt. */
export async function shareLink({ title, path }, toast) {
  const url = appUrl(path)
  if (navigator.share) {
    try {
      await navigator.share({ title, url })
      return
    } catch (e) {
      if (e?.name === 'AbortError') return
    }
  }
  try {
    await navigator.clipboard.writeText(url)
    toast?.success('Link copied!')
  } catch {
    // Old browsers / insecure contexts: let the user copy manually
    window.prompt('Copy this link:', url)
  }
}

export function sortByTrackNumber(a, b) {
  return (a.trackNumber || 9999) - (b.trackNumber || 9999) ||
    String(a.title || '').localeCompare(String(b.title || ''))
}

export function createdMs(p) {
  return p?.createdAt?.toMillis ? p.createdAt.toMillis() : (p?.createdAt?.seconds || 0) * 1000
}

/** Groups posts into albums (by albumId). Returns [{albumId, albumName, artist, coverURL, tracks, releaseDate}] */
export function groupAlbums(posts) {
  const map = new Map()
  for (const p of posts) {
    if (!p.albumId) continue
    let a = map.get(p.albumId)
    if (!a) {
      a = {
        albumId: p.albumId,
        albumName: p.albumName || 'Untitled album',
        artist: p.albumArtist || artistOf(p),
        coverURL: p.coverURL || null,
        releaseDate: p.releaseDate || '',
        uid: p.uid,
        createdMs: createdMs(p),
        tracks: [],
      }
      map.set(p.albumId, a)
    }
    if (!a.coverURL && p.coverURL) a.coverURL = p.coverURL
    a.tracks.push(p)
  }
  const albums = [...map.values()]
  albums.forEach(a => a.tracks.sort(sortByTrackNumber))
  albums.sort((x, y) => y.createdMs - x.createdMs)
  return albums
}
