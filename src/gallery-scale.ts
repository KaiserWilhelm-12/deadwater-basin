// ?gallery=scale: the procedural puppet (P) and the layered Blender figure (L) side by side at the shared world scale,
// against a height ruler, a doorway-height wall, a parked sedan and furniture, in poses and all eight directions.
import { Application, Container, Graphics, Sprite, Text } from 'pixi.js';
import { Animator, AnimInput } from './anim/driver';
import { loadLayers, makeLayered } from './anim/layered';
import { PoseParams } from './anim/pose';
import { loadProps, propSprite } from './anim/propsheet';
import { Puppet } from './anim/puppet';
import { PX_UP } from './anim/scale';
import { CAR_ANCHOR, CAR_SCALE, carFrame, Figure, loadCharAtlases } from './anim/sprites';
import { Appearance, CATALOG, DEFAULT_APPEARANCE, lookOf, randomAppearance } from './sim/appearance';
import { screenDirToWorld, worldToScreen } from './sim/iso';
import { WALL_H } from './world';

interface Cell { fig: Figure; anim: Animator; script: (t: number, dt: number, a: Animator) => Partial<AnimInput>; fx: number; fy: number; weapon: AnimInput['weapon']; t: number }
const B = (id: string) => CATALOG.builds.findIndex((b) => b.id === id);
const seeded = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const loop = (t: number, p: number) => t % p;
const text = (s: string, x: number, y: number, size = 11, fill = 0xe8e8e0) => { const t = new Text({ text: s, style: { fill, fontSize: size, fontFamily: 'monospace' } }); t.position.set(x, y); return t; };

