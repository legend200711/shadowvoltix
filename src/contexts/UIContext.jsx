import { createContext, useContext, useMemo, useState } from 'react'

// App-wide sheets/modals (sign-in prompt, settings).
// Actions and state live in separate contexts so that components which only
// OPEN a sheet never re-render when one opens or closes.

const UIActionsContext = createContext(null)
const UIStateContext = createContext(null)

export function UIProvider({ children }) {
  const [auth, setAuth] = useState(null) // { message, mode, next } | null
  const [settingsOpen, setSettingsOpen] = useState(false)

  const actions = useMemo(() => ({
    /** options: { mode: 'signin' | 'signup', next: path to open after signing in } */
    openAuth: (message = '', options = {}) => setAuth({
      message,
      mode: options.mode === 'signup' ? 'signup' : 'signin',
      next: typeof options.next === 'string' ? options.next : '',
    }),
    closeAuth: () => setAuth(null),
    openSettings: () => setSettingsOpen(true),
    closeSettings: () => setSettingsOpen(false),
  }), [])

  const state = useMemo(() => ({ auth, settingsOpen }), [auth, settingsOpen])

  return (
    <UIActionsContext.Provider value={actions}>
      <UIStateContext.Provider value={state}>{children}</UIStateContext.Provider>
    </UIActionsContext.Provider>
  )
}

const NOOP_ACTIONS = {
  openAuth: () => {}, closeAuth: () => {}, openSettings: () => {}, closeSettings: () => {},
}

export function useUI() {
  return useContext(UIActionsContext) || NOOP_ACTIONS
}

export function useUIState() {
  return useContext(UIStateContext) || { auth: null, settingsOpen: false }
}
