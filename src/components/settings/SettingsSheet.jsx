import { X, Gauge, Feather, SkipForward, History, Info } from 'lucide-react'
import { useSettings } from '../../contexts/SettingsContext'
import { useUI } from '../../contexts/UIContext'
import { useToast } from '../../contexts/ToastContext'
import { clearRecentlyPlayed } from '../../utils/recentlyPlayed'

/* global __SHADOWVOLTIX_VERSION__ */
const VERSION = typeof __SHADOWVOLTIX_VERSION__ !== 'undefined' ? __SHADOWVOLTIX_VERSION__ : 'dev'

function Toggle({ id, checked, onChange, label }) {
  return (
    <label className="switch" htmlFor={id}>
      <input id={id} type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} aria-label={label} />
      <span className="switch__track" aria-hidden="true"><span className="switch__thumb" /></span>
    </label>
  )
}

export default function SettingsSheet() {
  const { lowData, liteMode, autoAdvance, setSetting, resetSetting, isExplicit, device } = useSettings()
  const { closeSettings } = useUI()
  const toast = useToast()

  const autoLowData = !isExplicit('lowData')
  const autoLite = !isExplicit('liteMode')
  const lowDataReason = device.saveData ? 'Data Saver is on' : device.slowNetwork ? 'slow connection detected' : ''
  const liteReason = device.reducedMotion ? '“reduce motion” is on' : (device.lowMemory || device.fewCores) ? 'older device detected' : ''

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && closeSettings()}>
      <div className="modal sheet" role="dialog" aria-modal="true" aria-label="Settings">
        <div className="modal-header">
          <h3 className="sheet__title">Settings</h3>
          <button className="btn btn-icon btn-ghost" onClick={closeSettings} aria-label="Close settings"><X size={18} /></button>
        </div>
        <div className="modal-body settings-list">
          <div className="setting">
            <Gauge size={18} className="setting__icon" />
            <div className="setting__text">
              <div className="setting__label">Low-Data Mode</div>
              <p className="setting__desc">
                Hides artwork in lists, turns off animations, never preloads audio and makes fewer requests.
                Playback quality is not reduced.
              </p>
              {autoLowData && lowDataReason && <p className="setting__auto">On automatically — {lowDataReason}.</p>}
              {!autoLowData && <button className="link-btn" onClick={() => resetSetting('lowData')}>Follow my device instead</button>}
            </div>
            <Toggle id="set-lowdata" checked={lowData} onChange={v => setSetting('lowData', v)} label="Low-Data Mode" />
          </div>

          <div className="setting">
            <Feather size={18} className="setting__icon" />
            <div className="setting__text">
              <div className="setting__label">Lite visuals</div>
              <p className="setting__desc">Removes blur, glow and decorative motion. Smoother on older phones and computers.</p>
              {autoLite && liteReason && <p className="setting__auto">On automatically — {liteReason}.</p>}
              {!autoLite && <button className="link-btn" onClick={() => resetSetting('liteMode')}>Follow my device instead</button>}
            </div>
            <Toggle id="set-lite" checked={liteMode} onChange={v => setSetting('liteMode', v)} label="Lite visuals" />
          </div>

          <div className="setting">
            <SkipForward size={18} className="setting__icon" />
            <div className="setting__text">
              <div className="setting__label">Autoplay next song</div>
              <p className="setting__desc">Keep playing the next song in the queue when one ends.</p>
            </div>
            <Toggle id="set-autoadvance" checked={autoAdvance} onChange={v => setSetting('autoAdvance', v)} label="Autoplay next song" />
          </div>

          <div className="setting">
            <History size={18} className="setting__icon" />
            <div className="setting__text">
              <div className="setting__label">Recently played</div>
              <p className="setting__desc">Your listening history is stored on this device only.</p>
            </div>
            <button className="btn btn-ghost btn-sm" onClick={() => { clearRecentlyPlayed(); toast.info('History cleared.') }}>Clear</button>
          </div>

          <div className="setting setting--info">
            <Info size={18} className="setting__icon" />
            <div className="setting__text">
              <div className="setting__label">About</div>
              <p className="setting__desc">ShadowVoltix Audio · version {VERSION}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
