import { useRef } from 'react';
import type { Controller, Hud } from '../../game';
import { touchOnly } from './Actions';

type Pedal = 'throttle' | 'brake' | 'handbrake';

/** A hold-to-press pedal. Each one tracks its own finger (pointer capture), so steering and two pedals can be held at once; any way the finger leaves (lift, cancel, capture lost) lets it go. */
function PedalBtn({ which, label, k, cls, ctl }: { which: Pedal; label: string; k: string; cls: string; ctl: () => Controller }) {
  const id = useRef<number | null>(null);
  const release = (e: React.PointerEvent) => { if (id.current === e.pointerId) { id.current = null; ctl().pedal(which, false); } };
  return (
    <button className={`dw-btn hud-pedal ${cls}`} aria-label={label}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); id.current = e.pointerId; ctl().pedal(which, true); }}
      onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release} onContextMenu={(e) => e.preventDefault()}>
      <span className="lbl">{label}</span>{!touchOnly && <span className="dw-kbd">{k}</span>}
    </button>
  );
}

const ENGINE_TEXT: Record<string, string> = { off: 'Engine off', starting: 'Starting…', running: 'Running', stalled: 'Stalled', nofuel: 'Out of fuel', disabled: 'Engine wrecked' };

/** Driving: the dashboard (read from sim state) and the touch pedals, in place of the on-foot action bar. */
export function DriveHud({ hud, ctl }: { hud: Hud; ctl: () => Controller }) {
  const d = hud.drive; if (!d) return null;
  const pct = (n: number) => `${Math.max(0, Math.min(100, n))}%`, low = d.fuel / d.tank < 0.15;
  const warn = d.state === 'nofuel' || d.state === 'disabled' ? ENGINE_TEXT[d.state] : d.state === 'stalled' ? 'Stalled: press the pedal to crank' : low ? 'Fuel low' : d.engine < 30 ? 'Engine badly damaged' : d.body < 30 ? 'Body badly damaged' : '';
  return (
    <>
      <div className="dw-glass hud-dash" aria-label="Dashboard">
        <div className="spd"><b>{Math.round(Math.abs(d.speed) * 3.6)}</b><span>km/h</span><i className={d.speed < -0.2 ? 'rev' : ''}>{d.speed < -0.2 ? 'R' : 'D'}</i></div>
        <div className="col">
          <div className="name">{d.name} · <span className={`eng ${d.state}`}>{ENGINE_TEXT[d.state]}</span></div>
          <div className="meter"><span>Fuel</span><span className="bar"><span className={`fill${low ? ' bad' : ''}`} style={{ width: pct((d.fuel / d.tank) * 100) }} /></span></div>
          <div className="meter"><span>Engine</span><span className="bar"><span className={`fill${d.engine < 30 ? ' bad' : ''}`} style={{ width: pct(d.engine) }} /></span></div>
          <div className="meter"><span>Body</span><span className="bar"><span className={`fill${d.body < 30 ? ' bad' : ''}`} style={{ width: pct(d.body) }} /></span></div>
          {warn && <div className="warn" role="alert">{warn}</div>}
        </div>
      </div>
      <div className="hud-drive">
        <div className="row top">
          <button className="dw-btn hud-pedal small" aria-label={d.state === 'running' || d.state === 'starting' ? 'Stop engine' : 'Start engine'} onPointerDown={() => ctl().engine()}>
            <span className="lbl">{d.state === 'running' || d.state === 'starting' ? 'Engine off' : 'Start'}</span>{!touchOnly && <span className="dw-kbd">F</span>}
          </button>
          <button className="dw-btn hud-pedal small exit" aria-label="Get out" onPointerDown={() => ctl().interact()}>
            <span className="lbl">Exit</span>{!touchOnly && <span className="dw-kbd">E</span>}
          </button>
        </div>
        <div className="row">
          <PedalBtn which="handbrake" label="Hand brake" k="Space" cls="hand" ctl={ctl} />
          <PedalBtn which="brake" label="Brake / Rev" k="S" cls="brake" ctl={ctl} />
          <PedalBtn which="throttle" label="Gas" k="W" cls="gas" ctl={ctl} />
        </div>
      </div>
    </>
  );
}
