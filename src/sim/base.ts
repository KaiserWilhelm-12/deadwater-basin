import { npcContext, npcInteract } from './npc';
import { ItemId, TUNING } from './items';
import { buildingAtTile, buildingsNear, GameMap, isBlocked, moveWithCollision, nearestFree, setTile, Tile, tileAt } from './map';
import type { GameEvent, GameState, Zombie } from './state';
import { FX } from './skills';
import { tapAction } from './utilities';
import { xpGain, homeAction, homeInteract, planHome, wildAction } from './homestead';
import { runPlan, type Plan } from './action';

/** The player's claimed building, if they stand inside it and one of its doors is barricaded. */
export function inSafehouse(s: GameState, m: GameMap): boolean {
  const sh = s.safehouse; if (!sh) return false;
  const b = buildingAtTile(m, Math.floor(s.player.x), Math.floor(s.player.y)); if (!b || b.x !== sh.x || b.y !== sh.y) return false;
  return s.barricades.some((q) => q.door && q.x >= b.x - 1 && q.x <= b.x + b.w + 1 && q.y >= b.y - 1 && q.y <= b.y + b.h + 1);
}
/** A building the player could claim from where they stand: inside it, a barricaded door, no infected inside. */
function claimable(s: GameState, m: GameMap) {
  const p = s.player, b = buildingAtTile(m, Math.floor(p.x), Math.floor(p.y)); if (!b || p.driving) return null;
  if (s.safehouse && s.safehouse.x === b.x && s.safehouse.y === b.y) return null;
  if (!s.barricades.some((q) => q.door && q.x >= b.x - 1 && q.x <= b.x + b.w + 1 && q.y >= b.y - 1 && q.y <= b.y + b.h + 1)) return null;
  if (s.zombies.some((z) => Math.floor(z.x) >= b.x && Math.floor(z.x) < b.x + b.w && Math.floor(z.y) >= b.y && Math.floor(z.y) < b.y + b.h)) return null;
  return b;
}

const have = (s: GameState, id: ItemId) => s.inv[id] ?? 0;
const dist = (a: { x: number; y: number }, bx: number, by: number) => Math.hypot(a.x - bx, a.y - by);
const msg = (text: string): GameEvent => ({ t: 'msg', text });

/** Door tile of a building (the gap in its south wall) and its centre. */
export const doorOf = (b: { x: number; y: number; door?: { x: number; y: number } }) => {
  const tx = b.door ? b.door.x : b.x + 2, ty = b.door ? b.door.y : b.y + 4;
  return { tx, ty, cx: tx + 0.5, cy: ty + 0.5 };
};

/** Barricades are solid Obstacle tiles on the shared map: a new game or a load must first put every door back to open floor. */
export function resetDoors(m: GameMap) {
  if (m.src) { (m.src as unknown as { importDiffs(d: undefined): void }).importDiffs(undefined); return; } // lazy world: dropping every edit reopens every door
  for (const b of m.buildings) { const d = doorOf(b); m.tiles[d.ty * m.size + d.tx] = Tile.Floor; }
}
export function applyBarricades(s: GameState, m: GameMap) {
  resetDoors(m);
  if (m.src) (m.src as unknown as { importDiffs(d: Record<number, number[]> | undefined): void }).importDiffs(s.edits);
  for (const bar of s.barricades) setTile(m, bar.x, bar.y, Tile.Obstacle);
}

/** A few drivable cars parked on the road crossings (separate from the solid parked props). */
export function placeCars(s: GameState, m: GameMap) {
  for (const [x, y] of [[8.5, 24.5], [24.5, 8.5], [40.5, 40.5]].slice(0, TUNING.carCount)) {
    const p = nearestFree(m, x, y);
    s.cars.push({ id: s.nextId++, x: p.x, y: p.y, fx: 0, fy: 1, fuel: TUNING.carStartFuel, speed: 0, noiseT: 0 });
  }
}

