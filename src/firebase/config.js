import { initializeApp } from 'firebase/app'
import { getAuth } from 'firebase/auth'
import { getFirestore } from 'firebase/firestore'
import { getStorage } from 'firebase/storage'

const firebaseConfig = {
  apiKey:            import.meta.env.VITE_FIREBASE_API_KEY            || "AIzaSyDQ7D1AHI42YxkfSde0PIfXO-fA4wU6e7k",
  authDomain:        import.meta.env.VITE_FIREBASE_AUTH_DOMAIN        || "tsssssssssssssss-6f760.firebaseapp.com",
  projectId:         import.meta.env.VITE_FIREBASE_PROJECT_ID         || "tsssssssssssssss-6f760",
  storageBucket:     import.meta.env.VITE_FIREBASE_STORAGE_BUCKET     || "tsssssssssssssss-6f760.firebasestorage.app",
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || "820341961454",
  appId:             import.meta.env.VITE_FIREBASE_APP_ID             || "1:820341961454:web:be70193dcb5816acce39ff"
}

const app = initializeApp(firebaseConfig)

export const auth = getAuth(app)
export const db = getFirestore(app)
export const storage = getStorage(app)
export default app
