import { CSSProperties } from 'react';
import type { Controller, Hud } from './game';
import { ITEM_NAMES, ItemId } from './sim/items';

const mono: CSSProperties = { font: '12px monospace', color: '#cfd8d3' };
const btn: CSSProperties = {
  background: 'rgba(20,28,25,0.8)', color: '#e6efe9', border: '2px solid #6c8a7a', borderRadius: 12,
  font: 'bold 14px monospace', touchAction: 'none', userSelect: 'none',
};

function Bar({ label, v, color }: { label: string; v: number; color: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 3 }}>
      <span style={{ width: 52 }}>{label}</span>
      <div style={{ width: 140, height: 10, background: '#1b2420', border: '1px solid #3a4a43' }}>
        <div style={{ width: `${Math.max(0, Math.min(100, v))}%`, height: '100%', background: color }} />
      </div>
    </div>
  );
}

const USABLE: [ItemId, string][] = [['canned', '1'], ['water', '2'], ['bandage', '3']];

export function HudView({ hud, ctl }: { hud: Hud; ctl: () => Controller }) {
  const mins = Math.floor(hud.secs / 60);
  return (
    <div style={{ ...mono, position: 'fixed', inset: 0, pointerEvents: 'none' }}>
      <div style={{ position: 'absolute', top: 8, left: 8 }}>
        <Bar label="Health" v={hud.hp} color="#c4443a" />
        <Bar label="Food" v={hud.hunger} color="#c79a3a" />
        <Bar label="Water" v={hud.thirst} color="#3a8fc7" />
        <div>Day {hud.day} | {mins} min | kills {hud.kills} | {hud.fps} fps</div>
        <button style={{ ...btn, pointerEvents: 'auto', marginTop: 6, padding: '3px 8px', fontSize: 12 }} onClick={() => ctl().toggleMute()}>Sound: {hud.muted ? 'off' : 'on'} (M)</button>
      </div>
      <div style={{ position: 'absolute', top: 8, right: 8, textAlign: 'right', pointerEvents: 'auto' }}>
        <div style={{ marginBottom: 4 }}>Weapon: {hud.weapon} (Q)</div>
        {USABLE.map(([id, key]) => (
          <button key={id} disabled={!hud.inv[id]} style={{ ...btn, display: 'block', marginLeft: 'auto', marginBottom: 4, padding: '6px 10px', opacity: hud.inv[id] ? 1 : 0.4 }}
            onClick={() => ctl().use(id)}>[{key}] {ITEM_NAMES[id]} x{hud.inv[id] ?? 0}</button>
        ))}
        {(['bat', 'pistol'] as const).filter((w) => hud.inv[w]).map((w) => (
          <button key={w} style={{ ...btn, display: 'block', marginLeft: 'auto', marginBottom: 4, padding: '6px 10px', borderColor: hud.weapon === w ? '#e6c24a' : '#6c8a7a' }}
            onClick={() => ctl().equip(w)}>{ITEM_NAMES[w]}</button>
        ))}
        {!!hud.inv.ammo && <div>Ammo x{hud.inv.ammo}</div>}
      </div>
      <div style={{ position: 'absolute', right: 24, bottom: 28, display: 'flex', gap: 16, pointerEvents: 'auto' }}>
        <button style={{ ...btn, width: 84, height: 84, borderColor: hud.canLoot ? '#e6c24a' : '#6c8a7a' }}
          onPointerDown={() => ctl().interact()}>LOOT (E)</button>
        <button style={{ ...btn, width: 100, height: 100, borderRadius: 50, background: 'rgba(150,40,35,0.8)' }}
          onPointerDown={() => ctl().attackHeld(true)} onPointerUp={() => ctl().attackHeld(false)}
          onPointerCancel={() => ctl().attackHeld(false)} onPointerLeave={() => ctl().attackHeld(false)}>ATTACK</button>
      </div>
      <div style={{ position: 'absolute', left: '50%', top: 80, transform: 'translateX(-50%)', textAlign: 'center' }}>
        {hud.toasts.map((t) => <div key={t.id} style={{ background: 'rgba(0,0,0,0.6)', padding: '4px 10px', marginBottom: 4, borderRadius: 6 }}>{t.text}</div>)}
      </div>
      <div style={{ position: 'absolute', left: 8, bottom: 8, opacity: 0.7 }}>
        WASD/arrows move | M mute | Shift sneak | Space or click attack | E loot | 1-3 use | Q weapon | wheel zoom | touch: left thumb moves, two fingers zoom
      </div>
      {hud.dead && (
        <div style={{ position: 'absolute', inset: 0, background: 'rgba(30,0,0,0.75)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, pointerEvents: 'auto', animation: 'deadfade 0.8s ease 1.2s both' }}>
          <div style={{ font: 'bold 40px monospace', color: '#e04a3a' }}>YOU DIED</div>
          <div style={{ font: '18px monospace' }}>Survived {hud.day > 1 ? `${hud.day - 1} day(s), ` : ''}{mins} min | {hud.kills} infected killed</div>
          <button style={{ ...btn, padding: '12px 28px', fontSize: 18 }} onClick={() => ctl().restart()}>Restart (R)</button>
        </div>
      )}
    </div>
  );
}
