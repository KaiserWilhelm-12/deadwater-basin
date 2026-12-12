import { Application, Text } from 'pixi.js';
import { Animator, AnimInput } from './anim/driver';
import { INFECTED_LAYER_IDS, LayeredFigure, loadLayers, makeInfectedFigure, makeLayered } from './anim/layered';
import { Look, SURVIVORS, zombieLook } from './anim/look';
import { PoseParams } from './anim/pose';
import { Puppet } from './anim/puppet';
import { Figure, loadCharAtlases } from './anim/sprites';
import { DEFAULT_APPEARANCE, lookOf } from './sim/appearance';
import { screenDirToWorld } from './sim/iso';

const CELL = 110, DIRS = 8;
type Script = (t: number, dt: number, a: Animator) => Partial<AnimInput>;
interface Row { label: string; kind: 'player' | 'zombie'; look: Look; script: Script; weapon?: AnimInput['weapon']; id?: number }

const loop = (t: number, period: number) => t % period;
const ME = lookOf(DEFAULT_APPEARANCE);
const swingEvery = (period: number): Script => (t, _dt, a) => { if (loop(t, period) < 0.02) a.trigger('swing'); return {}; };
const acting = (kind: NonNullable<AnimInput['act']>['kind'], secs: number): Script => (t) => (loop(t, secs + 0.6) < secs ? { act: { kind, k: loop(t, secs + 0.6) / secs } } : {}); // act, then a beat of rest to show the blend out
const PLAYER_ROWS: Row[] = [
  { label: 'idle', kind: 'player', look: SURVIVORS[0], script: () => ({}) },
  { label: 'sneak', kind: 'player', look: SURVIVORS[0], script: (_t, dt) => ({ moved: 1.7 * dt }) },
  { label: 'walk', kind: 'player', look: SURVIVORS[0], script: (_t, dt) => ({ moved: 2.5 * dt }) },
  { label: 'run', kind: 'player', look: SURVIVORS[0], script: (_t, dt) => ({ moved: 4.2 * dt }) },
  { label: 'bat swing', kind: 'player', look: SURVIVORS[0], weapon: 'bat', script: (t, _dt, a) => { if (loop(t, 1.4) < 0.02) a.trigger('swing'); return {}; } },
  { label: 'pistol aim + fire', kind: 'player', look: SURVIVORS[0], weapon: 'pistol', script: (t, _dt, a) => { if (loop(t, 1.2) < 0.02) a.trigger('shot'); return {}; } },
  { label: 'hit reaction', kind: 'player', look: SURVIVORS[0], script: (t, _dt, a) => { if (loop(t, 1.2) < 0.02) a.trigger('hurt'); return {}; } },
  { label: 'death', kind: 'player', look: SURVIVORS[0], script: (t, _dt, a) => { if (loop(t, 3) < 0.02) a.reset(); return { dead: loop(t, 3) > 0.5 }; } },
  { label: 'punch', kind: 'player', look: ME, weapon: 'none', script: swingEvery(1.0) },
  { label: 'knife stab', kind: 'player', look: ME, weapon: 'knife', script: swingEvery(1.0) },
  { label: 'axe chop', kind: 'player', look: ME, weapon: 'axe', script: swingEvery(1.6) },
  { label: 'crowbar', kind: 'player', look: ME, weapon: 'crowbar', script: swingEvery(1.4) },
  { label: 'reload', kind: 'player', look: ME, weapon: 'pistol', script: acting('reload', 1.6) },
  { label: 'eat / drink', kind: 'player', look: ME, script: acting('eat', 2.5) },
  { label: 'bandage (kneel)', kind: 'player', look: ME, script: acting('bandage', 3) },
  { label: 'craft (bench)', kind: 'player', look: ME, script: acting('craft', 3) },
  { label: 'search (reach)', kind: 'player', look: ME, script: acting('search', 1.5) },
  { label: 'get in a car', kind: 'player', look: ME, script: acting('enter', 0.7) },
  { label: 'limp (leg)', kind: 'player', look: ME, script: (_t, dt) => ({ moved: 1.6 * dt, legHurt: 1 }) },
  { label: 'broken arm', kind: 'player', look: ME, script: (_t, dt) => ({ moved: 2.2 * dt, armHurt: true }) },
  { label: 'overloaded', kind: 'player', look: ME, script: (_t, dt) => ({ moved: 2.0 * dt, carry: 1 }) },
];
const ZOMBIE_ROWS: Row[] = [
  { label: 'infected shamble', kind: 'zombie', look: zombieLook(0), id: 0, script: (_t, dt) => ({ moved: 0.9 * dt }) },
  { label: 'infected chase', kind: 'zombie', look: zombieLook(1), id: 1, script: (_t, dt) => ({ moved: 2.9 * dt, chase: true }) },
  { label: 'infected lunge', kind: 'zombie', look: zombieLook(2), id: 2, script: (t) => ({ chase: true, wind: loop(t, 1.4) < 0.35 ? 0.35 - loop(t, 1.4) : 0 }) },
  { label: 'infected hit', kind: 'zombie', look: zombieLook(3), id: 3, script: (t) => ({ stun: loop(t, 1.2) < 0.3 ? 0.3 - loop(t, 1.2) : 0 }) },
  { label: 'infected death', kind: 'zombie', look: zombieLook(4), id: 4, script: (t, _dt, a) => { if (loop(t, 3) < 0.02) a.reset(); return { dead: loop(t, 3) > 0.5 }; } },
];

