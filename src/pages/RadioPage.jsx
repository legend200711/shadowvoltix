import { useEffect, useState } from 'react'
import Receiver from '../components/radio/Receiver'
import ProgramGuide from '../components/radio/ProgramGuide'
import WelcomeGate, { welcomeSeen } from '../components/radio/WelcomeGate'
import { useRadio } from '../contexts/RadioContext'
import { useAuth } from '../contexts/AuthContext'

export default function RadioPage() {
  const { user, loading: authLoading } = useAuth()
  const { status } = useRadio()
  // First visit: offer "just listen" or "create an account". Signed-in
  // visitors and people who already chose never see it again.
  const [showWelcome, setShowWelcome] = useState(() => !welcomeSeen())

  useEffect(() => { if (user && showWelcome) setShowWelcome(false) }, [user, showWelcome])

  return (
    <div className="page radio-page">
      <h1 className="sr-only">ShadowVoltix FM — live radio</h1>
      <Receiver />
      {status === 'blocked' && (
        <p className="radio-hint" role="status">Your browser paused the sound. Press <strong>POWER</strong> to listen.</p>
      )}
      <ProgramGuide />
      {showWelcome && !user && !authLoading && <WelcomeGate onDone={() => setShowWelcome(false)} />}
    </div>
  )
}