const insideAny = (m: GameMap, x: number, y: number) => !!buildingAtTile(m, x, y);
const nearest = <T extends { x: number; y: number }>(list: T[], x: number, y: number, r: number): T | null => {
  let best: T | null = null, bd = r;
  for (const o of list) { const d = dist(o, x, y); if (d <= bd) { best = o; bd = d; } }
  return best;
};

export type WorldItem = 'repair' | 'kit' | 'wallkit' | 'genset' | 'fuel' | 'campfire' | 'crate' | 'seed_tomato' | 'seed_corn';
export const WORLD_ITEMS = new Set<WorldItem>(['repair', 'kit', 'wallkit', 'genset', 'fuel', 'campfire', 'crate', 'seed_tomato', 'seed_corn']);

/** Kit, generator, fuel and repair kit are "used" on the world: checked now, applied (and used up) when the work is done. */
export function planWorldItem(s: GameState, m: GameMap, id: WorldItem): Plan {
  const p = s.player;
  if (s.dead || have(s, id) <= 0 || p.driving) return { err: '' };
  if (id === 'campfire' || id === 'crate' || id === 'seed_tomato' || id === 'seed_corn') return planHome(s, m, id);
  const take = () => { s.inv[id] = have(s, id) - 1; };
  const carp = FX.workTime(p.skills.carpentry.lvl);
  if (id === 'repair') {
    const c = nearest(s.cars, p.x, p.y, 2.4);
    if (!c) return { err: 'Stand next to a car to repair it' };
    if ((c.hp ?? 100) >= 99) return { err: 'It is in good shape' };
    return { kind: 'repair', label: 'Repairing the car', secs: 8 * FX.workTime(p.skills.mechanics.lvl), apply: () => {
      take(); c.hp = Math.min(100, (c.hp ?? 100) + 45 * FX.repairMul(p.skills.mechanics.lvl));
      const ev: GameEvent[] = [msg(`Car repaired (${Math.round(c.hp)}%)`)]; xpGain(s, 'mechanics', 10, ev); return ev;
    } };
  }
  if (id === 'wallkit') {
    const tx = Math.floor(p.x + p.fx * 1.3), ty = Math.floor(p.y + p.fy * 1.3), cx = tx + 0.5, cy = ty + 0.5;
    const t = tileAt(m, cx, cy);
    if (t !== Tile.Grass && t !== Tile.Floor && t !== Tile.Road && t !== Tile.Pave) return { err: 'Cannot build there' };
    if (s.barricades.some((x) => x.x === cx && x.y === cy)) return { err: 'Already built here' };
    const inBox = (o: { x: number; y: number }) => Math.abs(o.x - cx) < 0.95 && Math.abs(o.y - cy) < 0.95;
    if (inBox(p)) return { err: 'You are standing there. Step back' };
    if (s.zombies.some(inBox)) return { err: 'An infected is in the way' };
    if (s.cars.some(inBox)) return { err: 'A vehicle is in the way' };
    if (s.crates.some(inBox)) return { err: 'A crate is in the way' };
    return { kind: 'build', label: 'Building a wall', secs: 6 * carp, apply: () => {
      s.barricades.push({ id: s.nextId++, x: cx, y: cy, hp: TUNING.barricadeHp * 2 * FX.barricadeHp(p.skills.carpentry.lvl), wall: true, under: t });
      setTile(m, tx, ty, Tile.Obstacle); take();
      const ev: GameEvent[] = [msg('Wall built')]; xpGain(s, 'carpentry', 6, ev); return ev;
    } };
  }
  if (id === 'kit') {
    const b = buildingsNear(m, p.x, p.y, TUNING.doorReach + 1).find((bb) => dist({ x: doorOf(bb).cx, y: doorOf(bb).cy }, p.x, p.y) <= TUNING.doorReach);
    if (!b) return { err: 'Stand by a door to barricade it' };
    const d = doorOf(b);
    const shut = s.barricades.find((x) => x.x === d.cx && x.y === d.cy);
    if (shut?.door) return { kind: 'build', label: 'Boarding up the door', secs: 4 * carp, apply: () => { shut.door = false; shut.hp = TUNING.barricadeHp; take(); return [msg('Door boarded up')]; } }; // a shut door can be reinforced in place
    if (shut) return { err: 'Already barricaded' };
    const inBox = (o: { x: number; y: number }) => Math.abs(o.x - d.cx) < 0.9 && Math.abs(o.y - d.cy) < 0.9; // per-axis: a body corner in the tile would be trapped in the new wall
    if (inBox(p) || s.zombies.some(inBox)) return { err: 'Clear the doorway first' };
    return { kind: 'build', label: 'Barricading the door', secs: 5 * carp, apply: () => {
      s.barricades.push({ id: s.nextId++, x: d.cx, y: d.cy, hp: TUNING.barricadeHp });
      setTile(m, d.tx, d.ty, Tile.Obstacle); take(); const ev: GameEvent[] = [msg('Door barricaded')]; xpGain(s, 'carpentry', 3, ev); return ev;
    } };
  }
  if (id === 'genset') {
    const x = p.x + p.fx * 0.9, y = p.y + p.fy * 0.9;
    if (!insideAny(m, x, y) || isBlocked(m, x, y)) return { err: 'Set the generator down indoors, in the open' };
    return { kind: 'place', label: 'Setting down the generator', secs: 2, apply: () => { s.generators.push({ id: s.nextId++, x, y, fuel: 0, on: false, t: 0 }); take(); return [msg('Generator placed. Add fuel, then start it')]; } };
  }
  const g = nearest(s.generators, p.x, p.y, 1.8), c = nearest(s.cars, p.x, p.y, 2.2);
  if (g && (!c || dist(g, p.x, p.y) <= dist(c, p.x, p.y))) return { kind: 'refuel', label: 'Refuelling the generator', secs: 3, apply: () => { g.fuel += TUNING.genFuelSecs; take(); return [msg('Generator refuelled')]; } };
  if (c) return { kind: 'refuel', label: 'Refuelling the car', secs: 4, apply: () => { c.fuel += TUNING.carFuelCan; take(); const ev: GameEvent[] = [msg('Car refuelled')]; xpGain(s, 'mechanics', 1, ev); return ev; } };
  return { err: 'Nothing here to refuel' };
}
/** Apply a world item now (the instant API kept for scripts and tests). */
export const useWorldItem = (s: GameState, m: GameMap, id: WorldItem): GameEvent[] => runPlan(planWorldItem(s, m, id));

