import { useEffect, useRef } from 'react'
import { Play, Mic2, LogIn } from 'lucide-react'
import { useRadio, useRadioActions } from '../../contexts/RadioContext'
import { useUI } from '../../contexts/UIContext'
import { safeStorage } from '../../utils/storage'

export const WELCOME_KEY = 'sv_welcome_v1'

export function welcomeSeen() {
  return !!safeStorage.get(WELCOME_KEY)
}

/**
 * First-visit choice: listen right away without an account, or create an
 * account to submit music. "Just listen" is also the tap that browsers need
 * before they allow sound.
 */
export default function WelcomeGate({ onDone }) {
  const { station } = useRadio()
  const { powerOn } = useRadioActions()
  const { openAuth } = useUI()
  const listenRef = useRef(null)

  useEffect(() => {
    try { if (listenRef.current) listenRef.current.focus() } catch { /* ignore */ }
    const onKey = e => { if (e.key === 'Escape') done('dismissed') }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function done(choice) {
    safeStorage.set(WELCOME_KEY, choice)
    onDone()
  }

  const name = station ? station.name : 'ShadowVoltix FM'
  const freq = station ? station.freq : '88.7'

  return (
    <div className="welcome" role="dialog" aria-modal="true" aria-labelledby="welcome-title">
      <div className="welcome__card">
        <p className="welcome__freq" aria-hidden="true">FM {freq}</p>
        <h1 className="welcome__title" id="welcome-title">{name}</h1>
        <p className="welcome__lead">Independent music radio. Every song is picked by the station — tune in live, no account needed.</p>

        <button
          ref={listenRef}
          type="button"
          className="btn btn-primary welcome__listen"
          onClick={() => { done('listen'); powerOn() }}
          data-radio-control
        >
          <Play size={18} aria-hidden="true" /> Just listen
        </button>

        <div className="welcome__divider"><span>or</span></div>

        <button
          type="button"
          className="btn btn-secondary welcome__account"
          onClick={() => {
            done('account')
            openAuth('Create an account to submit your music. Listening never needs one.', { mode: 'signup', next: '/submit' })
          }}
        >
          <Mic2 size={16} aria-hidden="true" /> Create an account to submit music
        </button>
        <button
          type="button"
          className="link-btn welcome__signin"
          onClick={() => { done('account'); openAuth('', { mode: 'signin' }) }}
        >
          <LogIn size={14} aria-hidden="true" /> I already have an account
        </button>
      </div>
    </div>
  )
}
