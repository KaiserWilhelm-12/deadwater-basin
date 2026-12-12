import type { Hud } from '../../game';
import { TUNING } from '../../sim/items';
import { Icon } from '../Icon';

/** One need: icon, bar and number. Under `warn` the bar turns red and the icon blinks. */
function Stat({ id, label, v, color, warn = 25 }: { id: string; label: string; v: number; color: string; warn?: number }) {
  const p = Math.max(0, Math.min(100, v)), low = p < warn;
  return (
    <div className={low ? 'hud-stat low' : 'hud-stat'} data-tip={label} role="meter" aria-label={label} aria-valuenow={Math.round(p)} aria-valuemin={0} aria-valuemax={100}>
      <Icon id={`hud/${id}`} size={16} />
      <div className="dw-bar"><i style={{ transform: `scaleX(${p / 100})`, background: low ? 'var(--dw-red)' : color }} /></div>
      <span className="v">{Math.round(p)}</span>
    </div>
  );
}

export function StatusPanel({ hud }: { hud: Hud }) {
  return (
    <div className="dw-glass hud-status">
      <Stat id="health" label="Health" v={hud.hp} color="var(--dw-health)" />
      <Stat id="stamina" label="Stamina" v={hud.stamina * 100} color="var(--dw-stamina)" warn={10} />
      <Stat id="food" label="Food" v={hud.hunger} color="var(--dw-food)" />
      <Stat id="water" label="Water" v={hud.thirst} color="var(--dw-water)" />
      {hud.warmth < 95 && <Stat id="warmth" label="Warmth" v={hud.warmth} color="var(--dw-warmth)" />}
    </div>
  );
}

const SKY: Record<string, string> = { cloudy: 'hud/cloudy', rain: 'hud/rain', snow: 'hud/snow' };

/** Day, weather, time survived, kills and (optionally) frame rate, in one compact row. */
export function InfoLine({ hud, showFps, toggleFps }: { hud: Hud; showFps: boolean; toggleFps: () => void }) {
  const night = (hud.secs % TUNING.dayLength) / TUNING.dayLength > 0.65;
  return (
    <div className="dw-glass hud-info">
      <span>Day {hud.day} <i>{hud.season}</i></span>
      <span data-tip={`${hud.sky} ${night ? 'night' : 'day'}`} className="tip-down"><Icon id={SKY[hud.sky] ?? (night ? 'hud/night' : 'hud/day')} size={16} />{hud.temp}°C</span>
      <span data-tip="Time survived" className="tip-down"><Icon id="hud/time" size={16} />{Math.floor(hud.secs / 60)}m</span>
      <span data-tip="Infected killed" className="tip-down"><Icon id="hud/kills" size={16} />{hud.kills}</span>
      {!hud.grid && <span className="hud-warn">Grid down</span>}
      <button className="hud-fps" aria-pressed={showFps} onClick={toggleFps} title={showFps ? 'Hide frame rate' : 'Show frame rate'}>{showFps ? `${hud.fps} fps` : 'fps'}</button>
    </div>
  );
}

type Moodle = { id: string; icon: string; sev: 1 | 2 | 3; tip: string };
const sev = (v: number, lo: number, hi: number): 1 | 2 | 3 => (v <= lo ? 3 : v <= hi ? 2 : 1);
const word = (s: 1 | 2 | 3, w: [string, string, string]) => w[s - 1];
/** Status effects worth a glance, worst first within each kind. */
export function moodles(h: Hud): Moodle[] {
  const o: Moodle[] = [];
  const add = (id: string, icon: string, s: 1 | 2 | 3, tip: string) => o.push({ id, icon, sev: s, tip });
  if (h.hp < 40) add('hp', 'hud/hurt', h.hp < 20 ? 3 : 2, h.hp < 20 ? 'Near death' : 'Badly hurt');
  if (h.body.wounds.some((w) => w.bleeding)) add('bleed', 'hud/bleeding', 3, 'Bleeding');
  if (h.body.infection > 0) add('inf', 'hud/infected', h.body.infection > 0.5 ? 3 : 2, 'Infected');
  if (h.body.wounds.length) add('hurt', 'hud/injured', 2, `Injured (${h.body.wounds.length})`);
  if (h.hunger < 50) { const s = sev(h.hunger, 15, 30); add('food', 'hud/food', s, word(s, ['Peckish', 'Hungry', 'Starving'])); }
  if (h.thirst < 50) { const s = sev(h.thirst, 15, 30); add('water', 'hud/water', s, word(s, ['Thirsty', 'Parched', 'Dehydrated'])); }
  if (h.wet > 0.2) { const s = h.wet > 0.8 ? 3 : h.wet > 0.5 ? 2 : 1; add('wet', 'hud/rain', s, word(s, ['Damp', 'Wet', 'Soaked: you lose heat faster'])); }
  if (h.warmth < 70) { const s = sev(h.warmth, 30, 55); add('cold', 'hud/cold', s, word(s, ['Chilly', 'Cold', 'Freezing'])); }
  if (h.stamina < 0.3) { const s = sev(h.stamina * 100, 10, 20); add('sta', 'hud/stamina', s, word(s, ['Winded', 'Out of breath', 'Exhausted'])); }
  if (h.kg > h.cap * 0.85) add('load', 'hud/load', h.kg > h.cap ? 2 : 1, h.kg > h.cap ? 'Overloaded' : 'Heavy load');
  return o;
}

export function Moodles({ hud }: { hud: Hud }) {
  return (
    <div className="hud-moodles">
      {moodles(hud).map((m) => (
        <div key={m.id} className={`dw-iconbox hud-moodle s${m.sev}`} data-tip={m.tip} role="img" aria-label={m.tip}>
          <Icon id={m.icon} />
          <span className="pips">{'▮'.repeat(m.sev)}</span>
        </div>
      ))}
    </div>
  );
}
