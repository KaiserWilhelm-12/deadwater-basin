import { CSSProperties, useEffect, useRef, useState } from 'react';
import type { Controller, Hud, MapInfo } from './game';
import { canCraft } from './sim/craft';
import { SURVIVORS } from './anim/look';
import { PROFESSIONS, TRAITS, SKILL_NAMES } from './sim/skills';
import { ITEM_NAMES, ITEMS, ItemId, RECIPES, TUNING, WeaponId, WEAPON_IDS } from './sim/items';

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

/** Zoomable, pannable regional map: terrain image, labels, the player, and only the chunks already visited are bright. */
function RegionMap({ info, onClose }: { info: MapInfo; onClose: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const view = useRef({ zoom: 0.15, cx: 0, cy: 0, init: false });
  useEffect(() => {
    const cv = ref.current!, ctx = cv.getContext('2d')!;
    const v = view.current;
    if (!v.init) { const p = info.player(); v.cx = p.x; v.cy = p.y; v.init = true; }
    let raf = 0, drag: { x: number; y: number } | null = null, pinch = 0;
    const pts = new Map<number, { x: number; y: number }>();
    const draw = () => {
      const W = (cv.width = cv.clientWidth), H = (cv.height = cv.clientHeight);
      ctx.fillStyle = '#0b100e'; ctx.fillRect(0, 0, W, H);
      ctx.imageSmoothingEnabled = false;
      const z = v.zoom, ox = W / 2 - v.cx * z, oy = H / 2 - v.cy * z;
      ctx.drawImage(info.img, ox, oy, info.size * z, info.size * z);
      const cpr = info.size / 32, seen = info.seen();
      ctx.fillStyle = 'rgba(8,12,10,0.72)';
      for (let cy = 0; cy < cpr; cy++) for (let cx = 0; cx < cpr; cx++) if (!seen[cy * cpr + cx]) ctx.fillRect(ox + cx * 32 * z, oy + cy * 32 * z, 32 * z + 0.5, 32 * z + 0.5);
      ctx.strokeStyle = 'rgba(230,240,235,0.16)'; ctx.fillStyle = 'rgba(230,240,235,0.5)'; ctx.font = '10px monospace'; ctx.textAlign = 'left';
      for (let k = 0; k <= info.size / 256; k++) { // 250 m sector grid, columns A.. and rows 1..
        ctx.beginPath(); ctx.moveTo(ox + k * 256 * z, oy); ctx.lineTo(ox + k * 256 * z, oy + info.size * z); ctx.moveTo(ox, oy + k * 256 * z); ctx.lineTo(ox + info.size * z, oy + k * 256 * z); ctx.stroke();
        if (k < info.size / 256) { ctx.fillText(String.fromCharCode(65 + k), ox + k * 256 * z + 3, Math.max(12, oy + 11)); ctx.fillText(String(k + 1), Math.max(3, ox + 3), oy + k * 256 * z + 12); }
      }
      ctx.font = 'bold 12px monospace'; ctx.textAlign = 'center';
      for (const p of info.places) {
        if (p.kind !== 'town' && z < 0.4) continue;
        const x = ox + p.x * z, y = oy + p.y * z;
        ctx.fillStyle = p.kind === 'town' ? '#f2e6b8' : p.kind === 'water' ? '#8fc3e6' : '#cfd8d3';
        ctx.fillText(p.name, x, y); }
      ctx.fillStyle = '#e6c24a';
      const pl = info.player(), px = ox + pl.x * z, py = oy + pl.y * z;
      ctx.beginPath(); ctx.arc(px, py, 5, 0, 7); ctx.fill();
      ctx.strokeStyle = '#e6c24a'; ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + pl.fx * 14, py + pl.fy * 14); ctx.stroke();
      ctx.fillStyle = '#9ad'; for (const c of info.cars()) { const cxp = Math.floor(c.x / 32), cyp = Math.floor(c.y / 32); if (seen[cyp * cpr + cxp]) ctx.fillRect(ox + c.x * z - 2, oy + c.y * z - 2, 4, 4); }
      raf = requestAnimationFrame(draw);
    };
    draw();
    const down = (e: PointerEvent) => { cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); drag = { x: e.clientX, y: e.clientY }; };
    const move = (e: PointerEvent) => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size >= 2) { const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch) v.zoom = Math.min(3, Math.max(0.12, v.zoom * (d / pinch))); pinch = d; drag = null; }
      else if (drag) { v.cx -= (e.clientX - drag.x) / v.zoom; v.cy -= (e.clientY - drag.y) / v.zoom; drag = { x: e.clientX, y: e.clientY }; }
    };
    const up = (e: PointerEvent) => { pts.delete(e.pointerId); pinch = 0; drag = pts.size === 1 ? { ...[...pts.values()][0] } : null; };
    const wheel = (e: WheelEvent) => { e.preventDefault(); v.zoom = Math.min(3, Math.max(0.12, v.zoom * Math.exp(-e.deltaY * 0.002))); };
    cv.addEventListener('pointerdown', down); cv.addEventListener('pointermove', move); cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up); cv.addEventListener('wheel', wheel, { passive: false });
    return () => { cancelAnimationFrame(raf); cv.removeEventListener('pointerdown', down); cv.removeEventListener('pointermove', move); cv.removeEventListener('pointerup', up); cv.removeEventListener('pointercancel', up); cv.removeEventListener('wheel', wheel); };
  }, [info]);
  return (
    <div style={{ position: 'absolute', inset: 0, background: 'rgba(5,8,7,0.96)', pointerEvents: 'auto' }}>
      <canvas ref={ref} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', touchAction: 'none' }} />
      <div style={{ position: 'absolute', top: SAFE.top, left: SAFE.left, font: 'bold 16px monospace' }}>Region map <span style={{ opacity: 0.6, fontWeight: 'normal' }}>drag to pan, pinch or wheel to zoom. Dim areas are unexplored.</span></div>
      <button style={{ ...btn, position: 'absolute', top: SAFE.top, right: SAFE.right, padding: '6px 16px' }} onPointerDown={onClose}>Close (N)</button>
      <div style={{ position: 'absolute', bottom: 8, left: SAFE.left, opacity: 0.6, fontSize: 11 }}>{info.attribution}</div>
    </div>
  );
}

