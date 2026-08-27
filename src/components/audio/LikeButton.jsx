import { useState } from 'react'
import {
  doc, updateDoc, increment, setDoc, deleteDoc, getDoc,
  addDoc, collection, serverTimestamp
} from 'firebase/firestore'
import { db } from '../../firebase/config'
import { useAuth } from '../../contexts/AuthContext'
import { useToast } from '../../contexts/ToastContext'
import { Heart } from 'lucide-react'

export default function LikeButton({ audioId, likeCount = 0, size = 'sm', postOwnerId, postTitle }) {
  const { user } = useAuth()
  const toast = useToast()
  const [liked, setLiked] = useState(false)
  const [count, setCount] = useState(likeCount)
  const [loading, setLoading] = useState(false)
  const [initialized, setInitialized] = useState(false)

  // Check if user has liked (lazy on first interaction)
  async function checkLiked() {
    if (!user || initialized) return
    setInitialized(true)
    const ref = doc(db, 'audioPosts', audioId, 'likes', user.uid)
    const snap = await getDoc(ref)
    setLiked(snap.exists())
  }

  async function handleLike(e) {
    e.stopPropagation()
    if (!user) { toast.info('Please sign in to like audio.'); return }
    if (loading) return
    setLoading(true)
    try {
      const likeRef = doc(db, 'audioPosts', audioId, 'likes', user.uid)
      const postRef = doc(db, 'audioPosts', audioId)
      const snap = await getDoc(likeRef)
      if (snap.exists()) {
        await deleteDoc(likeRef)
        await updateDoc(postRef, { likeCount: increment(-1) })
        // Decrement likesReceived on post owner
        if (postOwnerId && postOwnerId !== user.uid) {
          updateDoc(doc(db, 'users', postOwnerId), { likesReceived: increment(-1) }).catch(() => {})
        }
        setLiked(false)
        setCount(c => Math.max(0, c - 1))
      } else {
        await setDoc(likeRef, { uid: user.uid, likedAt: new Date() })
        await updateDoc(postRef, { likeCount: increment(1) })
        // Increment likesReceived on post owner and notify them
        if (postOwnerId && postOwnerId !== user.uid) {
          updateDoc(doc(db, 'users', postOwnerId), { likesReceived: increment(1) }).catch(() => {})
          addDoc(collection(db, 'notifications'), {
            recipientUid: postOwnerId,
            type: 'like',
            fromUid: user.uid,
            fromName: user.displayName || 'Someone',
            message: 'liked your sound',
            audioId,
            audioTitle: postTitle || '',
            read: false,
            createdAt: serverTimestamp()
          }).catch(() => {})
        }
        setLiked(true)
        setCount(c => c + 1)
      }
    } catch {
      toast.error('Could not update like. Try again.')
    } finally {
      setLoading(false)
    }
  }

  const iconSize = size === 'sm' ? 15 : 18

  return (
    <button
      className="btn"
      style={{
        display: 'inline-flex', alignItems: 'center', gap: '0.3rem',
        color: liked ? 'var(--danger)' : 'var(--text-secondary)',
        fontSize: size === 'sm' ? '0.78rem' : '0.85rem',
        padding: '0.3rem 0.5rem',
      }}
      onClick={handleLike}
      onMouseEnter={checkLiked}
      disabled={loading}
      aria-label={liked ? 'Unlike' : 'Like'}
    >
      <Heart size={iconSize} fill={liked ? 'currentColor' : 'none'} />
      {count > 0 && <span>{count}</span>}
    </button>
  )
}