function lookRows(): Row[] {
  const rows: Row[] = [];
  for (let i = 0; i < SURVIVORS.length; i++) rows.push({ label: SURVIVORS[i].name, kind: 'player', look: SURVIVORS[i], script: (_t, dt) => ({ moved: 2.5 * dt }) });
  for (let id = 0; id < 18; id++) { // 6 archetypes x 3 decay/size variants, forced decay for the sheet
    const base = { ...zombieLook(id), decay: Math.floor(id / 6) as 0 | 1 | 2 };
    rows.push({ label: `${base.name} d${base.decay}`, kind: 'zombie', look: base, script: (_t, dt) => ({ moved: 0.9 * dt }) });
  }
  return rows;
}

/** ?gallery=icons: every UI icon at 1x, 2x and 3x on the panel colour, to eyeball them together. */
async function iconSheet(host: HTMLElement) {
  const { ICONS, iconUrl } = await import('./ui/icons');
  host.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fill,150px);gap:6px;padding:10px;background:#1b1f19;color:#8e927c;font:11px monospace';
  for (const id of Object.keys(ICONS)) {
    const cell = document.createElement('div');
    cell.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:3px;padding:6px;background:#0b0d0a;border:1px solid #3d4435';
    const row = document.createElement('div'); row.style.cssText = 'display:flex;align-items:end;gap:6px';
    for (const z of [16, 32, 48]) { const im = new Image(z, z); im.src = iconUrl(id); im.style.imageRendering = 'pixelated'; row.appendChild(im); }
    cell.append(row, id);
    host.appendChild(cell);
  }
}

/**
 * ?gallery shows every animation in all 8 directions, live, with controls: the procedural or the layered (Blender) path,
 * pause and speed. A layered cell whose pose has no Blender clip is drawn by the procedural rig and says so in red.
 * ?gallery=looks shows the character models; ?gallery=scale compares the two paths at world scale.
 */
