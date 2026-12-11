import { Application, Graphics, Text } from 'pixi.js';
import { Animator, AnimInput } from './anim/driver';
import { Look, SURVIVORS, zombieLook } from './anim/look';
import { PoseParams } from './anim/pose';
import { Puppet } from './anim/puppet';
import { screenDirToWorld } from './sim/iso';

const CELL = 110, DIRS = 8;
type Script = (t: number, dt: number, a: Animator) => Partial<AnimInput>;
interface Row { label: string; kind: 'player' | 'zombie'; look: Look; script: Script; weapon?: 'bat' | 'pistol' | 'none' }

const loop = (t: number, period: number) => t % period;
const PLAYER_ROWS: Row[] = [
  { label: 'idle', kind: 'player', look: SURVIVORS[0], script: () => ({}) },
  { label: 'sneak', kind: 'player', look: SURVIVORS[0], script: (_t, dt) => ({ moved: 1.7 * dt }) },
  { label: 'walk', kind: 'player', look: SURVIVORS[0], script: (_t, dt) => ({ moved: 2.5 * dt }) },
  { label: 'run', kind: 'player', look: SURVIVORS[0], script: (_t, dt) => ({ moved: 4.2 * dt }) },
  { label: 'bat swing', kind: 'player', look: SURVIVORS[0], weapon: 'bat', script: (t, _dt, a) => { if (loop(t, 1.4) < 0.02) a.trigger('swing'); return {}; } },
  { label: 'pistol aim + fire', kind: 'player', look: SURVIVORS[0], weapon: 'pistol', script: (t, _dt, a) => { if (loop(t, 1.2) < 0.02) a.trigger('shot'); return {}; } },
  { label: 'hit reaction', kind: 'player', look: SURVIVORS[0], script: (t, _dt, a) => { if (loop(t, 1.2) < 0.02) a.trigger('hurt'); return {}; } },
  { label: 'death', kind: 'player', look: SURVIVORS[0], script: (t, _dt, a) => { if (loop(t, 3) < 0.02) a.reset(); return { dead: loop(t, 3) > 0.5 }; } },
];
const ZOMBIE_ROWS: Row[] = [
  { label: 'infected shamble', kind: 'zombie', look: zombieLook(0), script: (_t, dt) => ({ moved: 0.9 * dt }) },
  { label: 'infected chase', kind: 'zombie', look: zombieLook(1), script: (_t, dt) => ({ moved: 2.9 * dt, chase: true }) },
  { label: 'infected lunge', kind: 'zombie', look: zombieLook(2), script: (t) => ({ chase: true, wind: loop(t, 1.4) < 0.35 ? 0.35 - loop(t, 1.4) : 0 }) },
  { label: 'infected hit', kind: 'zombie', look: zombieLook(3), script: (t) => ({ stun: loop(t, 1.2) < 0.3 ? 0.3 - loop(t, 1.2) : 0 }) },
  { label: 'infected death', kind: 'zombie', look: zombieLook(4), script: (t, _dt, a) => { if (loop(t, 3) < 0.02) a.reset(); return { dead: loop(t, 3) > 0.5 }; } },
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

/** ?gallery shows every animation in all 8 directions, live. ?gallery=looks shows the character models; ?gallery=scale compares the two character paths at world scale. */
export async function startGallery(host: HTMLElement, mode: string) {
  if (mode === 'icons') return iconSheet(host);
  if (mode === 'scale') return (await import('./gallery-scale')).scaleSheet(host);
  const rows = mode === 'looks' ? lookRows() : [...PLAYER_ROWS, ...ZOMBIE_ROWS];
  const perRow = mode === 'looks' ? 1 : DIRS;
  const cols = mode === 'looks' ? 6 : DIRS;
  const gridRows = mode === 'looks' ? Math.ceil(rows.length / cols) : rows.length;
  const app = new Application();
  const zoom = Number(new URLSearchParams(location.search).get('zoom')) || 1; // ?zoom=2.5 to inspect details
  await app.init({ width: (cols * CELL + 90) * zoom, height: (gridRows * CELL + 20) * zoom, background: 0x3a463a, antialias: true });
  app.stage.scale.set(zoom);
  host.appendChild(app.canvas);
  const cells: { puppet: Puppet; anim: Animator; row: Row; fx: number; fy: number; weapon: 'bat' | 'pistol' | 'none'; t: number }[] = [];
  rows.forEach((row, ri) => {
    const r = mode === 'looks' ? Math.floor(ri / cols) : ri;
    for (let c = 0; c < perRow; c++) {
      const col = mode === 'looks' ? ri % cols : c;
      const ang = mode === 'looks' ? Math.PI / 2 : (c * Math.PI) / 4; // looks face the viewer
      const w = screenDirToWorld(Math.cos(ang), Math.sin(ang));
      const puppet = new Puppet(row.look);
      puppet.container.position.set(90 + col * CELL + CELL / 2, r * CELL + 88);
      app.stage.addChild(puppet.container);
      cells.push({ puppet, anim: new Animator(row.kind, row.look.decay === 2), row, fx: w.x, fy: w.y, weapon: row.weapon ?? 'none', t: 0 });
    }
    const label = new Text({ text: row.label, style: { fill: 0xffffff, fontSize: 11, fontFamily: 'monospace', wordWrap: true, wordWrapWidth: 80 } });
    label.position.set(4, r * CELL + 36); if (mode !== 'looks') app.stage.addChild(label);
    else { label.position.set(90 + (ri % cols) * CELL + 4, r * CELL + 94); label.style.wordWrapWidth = CELL - 8; app.stage.addChild(label); }
  });
  if (mode !== 'looks') for (let c = 0; c < DIRS; c++) {
    const t = new Text({ text: ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE'][c], style: { fill: 0xdddddd, fontSize: 11, fontFamily: 'monospace' } });
    t.position.set(90 + c * CELL + CELL / 2 - 6, 2); app.stage.addChild(t);
  }
  let last = performance.now();
  app.ticker.add(() => {
    const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now;
    for (const c of cells) {
      c.t += dt;
      const extra = c.row.script(c.t, dt, c.anim);
      const input: AnimInput = { moved: 0, fx: c.fx, fy: c.fy, weapon: c.weapon, dead: false, ...extra };
      const p: PoseParams = c.anim.update(dt, input);
      c.puppet.update(p, c.fx, c.fy);
    }
  });
  void Graphics;
  return app;
}
