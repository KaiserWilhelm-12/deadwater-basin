import { store } from './store';
import { Application, Assets, Container, Graphics, Sprite, Texture } from 'pixi.js';
import { flattenLayers } from './pixiutil';
import { EntityLayer } from './entities';
import { Input, ZOOM_MIN_BY_QUALITY } from './input';
import { screenDirToWorld, screenToWorld, worldToScreen } from './sim/iso';
import { ItemId, TUNING, WeaponId, WEAPON_IDS } from './sim/items';
import { buildingAtTile, GameMap, generateMap, insideBuilding, tileAt, Tile } from './sim/map';
import type { RegionData } from './sim/region';
import { RegionWorld } from './sim/worldgen';
import { FRONT_RANGE_SEED } from './sim/regionSeed';
import { buildMapImage } from './regionmap';
import { inSafehouse } from './sim/base';
import { Character, createState, loadSave, GameState, repairPositions, serialize } from './sim/state';
import { capacity, carried, containerNear, darkness, dayNumber, dropItem, equip, step, takeFrom, useItem } from './sim/step';
import { powerOn } from './sim/utilities';
import { airTemp, precip, skyAt } from './sim/weather';
import { crateMove, crateNear, dayOf, nearFire, SEASONS, seasonOf } from './sim/homestead';
import { isBleeding, PART_NAMES, WOUND_DEF } from './sim/body';
import { SKILL_NAMES, SKILLS, TRAITS, xpFor } from './sim/skills';
import { playerNoise } from './sim/zombie';
import { Animator } from './anim/driver';
import { SURVIVORS } from './anim/look';
import { INFECTED_LAYER_IDS, loadLayers, makeSurvivorFigure } from './anim/layered';
import { craft } from './sim/craft';
import { applyBarricades, contextAction, placeCars } from './sim/base';
import { BaseLayer } from './baselayer';
import { loadProps } from './anim/propsheet';
import { type Figure, makeFigure, loadCharAtlases, survivorAtlases, INFECTED_ATLASES } from './anim/sprites';
import { Interp } from './interp';
import { Atmosphere } from './atmosphere';
import { Sfx } from './audio';
import { ChunkWorld, GroundTex } from './world';

const PIXEL_BUDGET = 1.7e6;
const PRESETS: Record<string, number> = { battery: 0.65, balanced: 0.78, high: 1 };
const NO_FIRES: { x: number; y: number; r: number }[] = [];
const SAVE_KEY = 'deadwater.save.v1';
const QUALITY_KEY = 'deadwater.quality';
const SHAKE_SECS = 0.12, SHAKE_PX = 4;

export interface Hud {
  hp: number; stamina: number; hunger: number; thirst: number; inv: Partial<Record<ItemId, number>>; weapon: WeaponId;
  day: number; kills: number; dead: boolean; secs: number; canLoot: boolean; ctx: string | null; fps: number; zoom: number;
  toasts: { id: number; text: string }[]; resumed: boolean; muted: boolean; sneak: boolean; quality: string;
  place: string; attribution: string; creating: boolean;
  body: { wounds: { part: string; kind: string; dressed: boolean; bleeding: boolean; splinted: boolean }[]; infection: number; numb: boolean };
  skills: { id: string; name: string; lvl: number; frac: number }[]; traits: string[]; kg: number; cap: number; cond: Record<string, number | undefined>;
  container: { id: number; items: Partial<Record<ItemId, number>> } | null;
  crate: { id: number; items: Partial<Record<ItemId, number>>; kind: string } | null; grid: boolean; nearFire: boolean; sky: string; temp: number; warmth: number; season: string; day28: number;
}
export interface MapInfo {
  img: HTMLCanvasElement; size: number; places: { kind: string; name: string; x: number; y: number }[];
  player: () => { x: number; y: number; fx: number; fy: number }; seen: () => Record<string, 1>; cars: () => { x: number; y: number }[]; attribution: string;
}
export interface Controller {
  toggleMute(): void; use(id: ItemId): void; equip(w: WeaponId): void; craft(id: string): void; toggleSneak(): void; cycleQuality(): void; interact(): void; attackHeld(on: boolean): void; restart(): void; mapInfo(): MapInfo;
  create(ch: Character): void; take(cid: number, id: ItemId): void; crateMove(id: ItemId, toCrate: boolean): void; drop(id: ItemId): void;
}