export async function startGallery(host: HTMLElement, mode: string) {
  if (mode === 'icons') return iconSheet(host);
  if (mode === 'scale') return (await import('./gallery-scale')).scaleSheet(host);
  const looks = mode === 'looks';
  const rows = looks ? lookRows() : [...PLAYER_ROWS, ...ZOMBIE_ROWS];
  const perRow = looks ? 1 : DIRS, cols = looks ? 6 : DIRS;
  const gridRows = looks ? Math.ceil(rows.length / cols) : rows.length;
  const q = new URLSearchParams(location.search);
  const zoom = Number(q.get('zoom')) || 1; // ?zoom=2.5 to inspect details
  let path: 'procedural' | 'layered' = q.get('path') === 'layered' ? 'layered' : 'procedural', paused = false, speed = 1;
  if (!looks) await Promise.all([loadLayers(DEFAULT_APPEARANCE), loadCharAtlases(INFECTED_LAYER_IDS)]);
  const bar = document.createElement('div');
  bar.style.cssText = 'position:sticky;top:0;z-index:2;display:flex;gap:6px;align-items:center;padding:6px 10px;background:#1b1f19;color:#e8e8e0;font:13px monospace';
  host.appendChild(bar);
  const app = new Application();
  await app.init({ width: (cols * CELL + 90) * zoom, height: (gridRows * CELL + 20) * zoom, background: 0x3a463a, antialias: true });
  app.stage.scale.set(zoom);
  host.appendChild(app.canvas);
  const cells: { fig: Figure; anim: Animator; row: Row; fx: number; fy: number; weapon: AnimInput['weapon']; t: number; x: number; y: number; gap: Text }[] = [];
  const figureFor = (row: Row): Figure => {
    if (path === 'procedural' || looks) return new Puppet(row.look);
    if (row.kind === 'zombie') return makeInfectedFigure(row.look, row.id ?? 0) ?? new Puppet(row.look);
    return makeLayered(DEFAULT_APPEARANCE);
  };
  rows.forEach((row, ri) => {
    const r = looks ? Math.floor(ri / cols) : ri;
    for (let c = 0; c < perRow; c++) {
      const col = looks ? ri % cols : c;
      const ang = looks ? Math.PI / 2 : (c * Math.PI) / 4; // looks face the viewer
      const w = screenDirToWorld(Math.cos(ang), Math.sin(ang)), x = 90 + col * CELL + CELL / 2, y = r * CELL + 88;
      const gap = new Text({ text: '', style: { fill: 0xff7a6a, fontSize: 9, fontFamily: 'monospace', wordWrap: true, wordWrapWidth: CELL - 10 } });
      gap.position.set(x - CELL / 2 + 4, y + 4); app.stage.addChild(gap);
      cells.push({ fig: new Puppet(row.look), anim: new Animator(row.kind, row.look.decay === 2), row, fx: w.x, fy: w.y, weapon: row.weapon ?? 'none', t: 0, x, y, gap });
    }
    const label = new Text({ text: row.label, style: { fill: 0xffffff, fontSize: 11, fontFamily: 'monospace', wordWrap: true, wordWrapWidth: 80 } });
    label.position.set(4, r * CELL + 36); if (!looks) app.stage.addChild(label);
    else { label.position.set(90 + (ri % cols) * CELL + 4, r * CELL + 94); label.style.wordWrapWidth = CELL - 8; app.stage.addChild(label); }
  });
  const build = () => { for (const c of cells) { c.fig.destroy(); c.fig = figureFor(c.row); c.fig.container.position.set(c.x, c.y); app.stage.addChildAt(c.fig.container, 0); c.anim.reset(); c.t = 0; c.gap.text = ''; } };
  build();
  const btn = (label: string, on: () => void) => { const b = document.createElement('button'); b.textContent = label; b.style.cssText = 'font:13px monospace;padding:6px 10px;min-height:36px'; b.onclick = () => { on(); paint(); }; bar.appendChild(b); return b; };
  const bProc = btn('Procedural', () => { path = 'procedural'; build(); }), bLay = btn('Layered', () => { path = 'layered'; build(); });
  const bPause = btn('Pause', () => { paused = !paused; });
  const speeds = [0.25, 0.5, 1, 2].map((v) => [v, btn(`${v}x`, () => { speed = v; })] as const);
  const note = document.createElement('span'); note.textContent = ' red text: no Blender clip for that pose, drawn by the procedural rig at the same scale'; bar.appendChild(note);
  const paint = () => {
    bProc.style.outline = path === 'procedural' ? '2px solid #e0b040' : ''; bLay.style.outline = path === 'layered' ? '2px solid #e0b040' : '';
    bPause.textContent = paused ? 'Play' : 'Pause'; for (const [v, b] of speeds) b.style.outline = v === speed ? '2px solid #e0b040' : '';
    bProc.disabled = bLay.disabled = looks;
  };
  paint();
  if (!looks) for (let c = 0; c < DIRS; c++) {
    const t = new Text({ text: ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE'][c], style: { fill: 0xdddddd, fontSize: 11, fontFamily: 'monospace' } });
    t.position.set(90 + c * CELL + CELL / 2 - 6, 2); app.stage.addChild(t);
  }
  let last = performance.now();
  app.ticker.add(() => {
    const now = performance.now(), dt = paused ? 0 : (Math.min(0.05, (now - last) / 1000) * speed); last = now;
    if (paused) return;
    for (const c of cells) {
      c.t += dt;
      const extra = c.row.script(c.t, dt, c.anim);
      const input: AnimInput = { moved: 0, fx: c.fx, fy: c.fy, weapon: c.weapon, dead: false, ...extra };
      const p: PoseParams = c.anim.update(dt, input);
      c.fig.update(p, c.fx, c.fy);
      const gap = c.fig instanceof LayeredFigure && c.fig.gap ? `procedural: no ${c.fig.gap} clip` : '';
      if (c.gap.text !== gap) c.gap.text = gap;
    }
  });
  return app;
}
