// The original single-file UploadModal has been superseded by the multi-song
// Upload Studio (components/upload/UploadStudio.jsx). Uploading one song is
// simply the studio with one file, so all the original behaviour — R2 upload
// via the existing Worker, cover art, category, tags, description, Firestore
// audioPosts document, audioCount increment — is preserved there.
//
// This wrapper keeps the old import path working and lazy-loads the studio so
// listeners who never upload don't download its code.
import { lazy, Suspense } from 'react'

const UploadStudio = lazy(() => import('../upload/UploadStudio'))

export default function UploadModal({ onClose }) {
  return (
    <Suspense fallback={<div className="modal-overlay center"><div className="spinner" /></div>}>
      <UploadStudio onClose={onClose} />
    </Suspense>
  )
}