/** Context action beyond looting: drive, start/stop a generator, pull down a barricade. Returns true if it did something. */
export function interactBase(s: GameState, m: GameMap, ev: GameEvent[]): boolean {
  const p = s.player;
  if (p.driving) { exitCar(s, m, ev); return true; }
  if (npcInteract(s, ev)) return true;
  const car = nearest(s.cars, p.x, p.y, 1.7);
  if (car) {
    if (car.fuel <= 0) { ev.push(msg('Out of fuel')); return true; }
    if ((car.hp ?? 100) <= 0) { ev.push(msg('The engine is wrecked. Use a repair kit on it')); return true; }
    p.driving = car.id; p.x = car.x; p.y = car.y; ev.push(msg('Driving. Tap the action button to get out')); return true;
  }
  const g = nearest(s.generators, p.x, p.y, 1.4);
  if (g) {
    if (!g.on && g.fuel <= 0) { ev.push(msg('Generator needs fuel')); return true; }
    g.on = !g.on; ev.push(msg(g.on ? 'Generator running (it is loud)' : 'Generator off')); return true;
  }
  if (homeInteract(s, ev)) return true;
  const bar = nearest(s.barricades, p.x, p.y, 1.5);
  if (bar) {
    s.barricades = s.barricades.filter((x) => x !== bar); setTile(m, Math.floor(bar.x), Math.floor(bar.y), (bar.under ?? Tile.Floor) as Tile);
    if (bar.door) ev.push(msg('Door opened'));
    else if (bar.wall) { s.inv.planks = have(s, 'planks') + 2; ev.push(msg('Wall taken down')); }
    else { s.inv.planks = have(s, 'planks') + 1; ev.push(msg('Barricade removed')); }
    return true;
  }
  const win = windowNear(s, m);
  if (win && !doorNear(s, m)) {
    setTile(m, win.x, win.y, Tile.Floor); s.noises.push({ x: win.x + 0.5, y: win.y + 0.5, r: TUNING.windowNoise, t: 1 });
    ev.push({ t: 'smash', x: win.x + 0.5, y: win.y + 0.5 }, msg('Window smashed (loud). You can climb through')); return true;
  }
  const d = doorNear(s, m);
  if (d) {
    const inBox = (o: { x: number; y: number }) => Math.abs(o.x - d.cx) < 0.9 && Math.abs(o.y - d.cy) < 0.9;
    if (inBox(p) || s.zombies.some(inBox)) { ev.push(msg('Something is in the doorway')); return true; }
    s.barricades.push({ id: s.nextId++, x: d.cx, y: d.cy, hp: TUNING.doorHp, door: true });
    setTile(m, d.tx, d.ty, Tile.Obstacle); ev.push(msg('Door closed')); return true;
  }
  const cb = claimable(s, m);
  if (cb) { s.safehouse = { x: cb.x, y: cb.y }; ev.push(msg('Safehouse claimed. Rest behind the barricade to recover')); return true; }
  return false;
}

