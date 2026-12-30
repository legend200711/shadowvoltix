// ─────────────────────────────────────────────────────────────────────────────
// Shared client-side constants.
//
// Infrastructure note: nothing here changes Firebase or Cloudflare. The values
// below MIRROR limits that already exist in the deployed infrastructure so the
// frontend can explain them to users before an upload is attempted:
//   • 50 MB audio / 5 MB image  → worker/index.js + storage.rules
//   • title 2–80 characters      → firestore.rules (audioPosts create)
// ─────────────────────────────────────────────────────────────────────────────

// Existing Cloudflare upload Worker endpoint (unchanged). The optional
// VITE_UPLOAD_WORKER_URL override exists ONLY so the local test harness can
// point uploads at a local copy of the worker — it is not set in production.
export const UPLOAD_WORKER_URL =
  (import.meta.env && import.meta.env.VITE_UPLOAD_WORKER_URL) ||
  'https://shadow-nexus-dj-upload.nthntjrn.workers.dev'

// Public address of the existing R2 bucket (mirrors PUBLIC_BASE_URL in
// worker/wrangler.toml, which is unchanged). Used only to warn the admin when a
// submission's file is hosted anywhere else. VITE_MEDIA_BASE_URL exists only
// for the local test harness.
export const MEDIA_BASE_URL =
  (import.meta.env && import.meta.env.VITE_MEDIA_BASE_URL) ||
  'https://pub-1cb8318faddb49f0b2c91fbd098c271f.r2.dev'

export const MAX_AUDIO_BYTES = 50 * 1024 * 1024
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024

export const TITLE_MIN = 2
export const TITLE_MAX = 80
export const ARTIST_MAX = 100
export const ALBUM_MAX = 120
export const GENRE_MAX = 40
export const DESCRIPTION_MAX = 500
export const BIO_MAX = 300
export const PLAYLIST_NAME_MAX = 60
export const PLAYLIST_DESC_MAX = 200

// Playlists stored on the user's profile document must stay far below
// Firestore's 1 MiB document limit.
export const MAX_PUBLIC_PLAYLISTS = 25
export const MAX_PLAYLIST_TRACKS = 250

// Existing categories (unchanged list — used by the home feed chips).
export const CATEGORIES = [
  'Music', 'Beats', 'Remix', 'DJ Mixes', 'Instrumental', 'Funny',
  'Comedy', 'Voice', 'Sound Effects', 'Podcast', 'Other',
]

export const CATEGORY_ICONS = {
  Music: '🎵', Beats: '🥁', Remix: '🔁', 'DJ Mixes': '🎧', Instrumental: '🎸',
  Funny: '😂', Comedy: '🎭', Voice: '🎤', 'Sound Effects': '💥', Podcast: '📻', Other: '✨',
}

export const GENRE_SUGGESTIONS = [
  'Hip-Hop', 'Rap', 'R&B', 'Pop', 'Rock', 'Indie', 'Alternative', 'Electronic',
  'House', 'Techno', 'Trance', 'Drum & Bass', 'Dubstep', 'Trap', 'Lo-fi', 'Ambient',
  'Jazz', 'Blues', 'Soul', 'Funk', 'Disco', 'Reggae', 'Afrobeats', 'Latin',
  'Reggaeton', 'Country', 'Folk', 'Acoustic', 'Classical', 'Soundtrack', 'Metal',
  'Punk', 'Gospel', 'K-Pop', 'Experimental', 'Spoken Word',
]
