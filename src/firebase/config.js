import { initializeApp } from 'firebase/app'
import { getAuth } from 'firebase/auth'
import { getFirestore } from 'firebase/firestore'
import { getStorage } from 'firebase/storage'

const firebaseConfig = {
  apiKey:            import.meta.env.VITE_FIREBASE_API_KEY            || "AIzaSyB2M8sgU__2s0oVa5y4-s1S294aP5CBdeQ",
  authDomain:        import.meta.env.VITE_FIREBASE_AUTH_DOMAIN        || "remix-studio-4bf8a.firebaseapp.com",
  databaseURL:       "https://remix-studio-4bf8a-default-rtdb.firebaseio.com",
  projectId:         import.meta.env.VITE_FIREBASE_PROJECT_ID         || "remix-studio-4bf8a",
  storageBucket:     import.meta.env.VITE_FIREBASE_STORAGE_BUCKET     || "remix-studio-4bf8a.firebasestorage.app",
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || "220851113113",
  appId:             import.meta.env.VITE_FIREBASE_APP_ID             || "1:220851113113:web:bb3cd4e44f478d3925fc08",
  measurementId:     "G-GM0JCC3BGW"
}

const app = initializeApp(firebaseConfig)

export const auth = getAuth(app)
export const db = getFirestore(app)
export const storage = getStorage(app)
export default app