/** An intact window tile within reach. */
function windowNear(s: GameState, m: GameMap) {
  const p = s.player;
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
    const x = Math.floor(p.x) + dx, y = Math.floor(p.y) + dy;
    if (tileAt(m, x, y) === Tile.Window && Math.hypot(x + 0.5 - p.x, y + 0.5 - p.y) <= 1.5) return { x, y };
  }
  return null;
}

/** An open doorway within reach of the player. */
function doorNear(s: GameState, m: GameMap) {
  const p = s.player;
  for (const b of buildingsNear(m, p.x, p.y, TUNING.doorReach + 1)) {
    const d = doorOf(b);
    if (dist({ x: d.cx, y: d.cy }, p.x, p.y) <= TUNING.doorReach && !s.barricades.some((x) => x.x === d.cx && x.y === d.cy)) return d;
  }
  return null;
}

/** What the context button would do right now (for its label). */
export function contextAction(s: GameState, m?: GameMap): string | null {
  const p = s.player;
  if (p.driving) return 'EXIT CAR';
  if (nearest(s.cars, p.x, p.y, 1.7)) return 'DRIVE';
  const nc = npcContext(s); if (nc) return nc;
  const g = nearest(s.generators, p.x, p.y, 1.4);
  if (g) return g.on ? 'STOP' : 'START';
  const home = homeAction(s);
  if (home) return home;
  const bar = nearest(s.barricades, p.x, p.y, 1.5);
  if (bar) return bar.door ? 'OPEN' : bar.wall ? 'DISMANTLE' : 'REMOVE';
  if (m && doorNear(s, m)) return 'CLOSE';
  if (m && windowNear(s, m)) return 'SMASH';
  if (m && claimable(s, m)) return 'CLAIM';
  return m ? tapAction(s, m) ?? wildAction(s, m) : null;
}

function exitCar(s: GameState, m: GameMap, ev: GameEvent[]) {
  const p = s.player, car = s.cars.find((c) => c.id === p.driving);
  p.driving = 0;
  if (car) { car.speed = 0; const f = nearestFree(m, car.x + 1.1, car.y + 0.4); p.x = f.x; p.y = f.y; }
  ev.push(msg('Out of the car'));
}

