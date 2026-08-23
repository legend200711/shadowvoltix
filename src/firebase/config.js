import { initializeApp } from 'firebase/app'
import { getAuth } from 'firebase/auth'
import { getFirestore } from 'firebase/firestore'
import { getStorage } from 'firebase/storage'

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || "AIzaSyAxCBR7bfMvlA0D2V8Dk3Q89hwIUpRGNi8",
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || "shadow-e90d1.firebaseapp.com",
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || "shadow-e90d1",
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || "shadow-e90d1.firebasestorage.app",
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || "380480691787",
  appId: import.meta.env.VITE_FIREBASE_APP_ID || "1:380480691787:web:8307b7b20e80326418f7ce"
}

const app = initializeApp(firebaseConfig)

export const auth = getAuth(app)
export const db = getFirestore(app)
export const storage = getStorage(app)
export default app