/** The nearest named place within reach, for the location readout. */
function placeName(m: GameMap, x: number, y: number): string {
  const sector = m.id ? `${String.fromCharCode(65 + Math.min(19, Math.floor(x / 256)))}${Math.min(20, Math.floor(y / 256) + 1)}` : '';
  let best = '', bd = 26;
  for (const p of m.places ?? []) { const d = Math.hypot(p.x - x, p.y - y); if (d < bd) { bd = d; best = p.name; } }
  const bld = buildingAtTile(m, x, y);
  if (bld?.name) return `${sector} · ${bld.name}${best ? ` · ${best}` : ''}`;
  return sector ? `${sector} · ${best}` : best;
}

export async function startGame(host: HTMLElement, onHud: (h: Hud) => void): Promise<{ app: Application; ctl: Controller }> {
  // Render-resolution preset: ?q= wins, then the saved choice (the installed app has no address bar), then balanced
  const quality = new URLSearchParams(location.search).get('q') ?? store.getItem(QUALITY_KEY) ?? 'balanced';
  const dpr = window.devicePixelRatio || 1;
  const scale = quality === 'balanced' && dpr <= 1.5 ? 1 : PRESETS[quality] ?? PRESETS.balanced; // 0.85 of a 1x screen is a blurry fractional scale
  // Pixel budget: fill-rate is what costs on a tablet GPU, so the backing store never exceeds ~1.7 megapixels at the start (an iPad 10 at 0.78 would be 2.3)
  const budget = (sc: number) => Math.min(Math.min(window.devicePixelRatio || 1, 2) * sc, Math.sqrt(PIXEL_BUDGET / Math.max(1, window.innerWidth * window.innerHeight)));
  const app = new Application();
  await app.init({
    resizeTo: window, background: 0x0e1513, antialias: false,
    resolution: budget(scale), autoDensity: true, preference: 'webgl',
  });
  host.appendChild(app.canvas);

  const qp = new URLSearchParams(location.search);
  let map: GameMap, rw: RegionWorld | null = null;
  if (qp.get('map') === 'town') map = generateMap();
  else {
    let data: RegionData = FRONT_RANGE_SEED;
    try { const r = await fetch(`${import.meta.env.BASE_URL}region/front-range.json`); if (r.ok) data = (await r.json()) as RegionData; } catch { /* no imported extract: the hand-authored sketch is used */ }
    rw = new RegionWorld(data); map = rw.asMap();
  }
  const mapImg = rw ? buildMapImage(rw) : document.createElement('canvas');
  const tex: GroundTex = {};
  await loadCharAtlases([...INFECTED_ATLASES, ...INFECTED_LAYER_IDS]);
  await loadProps();
  await Promise.all((['asphalt', 'moss', 'gravel', 'water'] as const).map(async (n) => {
    try { const t = await Assets.load(`${import.meta.env.BASE_URL}tex/${n}.png`); t.source.addressMode = 'repeat'; tex[n] = t; } catch { /* flat colours are the fallback */ }
  }));
  const cw = new ChunkWorld(map, tex);
  const { objects, roofs } = cw;
  const world = new Container();
  world.addChild(cw.ground, objects);
  const ents = new EntityLayer(objects);
  const baseLayer = new BaseLayer(objects);
  const ip = new Interp();
  const night = new Sprite(Texture.WHITE); // one reused full-screen sprite: grade, dusk glow and hurt flash are flattened into its tint and alpha
  const ui = new Graphics();
  const atmos = new Atmosphere(app, world, PRESETS[quality] ? quality : 'balanced', qp.get('rain') !== '0'); // the resolved preset: the installed app has no ?q= and keeps its choice in storage
  cw.onLoad = (k, c) => atmos.addChunk(k, c); cw.onUnload = (k) => atmos.removeChunk(k);
  app.stage.addChild(world, atmos.fog, atmos.rain, atmos.darkSprite, night, atmos.lights, atmos.vignette, ui);

  const input = new Input(app.canvas);
  input.zoomMin = ZOOM_MIN_BY_QUALITY[PRESETS[quality] ? quality : 'balanced']; input.zoom = Math.max(input.zoom, input.zoomMin);
  const sfx = new Sfx();
  const unlock = () => sfx.start(); // browsers only allow audio after a user gesture
  window.addEventListener('pointerdown', unlock); window.addEventListener('keydown', unlock);
  const loaded = loadSave(store.getItem(SAVE_KEY));
  if (loaded.backup) { store.setItem(SAVE_KEY + '.backup', loaded.backup); store.removeItem(SAVE_KEY); } // keep an unreadable save instead of losing it
  const saved0 = loaded.state;
  const saved = saved0 && saved0.map === (map.id ?? 'town') ? saved0 : null; // a save from another map cannot be loaded onto this one
  let s: GameState = saved ?? createState(map, (Date.now() & 0x7fffffff) | 1);
  if (saved) repairPositions(saved, map);
  if (saved && !map.id && saved.cars.length === 0) placeCars(saved, map); // saves from before vehicles
  applyBarricades(s, map);
  const resumed = !!saved;
  let creating = !saved && !/[?&]char=skip/.test(location.search); // new games start at the character screen
  if (import.meta.env.DEV) (window as unknown as { __dw: () => GameState }).__dw = () => s; // test hook
  if (import.meta.env.DEV) (window as unknown as { __dwm: GameMap }).__dwm = map;
  if (import.meta.env.DEV) (window as unknown as { __dwapp: Application; __dwobjects: Container }).__dwapp = app;
  if (import.meta.env.DEV) (window as unknown as { __dwr: () => { x: number; y: number } }).__dwr = () => ({ x: pPuppet.container.x, y: pPuppet.container.y });
  const lookOf = () => SURVIVORS[s.player.look] ?? SURVIVORS[0];
  /** The player's figure: layered Blender sprites from the creator, or the numbered survivor for older saves. */
  const buildFigure = async (): Promise<Figure> => {
    const a = s.player.app; if (a) { await loadLayers(a); return makeSurvivorFigure(a); }
    await loadCharAtlases(survivorAtlases(lookOf())); return makeFigure(lookOf());
  };
  const pAnim = new Animator('player');
  let pPuppet = await buildFigure();
  objects.addChild(pPuppet.container);
  const setLook = () => { void buildFigure().then((f) => { pPuppet.destroy(); pPuppet = f; objects.addChild(pPuppet.container); pAnim.reset(); }); };
  let pLX = s.player.x, pLY = s.player.y;
  let cam = worldToScreen(s.player.x, s.player.y);
  { const ct = screenToWorld(cam.x, cam.y); cw.update(ct.x, ct.y, 40, Infinity); } // first frame: everything near the start, built up front
  let lookX = 0, lookY = 0, carZ = 1;
  let slowN = 0, dyn = 1, wasCreating = false, wasDriving = false, engineOn = false, fireT = 0, bashT = 0, lastBarHp = 0, lastBarN = 0;
  let acc = 0, frames = 0, fpsAcc = 0, fps = 0, hudAcc = 0, saveAcc = 0, toastId = 0;
  let toasts: { id: number; text: string; t: number }[] = [];
  let interactQ = false, flash = 0, shakeT = 0, lastX = s.player.x, lastY = s.player.y, stride = 0, groanT = 6;
  const toast = (text: string) => { toasts = [...toasts.slice(-3), { id: toastId++, text, t: 3 }]; };
  let saveWarned = false;
  const save = () => {
    if (s.dead) { store.removeItem(SAVE_KEY); return; }
    if (rw) s.edits = rw.exportDiffs();
    if (!store.setItem(SAVE_KEY, serialize(s)) && !saveWarned) { saveWarned = true; toast('Cannot save: browser storage is full or blocked. Progress is lost if you close the game.'); }
  };

  const ctl: Controller = {
    toggleMute: () => sfx.setMuted(!sfx.muted),
    use: (id) => { for (const e of useItem(s, id, map)) if (e.t === 'msg') toast(e.text); },
    equip: (w) => equip(s, w),
    take: (cid, id) => { takeFrom(s, cid, id); },
    drop: (id) => { dropItem(s, id); },
    crateMove: (id, toCrate) => { const c = crateNear(s); if (c) crateMove(s, c.id, id, toCrate); },
    craft: (id) => { for (const e of craft(s, id)) if (e.t === 'msg') toast(e.text); },
    cycleQuality: () => { const k = Object.keys(PRESETS); store.setItem(QUALITY_KEY, k[(k.indexOf(quality) + 1) % k.length]); persist(); location.href = location.pathname; }, // reload applies the new resolution; the save is written first
    toggleSneak: () => { input.sneakTouch = !input.sneakTouch; },
    interact: () => { interactQ = true; },
    attackHeld: (on) => { input.touchAttack = on; },
    mapInfo: () => ({ img: mapImg, size: map.size, places: map.places ?? [], player: () => ({ x: s.player.x, y: s.player.y, fx: s.player.fx, fy: s.player.fy }), seen: () => s.seen ?? {}, cars: () => s.cars, attribution: map.attribution ?? '' }),
    create: (ch) => { s = createState(map, (Date.now() & 0x7fffffff) | 1, ch); applyBarricades(s, map); creating = false; toasts = []; ents.reset(); baseLayer.reset(); setLook(); },
    restart: () => { creating = true; s = createState(map, (Date.now() & 0x7fffffff) | 1); store.removeItem(SAVE_KEY); toasts = []; ents.reset(); baseLayer.reset(); setLook(); },
  };
  const hotkeys: Record<string, () => void> = {
    e: ctl.interact, '1': () => ctl.use('canned'), '2': () => ctl.use('water'), '3': () => ctl.use('bandage'),
    ...Object.fromEntries([4, 5, 6, 7, 8, 9].map((n) => [String(n), () => { const slots: [string, boolean][] = [...WEAPON_IDS.filter((w) => (s.inv[w as ItemId] ?? 0) > 0).map((w) => [w, true] as [string, boolean]), ...(['kit', 'genset', 'fuel'] as const).filter((i) => (s.inv[i] ?? 0) > 0).map((i) => [i, false] as [string, boolean])]; const sl = slots[n - 4]; if (sl) { if (sl[1]) ctl.equip(sl[0] as WeaponId); else ctl.use(sl[0] as ItemId); } }])),
    m: ctl.toggleMute, q: () => { const o = ['fists' as WeaponId, ...WEAPON_IDS.filter((w) => (s.inv[w as ItemId] ?? 0) > 0)]; ctl.equip(o[(o.indexOf(s.weapon) + 1) % o.length] as any); }, r: () => s.dead && ctl.restart(),
  };
  input.onKey = (k) => hotkeys[k]?.();
  const persist = () => save();
  document.addEventListener('visibilitychange', persist);
  window.addEventListener('pagehide', persist);

  const handle = (ev: ReturnType<typeof step>) => {
    for (const e of ev) {
      if (e.t === 'swing') { sfx.swing(); pAnim.trigger('swing'); }
      else if (e.t === 'hit') { sfx.hit(); ents.hit(e.x, e.y); }
      else if (e.t === 'kill') sfx.kill();
      else if (e.t === 'lunge') { const z = s.zombies.find((q) => q.id === e.id); if (z) sfx.zombieAttack(Math.hypot(z.x - s.player.x, z.y - s.player.y), (z.x - s.player.x) / 12); }
      else if (e.t === 'smash') { sfx.windowSmash(); }
      else if (e.t === 'pulse') sfx.pulse(e.kind, Math.hypot(e.x - s.player.x, e.y - s.player.y));
      else if (e.t === 'alert') sfx.groan(Math.hypot(e.x - s.player.x, e.y - s.player.y), (e.x - s.player.x) / 12);
      if (e.t === 'loot') {
        sfx.loot();
        const txt = Object.entries(e.items).map(([k, n]) => `${n}x ${k}`).join(', ');
        toast(txt ? `Found ${txt}` : 'Empty');
      } else if (e.t === 'msg') { toast(e.text); if (e.text.startsWith('Used')) sfx.use(); }
      else if (e.t === 'shot') { ents.tracer(e.x0, e.y0, e.x1, e.y1); sfx.shot(); pAnim.trigger('shot'); }
      else if (e.t === 'hurt') { flash = 0.35; shakeT = SHAKE_SECS; sfx.hurt(); pAnim.trigger('hurt'); }
      else if (e.t === 'death') { toast('You died'); save(); sfx.death(); }
    }
  };

  const perf = { js: [] as number[], sim: [] as number[], chunk: [] as number[] };
  if (import.meta.env.DEV) (window as unknown as { __dwperf: typeof perf }).__dwperf = perf;
  app.ticker.add((t) => {
    const tf0 = performance.now();
    const frameDt = Math.min(t.deltaMS / 1000, 0.1);
    acc += frameDt;
    if (creating) acc = 0;
    if (creating !== wasCreating) { wasCreating = creating; app.ticker.maxFPS = creating ? 8 : 0; } // the world is hidden behind the creator: do not burn battery drawing it
    let guard = 5; // clamp steps per frame so a stall cannot spiral
    while (acc >= TUNING.dt && guard-- > 0) {
      const ts0 = performance.now();
      ip.snap(s);
      const d = input.direction();
      const w = screenDirToWorld(d.x, d.y);
      const mag = Math.min(1, Math.hypot(d.x, d.y));
      handle(step(s, map, { mx: w.x * mag, my: w.y * mag, attack: input.attackHeld, interact: interactQ }));
      interactQ = false;
      acc -= TUNING.dt;
      perf.sim.push(performance.now() - ts0);
    }
    if (guard <= 0) acc = 0;
    ip.alpha = Math.min(1, acc / TUNING.dt);
    const p = s.player;
    const rp = { ...ip.at('p', p) }; // where the player is drawn this frame
    const moved = Math.hypot(rp.x - lastX, rp.y - lastY); lastX = rp.x; lastY = rp.y;
    if (!s.dead && moved > 0 && moved < 1) { // ignore teleports (restart/load)
      stride += moved;
      const mag = Math.min(1, Math.hypot(input.direction().x, input.direction().y));
      if (stride >= (mag > 0.7 ? 0.8 : 0.6)) { stride = 0; const tl = tileAt(map, p.x, p.y); sfx.footstep(playerNoise(mag), tl === Tile.Floor ? 'wood' : tl === Tile.Road ? 'concrete' : 'grass'); }
    }
    // vehicle, campfire and barricade sounds: all driven from state, so they also work after a load
    if ((p.driving > 0) !== wasDriving) { wasDriving = p.driving > 0; sfx.carDoor(); }
    if (wasDriving) { const car = s.cars.find((c) => c.id === p.driving); sfx.setEngine(!!car, car ? Math.min(1, Math.abs(car.speed) / 12) : 0); } else if (engineOn) sfx.setEngine(false);
    engineOn = wasDriving;
    { const drv = wasDriving ? s.cars.find((c) => c.id === p.driving) : undefined; sfx.setMotor(drv ? Math.min(1, Math.abs(drv.speed) / TUNING.carSpeed) : null); }
    { let gd = Infinity; for (const g of s.generators) if (g.on) gd = Math.min(gd, Math.hypot(g.x - p.x, g.y - p.y)); sfx.setGenerator(gd); }
    if ((fireT -= frameDt) <= 0) { fireT = 0.3; let fd = Infinity; for (const f of s.fires) if (f.lit) fd = Math.min(fd, Math.hypot(f.x - p.x, f.y - p.y)); sfx.setCampfire(fd); }
    if ((bashT -= frameDt) <= 0) { let hp = 0, near = false; for (const b of s.barricades) { hp += b.hp; if (Math.hypot(b.x - p.x, b.y - p.y) < 14) near = true; } if (near && s.barricades.length === lastBarN && hp < lastBarHp - 0.01) { sfx.doorBash(); bashT = 0.6; } lastBarHp = hp; lastBarN = s.barricades.length; }
    groanT -= frameDt;
    if (groanT <= 0 && !s.dead) { // distant idle groans so the street feels inhabited
      groanT = 5 + Math.random() * 6;
      const z = s.zombies[Math.floor(Math.random() * s.zombies.length)];
      if (z) sfx.groan(Math.hypot(z.x - p.x, z.y - p.y) * 1.4, (z.x - p.x) / 14);
    }

    const sp = worldToScreen(rp.x, rp.y);
    const pm = Math.hypot(rp.x - pLX, rp.y - pLY); pLX = rp.x; pLY = rp.y;
    const pp = pAnim.update(frameDt, { moved: pm < 1 ? pm : 0, fx: p.fx, fy: p.fy, weapon: s.weapon === 'fists' ? 'none' : s.weapon === 'pistol' ? 'pistol' : 'bat', dead: s.dead });
    pPuppet.update(pp, p.fx, p.fy);
    pPuppet.container.position.set(sp.x, sp.y);
    pPuppet.container.zIndex = rp.x + rp.y;
    pPuppet.container.alpha = p.hurtT > 0 && Math.floor(p.hurtT * 20) % 2 === 0 ? 0.55 : 1;
    for (const r of roofs) { // roofs fade out while the player is inside
      const target = insideBuilding(r.b, p.x, p.y) ? 0 : 1;
      r.g.alpha += (target - r.g.alpha) * (1 - Math.exp(-10 * frameDt));
      const nr = cw.nearOf(r.b); if (nr) { const na = 1 - (1 - r.g.alpha) * 0.85; for (const n of nr) n.alpha = na; } // near walls ghost out with the roof
    }
    let near: number | null = null, nd = 1.4;
    for (const c of s.containers) { const d = Math.hypot(c.x - p.x, c.y - p.y); if (!c.looted && d <= nd) { near = c.id; nd = d; } }
    ents.sync(s, roofs, frameDt, near, ip);
    baseLayer.update(s, roofs, ip);
    pPuppet.container.visible = !p.driving; // the driver is inside the car

    const k = 1 - Math.exp(-9 * frameDt);
    // look a little ahead of where the player is heading (smoothed): you see what you are walking into, and the camera never lags behind a sprint
    const va = worldToScreen(p.vx ?? 0, p.vy ?? 0), kl = 1 - Math.exp(-4 * frameDt);
    lookX += (va.x * 0.22 - lookX) * kl; lookY += (va.y * 0.22 - lookY) * kl;
    cam = { x: cam.x + (sp.x + lookX - cam.x) * k, y: cam.y + (sp.y + lookY - cam.y) * k };
    const carTarget = p.driving ? 1 - 0.4 * Math.min(1, Math.abs(s.cars.find((c) => c.id === p.driving)?.speed ?? 0) / TUNING.carSpeed) : 1; // a fast car pulls the camera back so you see the road ahead
    carZ += (carTarget - carZ) * (1 - Math.exp(-2 * frameDt));
    const zz = Math.max(input.zoom * carZ, input.zoomMin); // the speeding-car pull-back never goes below the zoom floor: scene cost grows with the square of the zoom-out
    world.scale.set(zz);
    { // stream chunks around the camera: tiles covered by the screen, plus a margin
      const ct = screenToWorld(cam.x, cam.y), a = app.screen.width / 2 / zz / 64 + app.screen.height / 2 / zz / 32 + 2;
      const tc0 = performance.now(), n0 = cw.loaded;
      cw.update(ct.x, ct.y, a, 1);
      if (cw.loaded !== n0) perf.chunk.push(performance.now() - tc0);
    }
    const snap = (v: number) => Math.round(v * app.renderer.resolution) / app.renderer.resolution; // whole device pixels: no sub-pixel shimmer on the pixel art
    const sh = shakeT > 0 ? SHAKE_PX : 0; shakeT = Math.max(0, shakeT - frameDt); // hurt: a 4 px, 120 ms camera shake
    world.position.set(snap(app.screen.width / 2 - cam.x * zz) + (sh ? (Math.random() * 2 - 1) * sh : 0), snap(app.screen.height / 2 - cam.y * zz) + (sh ? (Math.random() * 2 - 1) * sh : 0));

    const dk = darkness(s);
    const grade: { color: number; alpha: number }[] = [{ color: 0x3a4a5a, alpha: 0.14 }]; // overcast grade
    { const ph = (s.time % TUNING.dayLength) / TUNING.dayLength, tw = ph > 0.5 && ph < 0.72 ? Math.sin((ph - 0.5) / 0.22 * Math.PI) : ph > 0.93 || ph < 0.04 ? Math.sin(((ph + (ph < 0.5 ? 1 : 0)) - 0.93) / 0.11 * Math.PI) : 0; // dusk and dawn: warm low sun
      if (tw > 0) grade.push({ color: 0xc8782a, alpha: tw * 0.16 }); }
    atmos.renderDark(dk, world, p.x, p.y, s.fires.length ? s.fires.filter((f) => f.lit).map((f) => ({ x: f.x, y: f.y, r: 6 })) : NO_FIRES);
    atmos.setGrid(powerOn(s));
    atmos.setWeather(precip(s), skyAt(s) === 'snow');
    atmos.update(frameDt, dk, world, p.x, p.y, s.generators);
    sfx.setNight(dk); sfx.setRain(Math.min(1, precip(s)));
    flash = Math.max(0, flash - frameDt);
    if (flash > 0) grade.push({ color: 0xaa0000, alpha: flash });
    { const g = flattenLayers(grade); night.tint = g.color; night.alpha = g.alpha; night.width = app.screen.width; night.height = app.screen.height; }
    ui.clear();
    const v = input.stickView;
    if (v.active) {
      ui.circle(v.origin.x, v.origin.y, 60).stroke({ color: 0xffffff, alpha: 0.35, width: 3 });
      ui.circle(v.knob.x, v.knob.y, 26).fill({ color: 0xffffff, alpha: 0.4 });
    }

    if (toasts.length) { for (const x of toasts) x.t -= frameDt; if (toasts.some((x) => x.t <= 0)) toasts = toasts.filter((x) => x.t > 0); }
    frames++; fpsAcc += frameDt; hudAcc += frameDt; saveAcc += frameDt;
    if (fpsAcc >= 0.5) {
      fps = Math.round(frames / fpsAcc); frames = 0; fpsAcc = 0;
      // Safari has no thermal API, so frame time is the signal: three seconds under 40 fps steps the render scale down (never below 0.6 of native); it does not climb back until the next launch
      if (!creating && !document.hidden && fps < 50) { if (++slowN >= 4 && dyn > 0.56) { dyn = Math.max(0.55, dyn * 0.9); slowN = 0; app.renderer.resolution = budget(scale) * dyn; } } else slowN = 0;
    }
    if (saveAcc >= 5) { saveAcc = 0; save(); }
    if (hudAcc >= 0.1) {
      hudAcc = 0;
      onHud({
        hp: p.hp, stamina: p.stamina ?? 1, hunger: p.hunger, thirst: p.thirst, inv: { ...s.inv }, weapon: s.weapon, day: dayNumber(s), kills: s.kills,
        dead: s.dead, secs: s.time, canLoot: near !== null, ctx: near !== null && !p.driving ? null : contextAction(s, map), fps, zoom: input.zoom, toasts: toasts.map(({ id, text }) => ({ id, text })), resumed, muted: sfx.muted, sneak: input.sneakTouch, quality: PRESETS[quality] ? quality : 'balanced', place: placeName(map, p.x, p.y) + (inSafehouse(s, map) ? ' · Safehouse' : ''), attribution: map.attribution ?? '', creating,
        body: { wounds: p.wounds.map((w) => ({ part: PART_NAMES[w.part], kind: WOUND_DEF[w.kind].name, dressed: w.dressed, bleeding: isBleeding(w), splinted: !!w.splinted })), infection: p.infection, numb: (p.numb ?? 0) > 0 },
        skills: SKILLS.map((k) => ({ id: k, name: SKILL_NAMES[k], lvl: p.skills[k].lvl, frac: p.skills[k].xp / xpFor(p.skills[k].lvl) })), traits: (p.traits ?? []).map((t) => TRAITS.find((x) => x.id === t)?.name ?? t), kg: carried(s), cap: capacity(s), cond: { ...s.cond },
        crate: (() => { const c = crateNear(s); return c ? { id: c.id, items: { ...c.items }, kind: c.kind } : null; })(), grid: powerOn(s), nearFire: nearFire(s), sky: skyAt(s), temp: Math.round(airTemp(s)), warmth: p.warmth ?? 100, season: SEASONS[seasonOf(s)], day28: dayOf(s) % 28 + 1,
        container: (() => { const c = containerNear(s); return c ? { id: c.id, items: { ...c.items } } : null; })(),
      });
    }
    perf.js.push(performance.now() - tf0); if (perf.js.length > 4000) { perf.js.splice(0, 2000); perf.sim.splice(0, 4000); }
  });
  return { app, ctl };
}
