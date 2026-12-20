import { Link } from 'react-router-dom'
import { ChevronLeft, Wifi, Sparkles, Info, CloudLightning } from 'lucide-react'
import TopBar from '../components/layout/TopBar'
import { useSettings } from '../contexts/SettingsContext'

function Toggle({ id, checked, onChange, label, description, icon }) {
  return (
    <label className="setting-row" htmlFor={id}>
      <span className="setting-row__icon">{icon}</span>
      <span style={{ flex: 1 }}>
        <span className="setting-row__label">{label}</span>
        <span className="setting-row__desc">{description}</span>
      </span>
      <input id={id} type="checkbox" role="switch" className="switch" checked={checked} onChange={e => onChange(e.target.checked)} />
    </label>
  )
}

const ATMO_LABELS = {
  full: 'Full storm — rain, drifting clouds, lightning',
  lite: 'Lite — light rain and rare lightning',
  static: 'Still — the storm as a still image',
  off: 'Off — plain dark background',
}

export default function SettingsPage() {
  const { lowData, setLowData, reduceMotion, setReduceMotion, atmosphere, setAtmosphere, atmosphereLevel } = useSettings()
  return (
    <div className="page-enter">
      <TopBar />
      <div className="container" style={{ paddingTop: '1rem' }}>
        <Link to="/library" className="btn btn-ghost sm" style={{ marginBottom: '1rem' }}><ChevronLeft size={16} /> Library</Link>
        <div className="section-header"><span className="section-title">⚙️ <span>Settings</span></span></div>

        <Toggle
          id="low-data"
          icon={<Wifi size={18} />}
          checked={lowData}
          onChange={setLowData}
          label="LOW-DATA MODE"
          description="Skips list artwork and web fonts, turns off decorative animations, doesn't pre-load songs until you press play, and makes searches smaller. Music still streams normally."
        />
        <Toggle
          id="reduce-motion"
          icon={<Sparkles size={18} />}
          checked={reduceMotion || lowData}
          onChange={setReduceMotion}
          label="Reduce animations"
          description={lowData ? 'Always on while Low-Data Mode is enabled.' : 'Turns off decorative motion — helpful on older or slower devices.'}
        />

        <div className="setting-row setting-row--select">
          <span className="setting-row__icon"><CloudLightning size={18} /></span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <label className="setting-row__label" htmlFor="atmosphere">Atmosphere</label>
            <span className="setting-row__desc">
              The storm and Reaper behind the app. Now showing: {ATMO_LABELS[atmosphereLevel]}.
              {(lowData || reduceMotion) && atmosphere !== 'off' ? ' (Kept still while Low-Data Mode or Reduce animations is on.)' : ''}
            </span>
          </span>
          <select id="atmosphere" value={atmosphere} onChange={e => setAtmosphere(e.target.value)}>
            <option value="auto">Auto (by device)</option>
            <option value="full">Full storm</option>
            <option value="lite">Lite</option>
            <option value="static">Still</option>
            <option value="off">Off</option>
          </select>
        </div>

        <div className="card" style={{ padding: '0.875rem', marginTop: '1rem', fontSize: '0.8rem', color: 'var(--text-secondary)', display: 'flex', gap: '0.6rem' }}>
          <Info size={16} style={{ flexShrink: 0, marginTop: 2 }} />
          <span>These settings are saved on this device only. You don’t need an account to listen — browse, search and play any public music as a guest.</span>
        </div>
      </div>
    </div>
  )
}
