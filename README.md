# ShadowVoltix FM

> Independent music radio. Every song is picked by the station.

A live internet radio station with a 90s hi-fi receiver on the Reaper Edition's stormy night backdrop, built with React, Vite, Firebase and PWA support. Anyone can tune in without an account; artists create an account to submit music, and only the owner/admin decides what goes on air.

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
  radio/           schedule.js (live schedule maths), clock.js (clock sync),
                   station.js (station document), stationAdmin.js (approve/decline)
  contexts/        RadioContext (the tuner), AuthContext, SettingsContext, UIContext,
                   StudioContext, NotificationsContext, ToastContext
  components/
    radio/         Receiver, ProgramGuide, WelcomeGate, OnAirBar, MySubmissions
    admin/         RadioAdmin (review queue, on-air list, station settings)
    auth/          AuthModal
    layout/        TopBar, GlobalSheets
    profile/       EditProfileModal
    settings/      SettingsSheet
    theme/         StormBackdrop, ReaperFigure, NavIcons (brand mark)
    ui/            ConfirmModal, InstallModal, UpdateBanner, DiagPanel
  studio/          upload engine used by the Submit page
  pages/           RadioPage, StudioPage (Submit music), AdminPage
  styles/          global.css, reaper.css (Reaper Edition theme layer)
```

---

## Features

| Feature | Status |
|---------|--------|
| Live radio: every listener hears the same song at the same moment | ✅ |
| Plays by itself when the site opens (setting: "Play when the site opens") | ✅ |
| Welcome choice on first visit: just listen, or create an account to submit | ✅ |
| Listening without an account | ✅ |
| 90s hi-fi receiver: glowing display, tuning dial, VU meters, power, volume | ✅ |
| Reaper Edition backdrop (storm, rain, lightning, hooded Reaper) with an Atmosphere setting: Auto / Full / Lite / Still / Off | ✅ |
| Program guide: on air now, up next, just played | ✅ |
| Lock-screen / headset controls (Media Session) | ✅ |
| Submit music: several songs or a whole album at once, mandatory artist name | ✅ |
| Admin-only approval: approve, decline, take off air, put back on air | ✅ |
| Station name, frequency, in-order or shuffle play | ✅ |
| Artists see each submission's status and the station's messages | ✅ |
| Low-Data Mode and lite mode for older phones | ✅ |
| Installable app (PWA) with offline start screen | ✅ |
| Reports, user management and moderation log in the admin center | ✅ |

---

## How the station works

- **Live without a streaming server.** The schedule is worked out in each listener's browser from the approved song list and a shared start time, so everyone hears the same song at the same moment (within about 1-2 seconds). Each browser checks its clock against the server's clock.
- **The station is one Firestore document**, `appConfig/radio`, which the existing rules already let anyone read and only the admin write. No rules, indexes, Firebase settings or Cloudflare settings were changed for the radio.
- **Submissions** are saved as hidden posts with `radioReview: 'pending'`, so they are not public until approved. Approving adds the song to the station and makes the post visible; declining keeps it hidden. The artist gets a notification either way.
- **Changes never interrupt listeners:** approving, removing or reordering songs, or switching shuffle, keeps the song that is playing.
- **The radio switches itself on when the site opens.** Where the browser allows sound straight away (for example Chrome for regular listeners, or the installed app), it plays with no tap. Browsers that hold sound back until the visitor interacts (most first visits, iPhones) get the first tap, click or key press anywhere: the display says "Tap anywhere to tune in" and nothing downloads while it waits. No website can play sound before that first interaction where the browser forbids it.
- **It stays polite:** POWER off (or "Not now") is remembered in that tab until it is closed; only one open tab plays at a time; with Low-Data Mode it waits for POWER; and Settings → "Play when the site opens" turns it off on that device.

### Known limitations

- The upload Worker accepts uploads and deletes without checking who is signed in (unchanged existing setup), so a file could be replaced at its address.
- The existing Firestore rule `audioPosts: allow list: if true` lets anyone with the Firebase SDK list hidden posts, including pending submissions. Opening one directly is refused.
- The station document can hold roughly 2,500 songs (Firestore's 1 MB document limit).
- Artists can't change the station, so if one deletes a song that is on air it stays on the list. When it comes up, listeners hear a few seconds of silence, then the radio moves on and rejoins the live schedule (part of the next song may play twice). The admin panel warns about such songs as soon as it opens; one click removes them.
- Sync depends on each device's network; listeners can be up to about 2 seconds apart.

---

## Important Security Notes

- **Admin role is set via Firebase Custom Claims** — not stored in localStorage, not hardcoded in JS
- **Firestore rules** independently enforce all authorization
- **Storage rules** enforce MIME types and file sizes server-side
- **Never commit** `.env` or `serviceAccountKey.json` to version control
- Audio upload progress tracking prevents double-submissions

---

## Content Policy

Artists must confirm they own or have permission for the music before submitting (stored on each song). Users are responsible for the music they submit. Nothing plays on the station until the owner approves it, and the owner can take any song off the air at any time. The platform does not automatically verify copyright status of submissions.
