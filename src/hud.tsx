import { CSSProperties, useEffect, useRef, useState } from 'react';
import type { Controller, Hud, MapInfo } from './game';
import { canCraft } from './sim/craft';
import { CreatorScreen } from './creator';
import { SKILL_NAMES } from './sim/skills';
import { ITEM_NAMES, ITEMS, ItemId, RECIPES, WeaponId } from './sim/items';
import { store } from './store';
import './ui/theme.css';
import './ui/hud/hud.css';
import { InfoLine, Moodles, StatusPanel } from './ui/hud/Status';
import { Hotbar } from './ui/hud/Hotbar';
import { ActionBar, Prompt, touchOnly, UtilityBar } from './ui/hud/Actions';
import { Toasts, useWarnings } from './ui/hud/Notices';

const btn: CSSProperties = {
  background: 'rgba(20,28,25,0.8)', color: '#e6efe9', border: '2px solid #6c8a7a', borderRadius: 12,
  font: 'bold 14px monospace', touchAction: 'none', userSelect: 'none', minHeight: 44, minWidth: 44, // iPad finger-sized targets
};
const SAFE = { top: 'max(8px, env(safe-area-inset-top))', right: 'max(8px, env(safe-area-inset-right))', bottom: 'max(14px, env(safe-area-inset-bottom))', left: 'max(8px, env(safe-area-inset-left))' };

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

const FPS_KEY = 'deadwater.fps';

export function HudView({ hud, ctl }: { hud: Hud; ctl: () => Controller }) {
  const mins = Math.floor(hud.secs / 60);
  const [craftOpen, setCraftOpen] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [packTab, setPackTab] = useState<null | 'items' | 'body' | 'skills'>(null);
  const [showFps, setShowFps] = useState(() => store.getItem(FPS_KEY) !== '0');
  const warnings = useWarnings(hud);
  const mapInfo = useRef<MapInfo | null>(null);
  if (mapOpen) mapInfo.current ??= ctl().mapInfo();
  useEffect(() => { // C craft, N map, I or Tab pack, Esc closes; the rest of the keys live in game.ts
    const on = (e: KeyboardEvent) => { if (e.repeat) return; const k = e.key.toLowerCase(); if (k === 'c') setCraftOpen((o) => !o); else if (k === 'n') setMapOpen((o) => !o); else if (k === 'i') setPackTab((t) => (t ? null : 'items')); else if (k === 'tab') { e.preventDefault(); setPackTab((t) => (t ? null : 'items')); } else if (k === 'escape') { setMapOpen(false); setPackTab(null); } };
    window.addEventListener('keydown', on); return () => window.removeEventListener('keydown', on);
  }, []);
  const toggleFps = () => setShowFps((v) => { store.setItem(FPS_KEY, v ? '0' : '1'); return !v; });
  return (
    <div className="hud dw">
      <div className="hud-tl">
        <StatusPanel hud={hud} />
        <InfoLine hud={hud} showFps={showFps} toggleFps={toggleFps} />
        {hud.place && <div className="hud-place">{hud.place}</div>}
      </div>
      <div className="hud-tr">
        <UtilityBar hud={hud} ctl={ctl} openMap={() => setMapOpen(true)} />
        <Moodles hud={hud} />
      </div>
      <Hotbar hud={hud} ctl={ctl} />
      <ActionBar hud={hud} ctl={ctl} pack={!!packTab} craft={craftOpen} togglePack={() => setPackTab((t) => (t ? null : 'items'))} toggleCraft={() => setCraftOpen((o) => !o)} />
      <Prompt hud={hud} />
      <Toasts hud={hud} warnings={warnings} />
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
      {!touchOnly && <div className="hud-keys">WASD move · Shift sprint · X sneak · Space or click attack · E use · 1-9 hotbar · Q weapon · I pack · C craft · N map · M mute · wheel zoom</div>}
      {packTab && <PackPanel hud={hud} ctl={ctl} tab={packTab} setTab={setPackTab} />}
      {mapOpen && <RegionMap info={mapInfo.current!} onClose={() => setMapOpen(false)} />}
      {hud.creating && <CreatorScreen ctl={ctl} />}
      {hud.dead && !hud.creating && (
        <div className="hud-dead">
          <h1>You died</h1>
          <p>Survived {hud.day > 1 ? `${hud.day - 1} day(s), ` : ''}{mins} min · {hud.kills} infected killed</p>
          <button className="dw-btn primary" onClick={() => ctl().restart()}>Restart <span className="dw-kbd">R</span></button>
        </div>
      )}
    </div>
  );
}