/** Infected pound on a barricade they are stuck behind. */
export function zombieVsBarricade(s: GameState, z: Zombie, dt: number) {
  if (z.mode !== 'chase') return;
  for (const b of s.barricades) if (dist(b, z.x, z.y) < TUNING.barricadeReach) b.hp -= TUNING.zombieBarricadeDps * dt;
}

/** Drive: the car follows the stick, burns fuel, is loud, and runs infected down. */
function driveCar(s: GameState, m: GameMap, mx: number, my: number, dt: number, ev: GameEvent[]) {
  const p = s.player, car = s.cars.find((c) => c.id === p.driving);
  if (!car) { p.driving = 0; return; }
  const mag = Math.min(1, Math.hypot(mx, my));
  if (mag > 0.05) { car.fx = mx / mag; car.fy = my / mag; }
  const cond = (car.hp ??= 100);
  const want = mag * TUNING.carSpeed * (0.45 + 0.55 * (cond / 100)); // a battered car is slow
  car.speed += (want - car.speed) * Math.min(1, dt * 3); // gentle accel / brake
  const n = moveWithCollision(m, car.x, car.y, car.fx * car.speed * dt, car.fy * car.speed * dt, TUNING.carRadius);
  if (Math.hypot(n.x - car.x, n.y - car.y) < car.speed * dt * 0.4) { if (car.speed > 4) { car.hp = Math.max(0, cond - car.speed * dt * 2.2); s.noises.push({ x: car.x, y: car.y, r: 25, t: 0.6 }); } car.speed *= 0.5; } // scraping a wall: a hard hit damages it
  car.x = n.x; car.y = n.y; p.x = car.x; p.y = car.y; p.fx = car.fx; p.fy = car.fy;
  if (car.speed > 0.4) {
    car.fuel -= TUNING.carBurn * dt; car.noiseT -= dt;
    if (car.noiseT <= 0) { car.noiseT = TUNING.carNoiseEvery; s.noises.push({ x: car.x, y: car.y, r: TUNING.carNoiseR, t: 0.8 }); }
  }
  if (car.speed >= TUNING.carHitSpeed)
    for (const z of [...s.zombies]) if (dist(z, car.x, car.y) < 0.95) {
      car.hp = Math.max(0, (car.hp ?? 100) - 1.2);
      s.zombies = s.zombies.filter((o) => o !== z); s.kills++; ev.push({ t: 'hit', x: z.x, y: z.y }, { t: 'kill', x: z.x, y: z.y });
    }
  if (car.fuel <= 0) { car.fuel = 0; ev.push(msg('Out of fuel')); exitCar(s, m, ev); }
  else if ((car.hp ?? 100) <= 0) { ev.push(msg('The engine is wrecked. A repair kit might bring it back')); exitCar(s, m, ev); }
}

/** Per-tick base systems: driving, generators, broken barricades. Returns true while the player is driving (so step skips walking). */
export function tickBase(s: GameState, m: GameMap, mx: number, my: number, dt: number, ev: GameEvent[]): boolean {
  const driving = s.player.driving > 0;
  if (driving) driveCar(s, m, mx, my, dt, ev);
  for (const g of s.generators) {
    if (!g.on) continue;
    g.fuel -= dt; g.t -= dt;
    if (g.t <= 0) { g.t = TUNING.genNoiseEvery; s.noises.push({ x: g.x, y: g.y, r: TUNING.genNoiseR, t: 1 }); }
    if (g.fuel <= 0) { g.fuel = 0; g.on = false; ev.push(msg('Generator ran dry')); }
  }
  const broken = s.barricades.filter((b) => b.hp <= 0);
  if (broken.length) {
    for (const b of broken) setTile(m, b.x, b.y, Tile.Floor);
    s.barricades = s.barricades.filter((b) => b.hp > 0); ev.push(msg('A barricade broke'));
  }
  return driving;
}