const CATS: [string, string[]][] = [['Weapons', ['weapon', 'ammo']], ['Food and drink', ['food', 'drink']], ['Medical', ['medical']], ['Materials and tools', ['material', 'tool']], ['Placeable', ['placeable', 'seed']]];
const small: CSSProperties = { ...btn, padding: '3px 9px', fontSize: 12, borderRadius: 6 };

function PackPanel({ hud, ctl, tab, setTab }: { hud: Hud; ctl: () => Controller; tab: 'items' | 'body' | 'skills'; setTab: (t: 'items' | 'body' | 'skills' | null) => void }) {
  const ids = Object.keys(hud.inv).filter((k) => (hud.inv[k as ItemId] ?? 0) > 0) as ItemId[];
  const over = hud.kg > hud.cap;
  return (
    <div style={{ position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%,-50%)', width: 'min(640px, 92vw)', maxHeight: '76vh', overflowY: 'auto', background: 'rgba(14,21,19,0.95)', border: '2px solid #6c8a7a', borderRadius: 12, padding: 12, pointerEvents: 'auto' }}>
      <div style={{ display: 'flex', gap: 6, marginBottom: 8, alignItems: 'center' }}>
        {(['items', 'body', 'skills'] as const).map((t) => <button key={t} style={{ ...small, borderColor: tab === t ? '#e6c24a' : '#6c8a7a' }} onClick={() => setTab(t)}>{t === 'items' ? 'Items' : t === 'body' ? 'Body' : 'Skills'}</button>)}
        <span style={{ marginLeft: 'auto', color: over ? '#e0803a' : undefined }}>{hud.kg.toFixed(1)} / {hud.cap.toFixed(0)} kg{over ? ' (slowed)' : ''}</span>
        <button style={small} onClick={() => setTab(null)}>Close</button>
      </div>
      {tab === 'items' && (<div>
        {hud.container && (
          <div style={{ border: '1px solid #e6c24a', borderRadius: 8, padding: 8, marginBottom: 10 }}>
            <div style={{ fontWeight: 'bold', marginBottom: 4 }}>Nearby container</div>
            {(Object.entries(hud.container.items) as [ItemId, number][]).map(([id, n]) => (
              <div key={id} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 3 }}><span style={{ flex: 1 }}>{ITEM_NAMES[id]} x{n} <span style={{ opacity: 0.6 }}>({(ITEMS[id].w * n).toFixed(1)} kg)</span></span><button style={small} onClick={() => ctl().take(hud.container!.id, id)}>Take</button></div>
            ))}
          </div>)}
        {hud.crate && (
          <div style={{ border: '1px solid #8bc34a', borderRadius: 8, padding: 8, marginBottom: 10 }}>
            <div style={{ fontWeight: 'bold', marginBottom: 4 }}>{hud.crate.kind === 'trunk' ? 'Car trunk' : 'Storage crate'}</div>
            {!Object.keys(hud.crate.items).length && <div style={{ opacity: 0.7 }}>Empty. Use Store on pack items below.</div>}
            {(Object.entries(hud.crate.items) as [ItemId, number][]).map(([id, n]) => (
              <div key={id} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 3 }}><span style={{ flex: 1 }}>{ITEM_NAMES[id]} x{n}</span><button style={small} onClick={() => ctl().crateMove(id, false)}>Take 1</button></div>
            ))}
          </div>)}
        {!ids.length && <div style={{ opacity: 0.7 }}>Your pack is empty.</div>}
        {CATS.map(([title, cats]) => {
          const rows = ids.filter((id) => cats.includes(ITEMS[id].cat)); if (!rows.length) return null;
          return (<div key={title} style={{ marginBottom: 8 }}>
            <div style={{ opacity: 0.7, fontSize: 12, marginBottom: 2 }}>{title}</div>
            {rows.map((id) => {
              const d = ITEMS[id], c = hud.cond[id];
              return (<div key={id} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 3 }}>
                <span style={{ flex: 1 }}>{d.name} x{hud.inv[id]} <span style={{ opacity: 0.6 }}>({(d.w * (hud.inv[id] ?? 0)).toFixed(1)} kg{c !== undefined ? `, ${Math.round(c * 100)}% condition` : ''})</span></span>
                {d.cat === 'weapon' && <button style={{ ...small, borderColor: hud.weapon === id ? '#e6c24a' : '#6c8a7a' }} onClick={() => ctl().equip(id as WeaponId)}>{hud.weapon === id ? 'Equipped' : 'Equip'}</button>}
                {(d.cat === 'food' || d.cat === 'drink' || d.cat === 'medical') && <button style={small} onClick={() => ctl().use(id)}>{d.cat === 'medical' ? 'Treat' : d.cat === 'drink' ? 'Drink' : 'Eat'}</button>}
                {(d.cat === 'placeable' || d.cat === 'seed' || id === 'fuel' || id === 'repair') && <button style={small} onClick={() => ctl().use(id)}>Place</button>}
                {hud.crate && <button style={small} onClick={() => ctl().crateMove(id, true)}>Store 1</button>}
                                <button style={small} onClick={() => ctl().drop(id)}>Drop</button>
              </div>);
            })}
          </div>);
        })}
      </div>)}
      {tab === 'body' && (<div>
        <div style={{ marginBottom: 6 }}>Health {Math.round(hud.hp)} | Infection {hud.body.infection > 0 ? `${Math.round(hud.body.infection * 100)}%` : 'none'}{hud.body.numb ? ' | painkillers active' : ''}</div>
        {!hud.body.wounds.length && <div style={{ opacity: 0.7 }}>No wounds.</div>}
        {hud.body.wounds.map((w, i) => <div key={i} style={{ marginBottom: 2 }}>{w.part}: {w.kind}{w.bleeding ? ' (bleeding)' : ''}{w.dressed ? ' (dressed)' : ''}{w.splinted ? ' (splinted)' : ''}</div>)}
        {hud.traits.length > 0 && <div style={{ marginTop: 8, opacity: 0.8 }}>Traits: {hud.traits.join(', ')}</div>}
      </div>)}
      {tab === 'skills' && (<div>
        {hud.skills.map((k) => (<div key={k.id} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
          <span style={{ width: 90 }}>{k.name}</span><span style={{ width: 24 }}>{k.lvl}</span>
          <div style={{ flex: 1, height: 8, background: 'rgba(255,255,255,0.12)', borderRadius: 4 }}><div style={{ width: `${Math.min(100, k.frac * 100)}%`, height: '100%', background: '#8bc34a', borderRadius: 4 }} /></div>
        </div>))}
      </div>)}
    </div>
  );
}