export async function scaleSheet(host: HTMLElement) {
  const male = (build: string): Appearance => ({ ...DEFAULT_APPEARANCE, build: B(build) });
  const female = (build: string): Appearance => ({ ...randomAppearance(seeded(11), 'f'), build: B(build), outer: 'none', hat: 'none', pack: false });
  const people = [male('short'), male('average'), male('tall'), female('short'), female('average'), female('tall')];
  await Promise.all([...people.map(loadLayers), loadCharAtlases(['cars']), loadProps()]);
  const zoom = Number(new URLSearchParams(location.search).get('zoom')) || 1.5;
  const W = 1180, H = 760, app = new Application();
  await app.init({ width: W * zoom, height: H * zoom, background: 0x3a463a, antialias: true });
  app.stage.scale.set(zoom); host.appendChild(app.canvas);
  const world = new Container(); world.sortableChildren = true; app.stage.addChild(world);
  const cells: Cell[] = [];
  const place = (fig: Figure, x: number, y: number, script: Cell['script'] = () => ({}), ang = Math.PI / 2, weapon: AnimInput['weapon'] = 'none') => {
    const w = screenDirToWorld(Math.cos(ang), Math.sin(ang)); fig.container.position.set(x, y); world.addChild(fig.container);
    cells.push({ fig, anim: new Animator('player'), script, fx: w.x, fy: w.y, weapon, t: 0 });
  };
  const ruler = (x0: number, x1: number, base: number) => {
    const g = new Graphics();
    for (const m of [1, 1.5, 1.75, 2]) { g.moveTo(x0, base - m * PX_UP).lineTo(x1, base - m * PX_UP).stroke({ color: 0xffffff, alpha: m === 1.75 ? 0.35 : 0.18, width: 1 }); app.stage.addChild(text(`${m} m`, x0 - 44, base - m * PX_UP - 7, 10, 0xb8c0a8)); }
    g.moveTo(x0, base).lineTo(x1, base).stroke({ color: 0x000000, alpha: 0.4, width: 1 }); world.addChild(g); g.zIndex = -1;
  };

  // 1. heights: P/L pairs for short, average and tall men and women, beside a doorway, a sedan and furniture
  const base1 = 220; ruler(60, W - 10, base1);
  app.stage.addChild(text('?gallery=scale  P = procedural puppet, L = layered Blender figure; one world scale (anim/scale.ts)', 10, 6, 12));
  people.forEach((a, i) => {
    const x = 90 + i * 74;
    place(new Puppet(lookOf(a)), x, base1); place(makeLayered(a), x + 30, base1);
    app.stage.addChild(text(`P L`, x - 6, base1 + 8, 10), text(`${a.sex === 'm' ? 'man' : 'woman'}`, x - 8, base1 + 20, 10), text(CATALOG.builds[a.build].id, x - 8, base1 + 31, 10));
  });
  const wall = new Graphics(), wx = 560, face = (u0: number, u1: number) => { const p0 = worldToScreen(u0, 0), p1 = worldToScreen(u1, 0); return [wx + p0.x, base1 + p0.y - 16, wx + p1.x, base1 + p1.y - 16, wx + p1.x, base1 + p1.y - 16 - WALL_H, wx + p0.x, base1 + p0.y - 16 - WALL_H]; };
  wall.poly(face(0, 0.6)).fill(0x8a7f6c).poly(face(1.5, 2.4)).fill(0x8a7f6c); world.addChild(wall); wall.zIndex = -0.5;
  place(makeLayered(people[1]), wx + 33, base1 + 1);
  app.stage.addChild(text(`doorway / wall ${WALL_H} px = ${(WALL_H / PX_UP).toFixed(2)} m`, wx - 10, base1 + 20, 10));
  const cf = carFrame(0, 1, 0);
  if (cf) { const car = new Sprite(cf.tex); car.anchor.set(CAR_ANCHOR.x, CAR_ANCHOR.y); car.scale.set(cf.mirror ? -CAR_SCALE : CAR_SCALE, CAR_SCALE); car.tint = 0x5b7fa8; car.position.set(790, base1); world.addChild(car); }
  place(makeLayered(people[4]), 860, base1 + 6);
  app.stage.addChild(text('sedan 4.6 m, roof 1.4 m', 730, base1 + 20, 10));
  for (const [name, x] of [['table_A', 960], ['chair_A', 1010], ['bed_A', 1100]] as const) { const s = propSprite(name); if (s) { s.position.set(x, base1); world.addChild(s); } }
  place(makeLayered(people[1]), 985, base1 + 4);
  app.stage.addChild(text('table, chair, bed', 960, base1 + 20, 10));

  // 2. poses, average man: puppet and layered with the same animator input
  const base2 = 420; ruler(60, W - 10, base2);
  const poses: [string, Cell['script'], AnimInput['weapon']][] = [
    ['idle', () => ({}), 'none'], ['sneak', (_t, dt) => ({ moved: 1.7 * dt }), 'none'], ['walk', (_t, dt) => ({ moved: 2.5 * dt }), 'none'],
    ['run', (_t, dt) => ({ moved: 4.4 * dt }), 'none'], ['bat', (t, _dt, a) => { if (loop(t, 1.4) < 0.02) a.trigger('swing'); return {}; }, 'bat'],
    ['pistol', (t, _dt, a) => { if (loop(t, 1.2) < 0.02) a.trigger('shot'); return {}; }, 'pistol'],
    ['death', (t, _dt, a) => { if (loop(t, 3) < 0.02) a.reset(); return { dead: loop(t, 3) > 0.5 }; }, 'none'],
  ];
  poses.forEach(([label, script, weapon], i) => {
    const x = 110 + i * 150, ang = Math.PI * 0.15;
    place(new Puppet(lookOf(people[1])), x, base2, script, ang, weapon); place(makeLayered(people[1]), x + 55, base2, script, ang, weapon);
    app.stage.addChild(text(`${label}: P   L`, x - 20, base2 + 14, 10));
  });

  // 3. eight directions, puppet then layered
  const base3 = 640; ruler(60, W - 10, base3);
  for (let c = 0; c < 8; c++) {
    const x = 100 + c * 132, ang = (c * Math.PI) / 4;
    place(new Puppet(lookOf(people[4])), x, base3, (_t, dt) => ({ moved: 2.5 * dt }), ang); place(makeLayered(people[4]), x + 48, base3, (_t, dt) => ({ moved: 2.5 * dt }), ang);
    app.stage.addChild(text(['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE'][c], x + 14, base3 + 14, 10));
  }

  let last = performance.now();
  app.ticker.add(() => {
    const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now;
    for (const c of cells) {
      c.t += dt;
      const p: PoseParams = c.anim.update(dt, { moved: 0, fx: c.fx, fy: c.fy, weapon: c.weapon, dead: false, ...c.script(c.t, dt, c.anim) });
      c.fig.update(p, c.fx, c.fy);
    }
  });
  return app;
}
