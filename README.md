# ShadowVoltix Audio

> Music. Sounds. Chaos. Creativity.

A fully mobile-first audio-sharing community platform built with React, Vite, Firebase, and PWA support. Features a futuristic DJ interface, audio upload/playback, likes, comments, reports, and an admin control center.

---

## Quick Start

### 1. Create Firebase Project

1. Go to [Firebase Console](https://console.firebase.google.com)
2. Create a new project (e.g., `shadow-nexus-dj`)
3. Enable these services:
   - **Authentication** → Sign-in methods: **Google** + **Email/Password**
   - **Firestore Database** → Start in production mode
   - **Storage** → Start in production mode

### 2. Configure Environment

```bash
cp .env.example .env
```

Edit `.env` with your Firebase project credentials:

```env
VITE_FIREBASE_API_KEY=your_api_key
VITE_FIREBASE_AUTH_DOMAIN=your_project.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=your_project_id
VITE_FIREBASE_STORAGE_BUCKET=your_project.appspot.com
VITE_FIREBASE_MESSAGING_SENDER_ID=your_sender_id
VITE_FIREBASE_APP_ID=your_app_id
VITE_OWNER_UID=your_firebase_uid_here
```

### 3. Install and Run

```bash
npm install
npm run dev
```

Open [http://localhost:5173](http://localhost:5173)

---

## Deploy Firebase Security Rules

```bash
npm install -g firebase-tools
firebase login
firebase use --add   # select your project
firebase deploy --only firestore:rules,firestore:indexes,storage
```

---

## Set Owner/Admin Claim

The admin dashboard is protected by a **Firebase Custom Claim** (`owner: true`).

You must set this server-side using Firebase Admin SDK. Example script:

```js
// scripts/set-admin.js — run with Node.js in a secure environment
const admin = require('firebase-admin')
const serviceAccount = require('./serviceAccountKey.json') // NEVER commit this

admin.initializeApp({ credential: admin.credential.cert(serviceAccount) })

const UID = 'YOUR_FIREBASE_UID'   // Replace with your actual UID
admin.auth().setCustomUserClaims(UID, { owner: true })
  .then(() => console.log('Admin claim set for', UID))
  .catch(console.error)
```

**How to find your UID:** Sign in to the app → Firebase Console → Authentication → Users → copy your UID.

> ⚠️ Never put your serviceAccountKey.json in the frontend. This script runs in your secure backend only.

---

## Build for Production

```bash
npm run build        # outputs to dist/
npm run preview      # preview production build locally
```

Deploy the `dist/` folder to Firebase Hosting, Vercel, Netlify, or any static host.

---

## Deploy to Firebase Hosting

```bash
firebase deploy --only hosting
```

---

## PWA / Android APK

This app is built as a PWA. To install on Android:
- Open the site in Chrome
- Tap "Add to home screen"

To package as an APK (optional, advanced):
```bash
npm install -g @capacitor/cli
npx cap init "ShadowVoltix Audio" com.shadownexus.dj
npx cap add android
npx cap copy
npx cap open android
# Build from Android Studio
```

---

## Project Structure

```
src/
  components/
    audio/         AudioCard, AudioEngine, MiniPlayer, LikeButton, CommentsSection, UploadModal,
                   TrackRow, TrackMenu, QueueSheet, AddToPlaylistModal
    auth/          AuthModal
    layout/        TopBar, SideNav, NavDrawer, GlobalModals
    profile/       EditProfileModal
    upload/        UploadStudio
    ui/            ReportModal, Avatar, CoverArt, ArtistLink, …
  contexts/        AuthContext, PlayerContext, ToastContext, SettingsContext
  firebase/        config.js
  pages/           HomePage, DiscoverPage, PlayerPage, ProfilePage, NotificationsPage, AdminPage,
                   ArtistPage, AlbumPage, PlaylistPage, LibraryPage, SettingsPage
  utils/           catalog, playlists, tracks, audioFiles, sanitize, r2Upload, deleteAudioPost
  styles/          global.css
```

---

## Features

See [UPGRADE_NOTES.md](UPGRADE_NOTES.md) for the platform upgrade: what changed, how it fits the existing Firebase/Cloudflare setup (unchanged), testing, and known limitations.

| Feature | Status |
|---------|--------|
| Google + Email auth | ✅ |
| Multi-song / album Upload Studio (MP3/WAV/M4A/AAC/FLAC/OGG/WebM, 50 MB per song, no length cap) | ✅ |
| Required artist name on every song | ✅ |
| Artist pages, album pages, playlists | ✅ |
| Guest listening — no account needed to browse, search or play | ✅ |
| Shuffle / repeat / queue / buffering + error recovery / lock-screen controls | ✅ |
| LOW-DATA MODE + reduced animations (Settings) | ✅ |
| "Reaper Edition" storm theme (rain, lightning, hooded Reaper) with Atmosphere setting: Full / Lite / Still / Off | ✅ |
| Desktop side rail + mobile menu: Albums, Artists, Playlists, Favorites, Music Library | ✅ |
| Home dashboard: featured, trending, recently released / played, artists, albums, mixes | ✅ |
| Favorites (account or device) + Recently played (device) | ✅ |
| Custom DJ Player | ✅ |
| Mini player bar | ✅ |
| Like/unlike | ✅ |
| Comments | ✅ |
| Report system | ✅ |
| Admin control center | ✅ |
| Firebase security rules | ✅ |
| PWA manifest | ✅ |
| Pagination / lazy loading | ✅ |
| Mobile-first design | ✅ |
| Notifications | ✅ |
| Discover / search | ✅ |
| Moderation audit log | ✅ |

---

## Important Security Notes

- **Admin role is set via Firebase Custom Claims** — not stored in localStorage, not hardcoded in JS
- **Firestore rules** independently enforce all authorization
- **Storage rules** enforce MIME types and file sizes server-side
- **Never commit** `.env` or `serviceAccountKey.json` to version control
- Audio upload progress tracking prevents double-submissions

---

## Content Policy

Creators must confirm an ownership/permission declaration before publishing (stored on each song). Users are responsible for content they upload. Inappropriate, harassing, or unauthorized material can be reported and will be reviewed by the site owner. The platform does not automatically verify copyright status of uploads.
