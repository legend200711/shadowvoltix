# ShadowVoltix Audio — Platform Upgrade Notes

This upgrade is built entirely on the **existing** infrastructure. **No Firebase or
Cloudflare configuration was changed**:

| Untouched | |
|---|---|
| `firebase.json`, `.firebaserc`, `src/firebase/config.js`, `.env.example` | Firebase project/config |
| `firestore.rules`, `firestore.indexes.json`, `storage.rules` | Security rules & indexes |
| `src/contexts/AuthContext.jsx`, `src/components/auth/AuthModal.jsx` | Authentication |
| `worker/index.js`, `worker/wrangler.toml` | Cloudflare Worker / R2 bucket |
| `public/_headers`, `public/_redirects`, `scripts/deploy.js`, `.github/` | Cloudflare/GitHub Pages hosting & caching |

The original project is preserved as the git tag `pre-platform-upgrade-backup`
(commit `b96e8a9`). `git diff pre-platform-upgrade-backup` shows every change.

## How new features fit the existing rules

* **Albums** are fields on `audioPosts` (`albumId`, `albumName`, `albumArtist`,
  `trackNumber`, `albumDescription`, `r2AlbumCoverKey`). New collections would
  need new rules, so none were added. Album pages query `albumId ==` (automatic
  single-field index) and filter hidden posts client-side.
* **Artists**: every new upload carries a required `artistName`. Artist pages
  query `artistName ==`. A creator's profile `artistName` + `bio` (on their own
  `users` doc — already writable by them) supply the artist photo/biography.
