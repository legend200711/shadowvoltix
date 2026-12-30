import { createContext, useContext, useMemo, useState } from 'react'

// App-wide sheets/modals (sign-in prompt, add-to-playlist, queue, settings).
// Actions and state live in separate contexts so that components which only
// OPEN a sheet never re-render when one opens or closes.

const UIActionsContext = createContext(null)
const UIStateContext = createContext(null)

export function UIProvider({ children }) {
  const [auth, setAuth] = useState(null)               // { message } | null
  const [playlistTracks, setPlaylistTracks] = useState(null) // track[] | null
  const [queueOpen, setQueueOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)

  const actions = useMemo(() => ({
    openAuth: (message = '') => setAuth({ message }),
    closeAuth: () => setAuth(null),
    openAddToPlaylist: tracks => setPlaylistTracks((Array.isArray(tracks) ? tracks : [tracks]).filter(Boolean)),
    closeAddToPlaylist: () => setPlaylistTracks(null),
    openQueue: () => setQueueOpen(true),
    closeQueue: () => setQueueOpen(false),
    openSettings: () => setSettingsOpen(true),
    closeSettings: () => setSettingsOpen(false),
  }), [])

  const state = useMemo(() => ({ auth, playlistTracks, queueOpen, settingsOpen }), [auth, playlistTracks, queueOpen, settingsOpen])

  return (
    <UIActionsContext.Provider value={actions}>
      <UIStateContext.Provider value={state}>{children}</UIStateContext.Provider>
    </UIActionsContext.Provider>
  )
}

const NOOP_ACTIONS = {
  openAuth: () => {}, closeAuth: () => {}, openAddToPlaylist: () => {}, closeAddToPlaylist: () => {},
  openQueue: () => {}, closeQueue: () => {}, openSettings: () => {}, closeSettings: () => {},
}

export function useUI() {
  return useContext(UIActionsContext) || NOOP_ACTIONS
}

export function useUIState() {
  return useContext(UIStateContext) || { auth: null, playlistTracks: null, queueOpen: false, settingsOpen: false }
}
