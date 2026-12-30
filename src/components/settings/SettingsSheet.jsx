import { X, Gauge, Feather, Info, CloudLightning, Radio } from 'lucide-react'
import { useSettings } from '../../contexts/SettingsContext'
import { useUI } from '../../contexts/UIContext'

/* global __SHADOWVOLTIX_VERSION__ */
const VERSION = typeof __SHADOWVOLTIX_VERSION__ !== 'undefined' ? __SHADOWVOLTIX_VERSION__ : 'dev'

const ATMO_LABELS = {
  full: 'Full storm — rain, drifting clouds, lightning',
  lite: 'Lite — light rain and rare lightning',
  static: 'Still — the storm as a still image',
  off: 'Off — plain dark background',
}

function Toggle({ id, checked, onChange, label }) {
  return (
    <label className="switch" htmlFor={id}>
      <input id={id} type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} aria-label={label} />
      <span className="switch__track" aria-hidden="true"><span className="switch__thumb" /></span>
    </label>
  )
}

export default function SettingsSheet() {
  const { lowData, liteMode, atmosphere, atmosphereLevel, autoplay, setSetting, resetSetting, isExplicit, device } = useSettings()
  const { closeSettings } = useUI()

  const autoLowData = !isExplicit('lowData')
  const autoLite = !isExplicit('liteMode')
  const autoAutoplay = !isExplicit('autoplay')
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
            <Radio size={18} className="setting__icon" />
            <div className="setting__text">
              <div className="setting__label">Play when the site opens</div>
              <p className="setting__desc">
                The radio switches itself on when you open the site. If your browser holds the sound back,
                your first tap or click anywhere starts it.
              </p>
              {autoAutoplay && lowData && <p className="setting__auto">Off automatically — Low-Data Mode is on.</p>}
            </div>
            <Toggle id="set-autoplay" checked={autoplay} onChange={v => setSetting('autoplay', v)} label="Play when the site opens" />
          </div>

          <div className="setting">
            <Gauge size={18} className="setting__icon" />
            <div className="setting__text">
              <div className="setting__label">Low-Data Mode</div>
              <p className="setting__desc">
                Hides artwork, turns off animations and makes fewer requests.
                The radio’s sound quality is not reduced.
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
              <p className="setting__desc">Removes glow, the level meters and other decorative motion. Smoother on older phones and computers.</p>
              {autoLite && liteReason && <p className="setting__auto">On automatically — {liteReason}.</p>}
              {!autoLite && <button className="link-btn" onClick={() => resetSetting('liteMode')}>Follow my device instead</button>}
            </div>
            <Toggle id="set-lite" checked={liteMode} onChange={v => setSetting('liteMode', v)} label="Lite visuals" />
          </div>

          <div className="setting setting--select">
            <CloudLightning size={18} className="setting__icon" />
            <div className="setting__text">
              <label className="setting__label" htmlFor="set-atmosphere">Atmosphere</label>
              <p className="setting__desc">
                The storm and Reaper behind the radio. Now showing: {ATMO_LABELS[atmosphereLevel]}.
                {(lowData || liteMode) && atmosphere !== 'off' ? ' Kept still while Low-Data Mode or Lite visuals is on.' : ''}
              </p>
            </div>
            <select
              id="set-atmosphere"
              className="setting__select"
              value={atmosphere}
              onChange={e => (e.target.value === 'auto' ? resetSetting('atmosphere') : setSetting('atmosphere', e.target.value))}
            >
              <option value="auto">Auto (by device)</option>
              <option value="full">Full storm</option>
              <option value="lite">Lite</option>
              <option value="static">Still</option>
              <option value="off">Off</option>
            </select>
          </div>

          <div className="setting setting--info">
            <Info size={18} className="setting__icon" />
            <div className="setting__text">
              <div className="setting__label">About</div>
              <p className="setting__desc">ShadowVoltix FM · version {VERSION}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