const POINTS = 8;
function CharacterScreen({ ctl }: { ctl: () => Controller }) {
  const [name, setName] = useState('Survivor');
  const [prof, setProf] = useState(PROFESSIONS[0].id);
  const [look, setLook] = useState(Math.floor(Math.random() * SURVIVORS.length));
  const [traits, setTraits] = useState<string[]>([]);
  const spent = traits.reduce((a, id) => a + (TRAITS.find((t) => t.id === id)?.cost ?? 0), 0);
  const left = POINTS - spent;
  const toggle = (id: string, cost: number) => setTraits((t) => t.includes(id) ? t.filter((x) => x !== id) : (cost > 0 && cost > left ? t : [...t, id]));
  const pr = PROFESSIONS.find((p) => p.id === prof)!;
  return (
    <div style={{ position: 'absolute', inset: 0, background: 'rgba(8,12,11,0.94)', overflowY: 'auto', pointerEvents: 'auto', display: 'flex', justifyContent: 'center' }}>
      <div style={{ width: 'min(760px, 94vw)', padding: '20px 0' }}>
        <div style={{ font: 'bold 28px monospace', marginBottom: 12 }}>Who are you?</div>
        <input value={name} maxLength={20} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.stopPropagation()} style={{ ...btn, width: '100%', padding: '8px 12px', fontSize: 18, marginBottom: 14 }} />
        <div style={{ opacity: 0.7, marginBottom: 4 }}>Appearance</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
          {SURVIVORS.map((l, i) => <button key={l.name} style={{ ...btn, padding: '4px 10px', fontSize: 12, borderColor: look === i ? '#e6c24a' : '#6c8a7a' }} onClick={() => setLook(i)}>{l.name.split(' (')[0]}</button>)}
        </div>
        <div style={{ opacity: 0.7, marginBottom: 4 }}>Profession (a head start, never a lock-out)</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 8, marginBottom: 6 }}>
          {PROFESSIONS.map((p) => <button key={p.id} style={{ ...btn, textAlign: 'left', padding: '8px 12px', borderColor: prof === p.id ? '#e6c24a' : '#6c8a7a' }} onClick={() => setProf(p.id)}>{p.name}<div style={{ font: '11px monospace', fontWeight: 'normal', opacity: 0.8 }}>{p.blurb}</div></button>)}
        </div>
        <div style={{ opacity: 0.8, marginBottom: 14, fontSize: 12 }}>Skills: {Object.entries(pr.skills).map(([k, v]) => `${SKILL_NAMES[k as keyof typeof SKILL_NAMES]} ${v}`).join(', ')} | Kit: {Object.entries(pr.items).map(([k, v]) => `${ITEM_NAMES[k as ItemId]} x${v}`).join(', ')}</div>
        <div style={{ opacity: 0.7, marginBottom: 4 }}>Traits: {left} points left (flaws give points back)</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 8, marginBottom: 18 }}>
          {TRAITS.map((t) => { const on = traits.includes(t.id), dis = !on && t.cost > 0 && t.cost > left; return (
            <button key={t.id} disabled={dis} style={{ ...btn, textAlign: 'left', padding: '8px 12px', opacity: dis ? 0.4 : 1, borderColor: on ? '#e6c24a' : '#6c8a7a' }} onClick={() => toggle(t.id, t.cost)}>{t.name} ({t.cost > 0 ? `costs ${t.cost}` : `gives ${-t.cost}`})<div style={{ font: '11px monospace', fontWeight: 'normal', opacity: 0.8 }}>{t.blurb}</div></button>); })}
        </div>
        <button style={{ ...btn, padding: '12px 32px', fontSize: 20, borderColor: '#e6c24a' }} onClick={() => ctl().create({ name, profession: prof, traits, look })}>Begin</button>
      </div>
    </div>
  );
}


