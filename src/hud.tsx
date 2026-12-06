import { CSSProperties, useEffect, useState } from 'react';
import type { Controller, Hud } from './game';
import { canCraft } from './sim/craft';
import { ITEM_NAMES, ItemId, RECIPES, TUNING } from './sim/items';

const mono: CSSProperties = { font: '12px monospace', color: '#cfd8d3' };
const btn: CSSProperties = {
  background: 'rgba(20,28,25,0.8)', color: '#e6efe9', border: '2px solid #6c8a7a', borderRadius: 12,
  font: 'bold 14px monospace', touchAction: 'none', userSelect: 'none', minHeight: 44, minWidth: 44, // iPad finger-sized targets
};
const SAFE = { top: 'max(8px, env(safe-area-inset-top))', right: 'max(8px, env(safe-area-inset-right))', bottom: 'max(14px, env(safe-area-inset-bottom))', left: 'max(8px, env(safe-area-inset-left))' };
const touchOnly = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;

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
  const [craftOpen, setCraftOpen] = useState(false);
  useEffect(() => { // C toggles the crafting panel on a keyboard
    const on = (e: KeyboardEvent) => { if (e.key.toLowerCase() === 'c' && !e.repeat) setCraftOpen((o) => !o); };
    window.addEventListener('keydown', on); return () => window.removeEventListener('keydown', on);
  }, []);
  const night = (hud.secs % TUNING.dayLength) / TUNING.dayLength > 0.65;
  return (
    <div style={{ ...mono, position: 'fixed', inset: 0, pointerEvents: 'none' }}>
      <div style={{ position: 'absolute', top: SAFE.top, left: SAFE.left }}>
        <Bar label="Health" v={hud.hp} color="#c4443a" />
        <Bar label="Food" v={hud.hunger} color="#c79a3a" />
        <Bar label="Water" v={hud.thirst} color="#3a8fc7" />
        <div>Day {hud.day} {night ? '(night)' : '(day)'} | {mins} min | kills {hud.kills} | {hud.fps} fps</div>
        <button style={{ ...btn, pointerEvents: 'auto', marginTop: 6, padding: '3px 10px', fontSize: 13 }} onClick={() => ctl().toggleMute()}>Sound: {hud.muted ? 'off' : 'on'} (M)</button>
        <button style={{ ...btn, pointerEvents: 'auto', marginTop: 6, marginLeft: 6, padding: '3px 10px', fontSize: 13 }} onClick={() => ctl().cycleQuality()}>Quality: {hud.quality}</button>
      </div>
      <div style={{ position: 'absolute', top: SAFE.top, right: SAFE.right, textAlign: 'right', pointerEvents: 'auto' }}>
        <div style={{ marginBottom: 4 }}>Weapon: {hud.weapon} (Q)</div>
        {USABLE.map(([id, key]) => (
          <button key={id} disabled={!hud.inv[id]} style={{ ...btn, display: 'block', marginLeft: 'auto', marginBottom: 4, padding: '8px 12px', opacity: hud.inv[id] ? 1 : 0.4 }}
            onClick={() => ctl().use(id)}>[{key}] {ITEM_NAMES[id]} x{hud.inv[id] ?? 0}</button>
        ))}
        {(['kit', 'genset', 'fuel'] as const).filter((id) => hud.inv[id]).map((id) => (
          <button key={id} style={{ ...btn, display: 'block', marginLeft: 'auto', marginBottom: 4, padding: '8px 12px' }} onClick={() => ctl().use(id)}>{ITEM_NAMES[id]} x{hud.inv[id]} (place)</button>
        ))}
        {(['bat', 'pistol'] as const).filter((w) => hud.inv[w]).map((w) => (
          <button key={w} style={{ ...btn, display: 'block', marginLeft: 'auto', marginBottom: 4, padding: '8px 12px', borderColor: hud.weapon === w ? '#e6c24a' : '#6c8a7a' }}
            onClick={() => ctl().equip(w)}>{ITEM_NAMES[w]}</button>
        ))}
        {!!hud.inv.ammo && <div>Ammo x{hud.inv.ammo}</div>}
      </div>
      <div style={{ position: 'absolute', right: `max(24px, env(safe-area-inset-right))`, bottom: `max(28px, env(safe-area-inset-bottom))`, display: 'flex', gap: 16, alignItems: 'flex-end', pointerEvents: 'auto' }}>
        <button style={{ ...btn, width: 64, height: 64, borderColor: craftOpen ? '#e6c24a' : '#6c8a7a' }} onPointerDown={() => setCraftOpen((o) => !o)}>CRAFT (C)</button>
        <button style={{ ...btn, width: 64, height: 64, borderColor: hud.sneak ? '#e6c24a' : '#6c8a7a', background: hud.sneak ? 'rgba(80,70,20,0.85)' : btn.background }} onPointerDown={() => ctl().toggleSneak()}>{hud.sneak ? 'SNEAK ON' : 'SNEAK'}</button>
        <button style={{ ...btn, width: 84, height: 84, borderColor: hud.canLoot || hud.ctx ? '#e6c24a' : '#6c8a7a' }}
          onPointerDown={() => ctl().interact()}>{hud.ctx ?? 'LOOT (E)'}</button>
        <button style={{ ...btn, width: 100, height: 100, borderRadius: 50, background: 'rgba(150,40,35,0.8)' }}
          onPointerDown={() => ctl().attackHeld(true)} onPointerUp={() => ctl().attackHeld(false)}
          onPointerCancel={() => ctl().attackHeld(false)} onPointerLeave={() => ctl().attackHeld(false)}>ATTACK</button>
      </div>
      <div style={{ position: 'absolute', left: '50%', top: 80, transform: 'translateX(-50%)', textAlign: 'center' }}>
        {hud.toasts.map((t) => <div key={t.id} style={{ background: 'rgba(0,0,0,0.6)', padding: '4px 10px', marginBottom: 4, borderRadius: 6 }}>{t.text}</div>)}
      </div>
      {craftOpen && (
        <div style={{ position: 'absolute', right: SAFE.right, bottom: 140, background: 'rgba(14,21,19,0.92)', border: '2px solid #6c8a7a', borderRadius: 12, padding: 10, pointerEvents: 'auto', minWidth: 220 }}>
          <div style={{ marginBottom: 6, fontWeight: 'bold' }}>Craft</div>
          {RECIPES.map((r) => (
            <button key={r.id} disabled={!canCraft(hud.inv, r)} style={{ ...btn, display: 'block', width: '100%', textAlign: 'left', marginBottom: 6, padding: '6px 10px', opacity: canCraft(hud.inv, r) ? 1 : 0.45 }} onClick={() => ctl().craft(r.id)}>
              {r.name}<div style={{ font: '11px monospace', opacity: 0.8 }}>needs {Object.entries(r.needs).map(([id, n]) => `${n} ${ITEM_NAMES[id as ItemId]} (have ${hud.inv[id as ItemId] ?? 0})`).join(', ')}</div>
            </button>
          ))}
        </div>
      )}
      {!touchOnly && <div style={{ position: 'absolute', left: SAFE.left, bottom: 8, opacity: 0.7 }}>
        WASD/arrows move | M mute | Shift sneak | Space or click attack | E loot | 1-3 use | Q weapon | C craft | wheel zoom
      </div>}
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
