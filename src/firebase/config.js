import { initializeApp } from 'firebase/app'
import {
  getAuth,
  initializeAuth,
  browserLocalPersistence,
  browserSessionPersistence,
  indexedDBLocalPersistence,
} from 'firebase/auth'
import { getFirestore } from 'firebase/firestore'
import { getStorage } from 'firebase/storage'

const firebaseConfig = {
  apiKey:            import.meta.env.VITE_FIREBASE_API_KEY             || "AIzaSyB2M8sgU__2s0oVa5y4-s1S294aP5CBdeQ",
  authDomain:        import.meta.env.VITE_FIREBASE_AUTH_DOMAIN         || "remix-studio-4bf8a.firebaseapp.com",
  databaseURL:       import.meta.env.VITE_FIREBASE_DATABASE_URL        || "https://remix-studio-4bf8a-default-rtdb.firebaseio.com",
  projectId:         import.meta.env.VITE_FIREBASE_PROJECT_ID          || "remix-studio-4bf8a",
  storageBucket:     import.meta.env.VITE_FIREBASE_STORAGE_BUCKET      || "remix-studio-4bf8a.firebasestorage.app",
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || "220851113113",
  appId:             import.meta.env.VITE_FIREBASE_APP_ID              || "1:220851113113:web:bb3cd4e44f478d3925fc08",
  measurementId:     import.meta.env.VITE_FIREBASE_MEASUREMENT_ID      || "G-GM0JCC3BGW"
}

const app = initializeApp(firebaseConfig)

// Explicitly set persistence to the broadest-compatible ordered fallback:
//   1. indexedDBLocalPersistence — preferred (survives close+reopen)
//   2. browserLocalPersistence   — localStorage fallback
//   3. browserSessionPersistence — last resort (iOS private / WebView)
// This prevents silent auth failures on iOS Safari private browsing,
// Android WebViews, and in-app browsers that block indexedDB or localStorage.
let auth
try {
  auth = initializeAuth(app, {
    persistence: [
      indexedDBLocalPersistence,
      browserLocalPersistence,
      browserSessionPersistence,
    ],
  })
} catch (e) {
  // initializeAuth throws if called twice (e.g. HMR in dev).
  // Fall back to getAuth() which returns the already-initialised instance.
  auth = getAuth(app)
}

export { auth }
export const db = getFirestore(app)
export const storage = getStorage(app)
export default app