type Moodle = { id: string; glyph: string; col: string; tip: string };
const lvlCol = (v: number, lo: number, hi: number) => (v <= lo ? '#d9483a' : v <= hi ? '#e6a23a' : '#e6d23a');
function moodles(h: Hud): Moodle[] {
  const o: Moodle[] = [];
  if (h.hunger < 50) o.push({ id: 'food', glyph: 'F', col: lvlCol(h.hunger, 15, 30), tip: 'Hungry' });
  if (h.thirst < 50) o.push({ id: 'water', glyph: 'W', col: lvlCol(h.thirst, 15, 30), tip: 'Thirsty' });
  if (h.stamina < 0.3) o.push({ id: 'sta', glyph: 'S', col: lvlCol(h.stamina * 100, 10, 20), tip: 'Out of breath' });
  if (h.warmth < 70) o.push({ id: 'cold', glyph: 'C', col: lvlCol(h.warmth, 30, 55), tip: 'Cold' });
  if (h.body.wounds.some((w) => w.bleeding)) o.push({ id: 'bleed', glyph: 'B', col: '#d9483a', tip: 'Bleeding' });
  if (h.body.infection > 0) o.push({ id: 'inf', glyph: 'I', col: '#9ac43a', tip: 'Infected' });
  if (h.body.wounds.length) o.push({ id: 'hurt', glyph: 'H', col: '#e6a23a', tip: 'Injured' });
  if (h.hp < 40) o.push({ id: 'hp', glyph: '!', col: '#d9483a', tip: 'Badly hurt' });
  if (h.kg > h.cap * 0.85) o.push({ id: 'load', glyph: 'L', col: '#e6a23a', tip: 'Heavy load' });
  return o;
}
const SHORT: Partial<Record<string, string>> = { canned: 'CAN', water: 'H2O', bandage: 'BAND', bat: 'BAT', pistol: 'GUN', knife: 'KNIFE', axe: 'AXE', crowbar: 'BAR', kit: 'KIT', genset: 'GEN', fuel: 'FUEL', fists: 'FIST' };
function hotbar(h: Hud) {
  const s: { id: string; weapon: boolean; short: string; name: string; count: number; label: string; active: boolean }[] = [];
  for (const [id] of USABLE) s.push({ id, weapon: false, short: SHORT[id] ?? id.toUpperCase().slice(0, 5), name: ITEM_NAMES[id], count: h.inv[id] ?? 0, label: `x${h.inv[id] ?? 0}`, active: false });
  for (const w of WEAPON_IDS) if (h.inv[w as ItemId]) s.push({ id: w, weapon: true, short: SHORT[w] ?? w.toUpperCase().slice(0, 5), name: ITEM_NAMES[w as ItemId], count: 1, label: w === 'pistol' ? `${h.inv.ammo ?? 0}` : '', active: h.weapon === w });
  for (const id of ['kit', 'genset', 'fuel'] as const) if (h.inv[id]) s.push({ id, weapon: false, short: SHORT[id]!, name: ITEM_NAMES[id], count: h.inv[id]!, label: `x${h.inv[id]}`, active: false });
  return s;
}
export function HudView({ hud, ctl }: { hud: Hud; ctl: () => Controller }) {
  const mins = Math.floor(hud.secs / 60);
  const [craftOpen, setCraftOpen] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [packTab, setPackTab] = useState<null | 'items' | 'body' | 'skills'>(null);
  const mapInfo = useRef<MapInfo | null>(null);
  if (mapOpen) mapInfo.current ??= ctl().mapInfo();
  useEffect(() => { // C toggles the crafting panel on a keyboard
    const on = (e: KeyboardEvent) => { if (e.repeat) return; const k = e.key.toLowerCase(); if (k === 'c') setCraftOpen((o) => !o); else if (k === 'n') setMapOpen((o) => !o); else if (k === 'i') setPackTab((t) => (t ? null : 'items')); else if (k === 'tab') { e.preventDefault(); setPackTab((t) => (t ? null : 'items')); } else if (k === 'escape') { setMapOpen(false); setPackTab(null); } };
    window.addEventListener('keydown', on); return () => window.removeEventListener('keydown', on);
  }, []);
  const night = (hud.secs % TUNING.dayLength) / TUNING.dayLength > 0.65;
  return (
    <div style={{ ...mono, position: 'fixed', inset: 0, pointerEvents: 'none' }}>
      <div style={{ position: 'absolute', top: SAFE.top, left: SAFE.left }}>
        <Bar label="Health" v={hud.hp} color="#c4443a" />
        <Bar label="Stamina" v={hud.stamina * 100} color="#8bc34a" />
        <Bar label="Food" v={hud.hunger} color="#c79a3a" />
        <Bar label="Water" v={hud.thirst} color="#3a8fc7" />
        {hud.warmth < 95 && <Bar label="Warmth" v={hud.warmth} color="#c77a3a" />}
        <div>Day {hud.day} {hud.season} {hud.sky} {hud.temp}C{hud.grid ? '' : ' | grid down'} {night ? '(night)' : '(day)'} | {mins} min | kills {hud.kills} | {hud.fps} fps</div>
        {hud.place && <div style={{ color: '#f2e6b8' }}>{hud.place}</div>}
        <button style={{ ...btn, pointerEvents: 'auto', marginTop: 6, padding: '3px 10px', fontSize: 13 }} onClick={() => ctl().toggleMute()}>Sound: {hud.muted ? 'off' : 'on'} (M)</button>
        <button style={{ ...btn, pointerEvents: 'auto', marginTop: 6, marginLeft: 6, padding: '3px 10px', fontSize: 13 }} onClick={() => ctl().cycleQuality()}>Quality: {hud.quality}</button>
        <button style={{ ...btn, pointerEvents: 'auto', marginTop: 6, marginLeft: 6, padding: '3px 10px', fontSize: 13 }} onClick={() => setMapOpen(true)}>Map (N)</button>
      </div>
      <div style={{ position: 'absolute', top: SAFE.top, right: SAFE.right, display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'center' }}>
        {moodles(hud).map((m) => (
          <div key={m.id} title={m.tip} style={{ width: 38, height: 38, borderRadius: 19, background: 'rgba(14,21,19,0.8)', border: `3px solid ${m.col}`, color: m.col, display: 'flex', alignItems: 'center', justifyContent: 'center', font: 'bold 15px monospace' }}>{m.glyph}</div>
        ))}
      </div>
      <div style={{ position: 'absolute', left: SAFE.left, bottom: `max(34px, env(safe-area-inset-bottom))`, display: 'flex', gap: 6, pointerEvents: 'auto' }}>
        {hotbar(hud).map((s, i) => (
          <button key={s.id} disabled={!s.count} title={s.name} style={{ ...btn, width: 58, height: 58, padding: 2, position: 'relative', opacity: s.count ? 1 : 0.4, borderColor: s.active ? '#e6c24a' : '#6c8a7a' }}
            onClick={() => (s.weapon ? ctl().equip(s.id as WeaponId) : ctl().use(s.id as ItemId))}>
            <span style={{ position: 'absolute', left: 4, top: 2, font: '10px monospace', opacity: 0.7 }}>{i + 1}</span>
            <span style={{ font: 'bold 11px monospace', lineHeight: '12px', display: 'block', marginTop: 8 }}>{s.short}</span>
            <span style={{ position: 'absolute', right: 4, bottom: 2, font: '11px monospace' }}>{s.label}</span>
          </button>
        ))}
      </div>
      <div style={{ position: 'absolute', right: `max(24px, env(safe-area-inset-right))`, bottom: `max(28px, env(safe-area-inset-bottom))`, display: 'flex', gap: 16, alignItems: 'flex-end', pointerEvents: 'auto' }}>
        <button style={{ ...btn, width: 64, height: 64, borderColor: packTab ? '#e6c24a' : '#6c8a7a' }} onPointerDown={() => setPackTab((t) => (t ? null : 'items'))}>PACK (I)</button>
        <button style={{ ...btn, width: 64, height: 64, borderColor: craftOpen ? '#e6c24a' : '#6c8a7a' }} onPointerDown={() => setCraftOpen((o) => !o)}>CRAFT (C)</button>
        <button style={{ ...btn, width: 64, height: 64, borderColor: hud.sneak ? '#e6c24a' : '#6c8a7a', background: hud.sneak ? 'rgba(80,70,20,0.85)' : btn.background }} onPointerDown={() => ctl().toggleSneak()}>{hud.sneak ? 'SNEAK ON' : 'SNEAK'}</button>
        <button style={{ ...btn, width: 84, height: 84, borderColor: hud.canLoot || hud.ctx ? '#e6c24a' : '#6c8a7a', opacity: hud.ctx === 'NEED WOOD' ? 0.5 : 1 }}
          onPointerDown={() => ctl().interact()}>{hud.ctx ?? 'LOOT (E)'}</button>
        <button style={{ ...btn, width: 100, height: 100, borderRadius: 50, background: 'rgba(150,40,35,0.8)' }}
          onPointerDown={() => ctl().attackHeld(true)} onPointerUp={() => ctl().attackHeld(false)}
          onPointerCancel={() => ctl().attackHeld(false)} onPointerLeave={() => ctl().attackHeld(false)}>ATTACK</button>
      </div>
      <div style={{ position: 'absolute', left: '50%', top: 80, transform: 'translateX(-50%)', textAlign: 'center', zIndex: 60, pointerEvents: 'none' }}>
        {hud.toasts.map((t) => <div key={t.id} style={{ background: 'rgba(0,0,0,0.6)', padding: '4px 10px', marginBottom: 4, borderRadius: 6 }}>{t.text}</div>)}
      </div>
      {craftOpen && (
        <div style={{ position: 'absolute', right: SAFE.right, bottom: 140, background: 'rgba(14,21,19,0.92)', border: '2px solid #6c8a7a', borderRadius: 12, padding: 10, pointerEvents: 'auto', minWidth: 220 }}>
          <div style={{ marginBottom: 6, fontWeight: 'bold' }}>Craft</div>
          {RECIPES.map((r) => (
            <button key={r.id} disabled={!canCraft(hud.inv, r, { nearFire: hud.nearFire })} style={{ ...btn, display: 'block', width: '100%', textAlign: 'left', marginBottom: 6, padding: '6px 10px', opacity: canCraft(hud.inv, r, { nearFire: hud.nearFire }) ? 1 : 0.45 }} onClick={() => ctl().craft(r.id)}>
              {r.name}<div style={{ font: '11px monospace', opacity: 0.8 }}>{r.station === 'fire' ? 'at a lit fire: ' : ''}needs {Object.entries(r.needs).map(([id, n]) => `${n} ${ITEM_NAMES[id as ItemId]} (have ${hud.inv[id as ItemId] ?? 0})`).join(', ')}</div>
            </button>
          ))}
        </div>
      )}
      {!touchOnly && <div style={{ position: 'absolute', left: SAFE.left, bottom: 8, opacity: 0.7 }}>
        WASD/arrows walk | Shift sprint | X sneak | M mute | Space or click attack | E loot | 1-9 hotbar | Q weapon | C craft | N map | wheel zoom
      </div>}
      {packTab && <PackPanel hud={hud} ctl={ctl} tab={packTab} setTab={setPackTab} />}
      {mapOpen && <RegionMap info={mapInfo.current!} onClose={() => setMapOpen(false)} />}
      {hud.creating && <CharacterScreen ctl={ctl} />}
      {hud.dead && !hud.creating && (
        <div style={{ position: 'absolute', inset: 0, background: 'rgba(30,0,0,0.75)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, pointerEvents: 'auto', animation: 'deadfade 0.8s ease 1.2s both' }}>
          <div style={{ font: 'bold 40px monospace', color: '#e04a3a' }}>YOU DIED</div>
          <div style={{ font: '18px monospace' }}>Survived {hud.day > 1 ? `${hud.day - 1} day(s), ` : ''}{mins} min | {hud.kills} infected killed</div>
          <button style={{ ...btn, padding: '12px 28px', fontSize: 18 }} onClick={() => ctl().restart()}>Restart (R)</button>
        </div>
      )}
    </div>
  );
}