* **Playlists** are stored in a `playlists` array on the owner's own `users`
  document (owners may already update it; it's already publicly readable).
* **Search** uses the existing `hidden+createdAt` and `hidden+title` indexes plus
  an exact `artistName` match, then filters client-side.
* **Guest listening** already worked at the rules level (`audioPosts` list is
  public; public `get` for non-hidden posts; R2 audio is public). The UI now
  never asks visitors to sign in to browse, search or play.

## Features

1. **Upload Studio** (`components/upload/UploadStudio.jsx`) — select or drag &
   drop many songs; Songs/Singles or Album/EP mode; per-song + overall progress;
   cancel (in-flight or queued), retry; edit title/artist/artwork/category/genre/
   release date/description/tags before publishing; reorder tracks; publish one
   song or all; ownership declaration (stored as `rightsConfirmed`,
   `rightsStatement`, `rightsConfirmedAt`). Two uploads at a time (gentle on old
   phones). Files upload only when published, and partial uploads are deleted
   via the Worker's existing DELETE if publishing fails or is canceled.
2. **Mandatory artist** — title (2–80 chars, as the rules require) and artist are
   validated before anything uploads. Placeholder names like "Unknown Artist" are
   refused, and nothing is ever auto-published under one. One artist applies to
   all songs, and individual songs can override it.
3. **Formats** — MP3, WAV, M4A, AAC, FLAC, OGG, WebM. If the OS reports an empty
   MIME type (common for FLAC/M4A on Windows) it's inferred from the extension so
   the Worker accepts it. If this browser can't decode a format, the creator is
   warned but can still upload.
4. **Limits** — 50 MB audio / 5 MB artwork, which are the Worker's and
   `storage.rules`' existing limits. **The old 8-minute frontend-only duration
   cap was removed** (it wasn't an infrastructure limit).
5. **Artist pages** `/#/artist/<name>`, **album pages** `/#/album/<id>`,
   **playlist pages** `/#/playlist/<uid>/<id>`, **Library** `/#/library`,
   **Settings** `/#/settings`. All are public, shareable, and work for guests.
   Artist names are clickable on cards, player, rows, albums and search.
6. **Profiles** — artist name, longer biography (500 chars), albums grid,
   songs, public playlists, share button.
7. **Player** — playback starts inside the tap (needed by iOS and older Android);
   buffering indicators; error messages; automatic recovery (retries with
   back-off, resumes the same position, waits for the connection to come back,
   reloads a stalled stream, skips a broken song if you were playing a queue);
   shuffle; repeat off/all/one; auto-advance; previous restarts the song if more
   than 3 s in; queue sheet (jump/remove/clear, play next, add to queue); Media
   Session lock-screen controls; volume remembered. Re-renders are throttled to
   about once per second.
8. **LOW-DATA MODE** (Settings, saved on the device; on by default when the
   browser sends Save-Data) — no list artwork, no web fonts, no decorative
   animation or background gradients, no audio preloading until play, smaller
   search/discover queries (skips the 11 per-category queries). Audio streaming
   is unchanged.
9. **Older devices** — build targets Chrome/Edge 80, Safari 13.1, Firefox 78
   (verified: every chunk parses as ES2020); fallbacks for `aspect-ratio` and
   `inset`; expensive `backdrop-filter` blurs removed; render-blocking font
   `@import` replaced with a non-blocking link; external avatar images replaced
   by local initials; native lazy-loading of artwork; admin/studio/secondary
   pages lazy-loaded.
10. **PWA** — the service worker **no longer caches audio**. The old rule cached
    Firebase Storage audio as CacheFirst, which broke seeking and filled storage.
    Only artwork is cached now (60 entries, 14 days, purged when storage runs
    low), plus the app shell. Cache prefix bumped to `v8` so the old audio cache
    is deleted. Offline fallback moved to Workbox `setCatchHandler`, which fixes a
    duplicate fetch handler. The manifest's "Upload" shortcut (`?action=upload`)
    now works.
11. **Fixes found during testing** — share links dropped the `/shadowvoltix/`
    base path; on cards without artwork the play button sat underneath the
    placeholder icon, so tapping it opened the song page instead of playing;
    hidden-post links spun forever for guests; the waveform re-randomised every
    render.

### Auto-refresh after uploads and deletes
- **Home feed is live**: it uses a Firestore listener on the same query and index as before, and "load more" just raises the limit. Songs anyone uploads show up, and songs anyone deletes or hides disappear, with no reload.
- **Same-app changes are announced instantly** (`src/utils/catalogEvents.js`): publishing in Upload Studio, deleting from a card, the player page or the Admin panel, and hiding or restoring in Admin all fire an event. A `BroadcastChannel` passes it to other open tabs. Discover, Profile, Artist, Album and Playlist pages refetch quietly, and the player removes deleted songs from the queue (it stops if the song playing is deleted).
- Pages other than Home also refetch when you return to them after more than a minute away, which picks up other people's changes.
- No Firebase or Cloudflare changes: it is all client-side reads of existing collections.

### "The Reaper Edition" visual redesign
A visual-only redesign layered on top of the existing app. All playback, upload, auth and data logic is unchanged.

- **Theme layer** (`src/styles/reaper.css`, loaded after `global.css`): deep black and midnight-blue tokens, electric-blue edges and glows, and restyled buttons, inputs, chips, modals, cards, top bar, mini-player, full player, Upload Studio and settings.
- **Storm backdrop** (`src/components/theme/StormBackdrop.jsx`) in five layers: gradient, storm clouds and mist, the hooded Reaper, rain, and lightning. The Reaper (`ReaperFigure.jsx`) is an original inline SVG (no image download) placed behind content under a dark veil, centred and dimmer on phones. Only `transform`/`opacity` are animated. There is no JS animation loop, video, blur filter or backdrop-filter. It is fixed, `pointer-events: none` and `z-index: -1` inside `#root`, so it can never cover or block controls.
- **Atmosphere setting** (Settings): Auto / Full / Lite / Still / Off. Auto picks Lite or Still on devices with few cores or little memory. Low-Data Mode, Reduce animations and the system *prefers-reduced-motion* setting always force a still frame. Lightning is two quick flickers every 15 s (Full) or 24 s (Lite).
- **Navigation:** custom line icons (`NavIcons.jsx`) with a brand mark. A desktop side rail (≥1024 px) lists Home, Discover, Music Library, Albums, Artists, Playlists, Upload Studio, Favorites, Profile/Sign in and Settings (plus Owner Admin for the owner). On phones the bottom bar keeps the 5 most-used destinations, and a ☰ menu drawer lists everything.
- **New pages:** `/albums`, `/artists`, `/favorites`, and `/playlists` (the Library, scrolled to playlists). Albums and artists come from the cached recent-catalog query; there is no new collection.
- **Favorites (☆):** signed-in users' favorites are stored as a reserved, private `__favorites` entry in the existing `playlists` array on their own users doc (already allowed by the rules). Guests' favorites are stored on the device and merged into the account on first sign-in.
- **Recently played:** device-only (localStorage), recorded when a track starts.
- **Home dashboard:** compact hero (under 300 px tall on desktop), a Featured spotlight, Recently played, Trending, Recently released, Featured artists, New albums and auto-generated "Mixes for you" (Fresh Drops, Most Loved, genre mixes), with the live "All sounds" feed below. It uses two reads on existing indexes; one is the cached recent pool shared with search.
- **Cards:** new song/album/artist/mix tiles. The play button is always visible on touch screens and appears on hover with a mouse. The feed card is now horizontal (artwork left), so artwork stays clear without giant placeholders.
- **Player:** two-column layout on desktop, glowing progress, a favorite button, and an electric visualizer. The visualizer is CSS-only because Web Audio analysis would mute cross-origin audio files that lack CORS headers.
- **Older devices:** fallbacks for `inset`, `aspect-ratio`, `conic-gradient` and `background-clip: text`. The build target is unchanged.

## Testing performed

The tests used Playwright (Chromium) against the Firebase **Auth + Firestore
emulators** running the project's **unmodified `firestore.rules`**. The Worker
was mocked by intercepting its URL and serving the files from a local server
that supports Range requests. A test-only Vite config (outside the repo) aliased
the Firebase module to the emulator. The production build was also tested as a
guest against the real Firestore, read-only.

* Guest: 24/24 — browse, play full songs, pause/resume, volume, shuffle, repeat,
  next, broken-file error handling, hidden-post protection, search, sign-in
  prompts only for upload/save, Low-Data Mode.
* Creator: 38/38 — sign-up, multi-file select, invalid/oversize rejection,
  artist validation ("Unknown Artist" refused), per-song artist override, FLAC
  upload, album with artwork/date/genre, filename track ordering, reorder,
  cancel + retry, overall progress, album/artist/profile pages, playlists (also
  opened and played by a guest), deleting an album track keeps the shared cover.
* Misc: 13 checks; 12 passed. Covers existing-account login, comments,
  notifications, admin dashboard (owner), non-owner kept out of `/admin`, and no
  horizontal overflow at 320/360/414/768 px on 8 pages. The one failure is the
  pre-existing like-count limitation below.
* Production build: 8/8. Real-Firestore guest load, service worker registered
  and controlling the page, no audio caches, app shell opens offline.

Not testable here: real iOS/Safari or old Android hardware (only Chromium was
available, so older browsers were covered by syntax-level checks and CSS
fallbacks); real Cloudflare Worker/R2 uploads (the Worker's host isn't reachable
from the test environment; the client calls it exactly as before).

## Known limitations (would require Firebase/Cloudflare changes — not made)

* **Like counts from other users (pre-existing).** The existing rules only let
  the post owner or an admin update an `audioPosts` doc, so another user's
  `likeCount` increment (and `playCount`) is denied. The like record itself is
  saved. Fixing it needs a rules change or a Cloud Function.
* **"Unlisted" playlists aren't secret.** `users` docs are publicly readable, so
  unlisted playlists are only hidden from the UI. The app says so.
* **Upload authorization** is still the existing model: any signed-in, non-
  disabled account can publish (Firestore rules enforce this). The Worker itself
  doesn't verify identity (`X-User-Id` is unauthenticated). That's unchanged and
  would need a Worker change to harden.
* **Album artwork orphaning.** The shared album cover is deliberately not deleted
  when one track is deleted. Deleting every track leaves the cover file in R2.
* **Search** is client-side over a bounded candidate set (Firestore has no
  full-text search). Very old songs that don't match a title prefix or an exact
  artist name may not appear.
* Older posts without `artistName` show the uploader's name as the artist, and
  link to their profile.
* Browsers without ES-module support (pre-2018) are not supported. Supporting
  them would require `@vitejs/plugin-legacy` (a new dependency that adds bundle
  weight).
