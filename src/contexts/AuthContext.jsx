import { createContext, useContext, useState, useEffect } from 'react'
import {
  onAuthStateChanged, signOut as fbSignOut,
  createUserWithEmailAndPassword, signInWithEmailAndPassword,
  sendPasswordResetEmail, sendEmailVerification, deleteUser,
  GoogleAuthProvider, signInWithPopup, updateProfile
} from 'firebase/auth'
import { doc, setDoc, getDoc, serverTimestamp } from 'firebase/firestore'
import { auth, db } from '../firebase/config'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [profile, setProfile] = useState(null)
  const [isOwner, setIsOwner] = useState(false)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      if (firebaseUser) {
        setUser(firebaseUser)
        // Check custom claims for owner role
        const idTokenResult = await firebaseUser.getIdTokenResult()
        setIsOwner(!!idTokenResult.claims.owner)
        // Load/create profile doc
        await loadOrCreateProfile(firebaseUser)
      } else {
        setUser(null)
        setProfile(null)
        setIsOwner(false)
      }
      setLoading(false)
    })
    return unsub
  }, [])

  async function loadOrCreateProfile(firebaseUser) {
    const ref = doc(db, 'users', firebaseUser.uid)
    const snap = await getDoc(ref)
    if (!snap.exists()) {
      const newProfile = {
        uid: firebaseUser.uid,
        displayName: firebaseUser.displayName || 'Anonymous',
        photoURL: firebaseUser.photoURL || null,
        bio: '',
        joinedAt: serverTimestamp(),
        audioCount: 0,
        likesReceived: 0,
        disabled: false
      }
      await setDoc(ref, newProfile)
      setProfile(newProfile)
    } else {
      setProfile(snap.data())
    }
  }

  async function signUpEmail(email, password, displayName) {
    const cred = await createUserWithEmailAndPassword(auth, email, password)
    await updateProfile(cred.user, { displayName })
    await sendEmailVerification(cred.user)
    await loadOrCreateProfile(cred.user)
    return cred.user
  }

  async function signInEmail(email, password) {
    return signInWithEmailAndPassword(auth, email, password)
  }

  async function signInGoogle() {
    const provider = new GoogleAuthProvider()
    const cred = await signInWithPopup(auth, provider)
    await loadOrCreateProfile(cred.user)
    return cred.user
  }

  async function signOut() {
    await fbSignOut(auth)
  }

  async function resetPassword(email) {
    await sendPasswordResetEmail(auth, email)
  }

  async function deleteAccount() {
    if (user) await deleteUser(user)
  }

  async function refreshProfile() {
    if (user) await loadOrCreateProfile(user)
  }

  return (
    <AuthContext.Provider value={{
      user, profile, isOwner, loading,
      signUpEmail, signInEmail, signInGoogle,
      signOut, resetPassword, deleteAccount, refreshProfile
    }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
