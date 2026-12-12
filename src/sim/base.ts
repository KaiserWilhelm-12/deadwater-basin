import { npcContext, npcInteract } from './npc';
import { ItemId, TUNING } from './items';
import { buildingAtTile, buildingsNear, GameMap, isBlocked, moveWithCollision, nearestFree, setTile, Tile, tileAt } from './map';
import type { GameEvent, GameState, Zombie } from './state';
import { FX } from './skills';
import { tapAction } from './utilities';
import { xpGain, homeAction, homeInteract, planHome, wildAction } from './homestead';
import { runPlan, startAct, type Plan } from './action';
import { noteNear } from './story';
import { classOf, doorReach, driveTick, engineHp, exitSpots, inCar, settleCar, standable, startEngine, stopEngine, type DriveInput } from './vehicle';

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
    const p = nearestFree(m, x, y), c = settleCar(s, m, { id: s.nextId, x: p.x, y: p.y, fx: 0, fy: 1, fuel: TUNING.carStartFuel, speed: 0, noiseT: 0 });
    if (c) { s.nextId++; s.cars.push(c); } // the old test town's one-tile lanes are too narrow for most cars: those are left out
  }
}

const insideAny = (m: GameMap, x: number, y: number) => !!buildingAtTile(m, x, y);
const nearest = <T extends { x: number; y: number }>(list: T[], x: number, y: number, r: number): T | null => {
  let best: T | null = null, bd = r;
  for (const o of list) { const d = dist(o, x, y); if (d <= bd) { best = o; bd = d; } }
  return best;
};

export type WorldItem = 'repair' | 'kit' | 'wallkit' | 'genset' | 'fuel' | 'campfire' | 'crate' | 'barrel' | 'seed_tomato' | 'seed_corn';
export const WORLD_ITEMS = new Set<WorldItem>(['repair', 'kit', 'wallkit', 'genset', 'fuel', 'campfire', 'crate', 'barrel', 'seed_tomato', 'seed_corn']);

/** Kit, generator, fuel and repair kit are "used" on the world: checked now, applied (and used up) when the work is done. */
export function planWorldItem(s: GameState, m: GameMap, id: WorldItem): Plan {
  const p = s.player;
  if (s.dead || have(s, id) <= 0 || p.driving) return { err: '' };
  if (id === 'campfire' || id === 'crate' || id === 'barrel' || id === 'seed_tomato' || id === 'seed_corn') return planHome(s, m, id);
  const take = () => { s.inv[id] = have(s, id) - 1; };
  const carp = FX.workTime(p.skills.carpentry.lvl);
  if (id === 'repair') {
    const c = carBeside(s);
    if (!c) return { err: 'Stand next to a car to repair it' };
    if ((c.hp ?? 100) >= 99 && engineHp(c) >= 99) return { err: 'It is in good shape' };
    if (Math.abs(c.speed) > 0.2) return { err: 'Wait for it to stop' };
    return { kind: 'repair', label: 'Repairing the car', secs: 8 * FX.workTime(p.skills.mechanics.lvl), apply: () => {
      const mul = FX.repairMul(p.skills.mechanics.lvl);
      take(); c.hp = Math.min(100, (c.hp ?? 100) + 45 * mul); c.ehp = Math.min(100, engineHp(c) + 30 * mul);
      const ev: GameEvent[] = [msg(`Car repaired: body ${Math.round(c.hp)}%, engine ${Math.round(c.ehp)}%`)]; xpGain(s, 'mechanics', 10, ev); return ev;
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
  const g = nearest(s.generators, p.x, p.y, 1.8), c = carBeside(s);
  if (g && (!c || dist(g, p.x, p.y) <= dist(c, p.x, p.y))) return { kind: 'refuel', label: 'Refuelling the generator', secs: 3, apply: () => { g.fuel += TUNING.genFuelSecs; take(); return [msg('Generator refuelled')]; } };
  if (c && c.fuel >= classOf(c).tank - 1) return { err: 'The tank is full' };
  if (c) return { kind: 'refuel', label: 'Refuelling the car', secs: 4, apply: () => { c.fuel = Math.min(classOf(c).tank, c.fuel + TUNING.carFuelCan); take(); const ev: GameEvent[] = [msg('Car refuelled')]; xpGain(s, 'mechanics', 1, ev); return ev; } };
  return { err: 'Nothing here to refuel' };
}
/** Apply a world item now (the instant API kept for scripts and tests). */
export const useWorldItem = (s: GameState, m: GameMap, id: WorldItem): GameEvent[] => runPlan(planWorldItem(s, m, id));

/** Context action beyond looting: drive, start/stop a generator, pull down a barricade. Returns true if it did something. */
export function interactBase(s: GameState, m: GameMap, ev: GameEvent[]): boolean {
  const p = s.player;
  if (p.driving) { exitCar(s, m, ev); return true; }
  if (npcInteract(s, ev)) return true;
  const car = carAtDoor(s);
  if (car) { startAct(s, m, { t: 'enter', car: car.id }, ev); return true; }
  const g = nearest(s.generators, p.x, p.y, 1.4);
  if (g) {
    if (!g.on && g.fuel <= 0) { ev.push(msg('Generator needs fuel')); return true; }
    g.on = !g.on; ev.push(msg(g.on ? 'Generator running (it is loud)' : 'Generator off')); return true;
  }
  if (homeInteract(s, ev)) return true;
  const bar = nearest(s.barricades, p.x, p.y, 1.5);
  if (bar) {
    s.barricades = s.barricades.filter((x) => x !== bar); setTile(m, Math.floor(bar.x), Math.floor(bar.y), (bar.under ?? Tile.Floor) as Tile);
    s.noises.push({ x: bar.x, y: bar.y, r: bar.door ? TUNING.doorNoise : TUNING.prybarNoise, t: 0.4 }); // hinges creak; prying planks off is louder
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
    setTile(m, d.tx, d.ty, Tile.Obstacle); s.noises.push({ x: d.cx, y: d.cy, r: TUNING.doorNoise, t: 0.4 }); ev.push(msg('Door closed')); return true;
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
  if (m && noteNear(m, p.x, p.y)) return 'READ'; // step.ts doInteract reads a note before anything interactBase does
  if (carAtDoor(s)) return 'DRIVE';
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

/** A car with a side door within reach of the player. */
export const carAtDoor = (s: GameState) => s.cars.find((c) => Math.abs(c.x - s.player.x) < 5 && Math.abs(c.y - s.player.y) < 5 && Math.abs(c.speed) < 0.5 && doorReach(c, s.player.x, s.player.y)) ?? null;
/** A car the player is standing beside (for refuelling and repairs). */
const carBeside = (s: GameState) => s.cars.find((c) => Math.abs(c.x - s.player.x) < 5 && Math.abs(c.y - s.player.y) < 5 && inCar(c, s.player.x, s.player.y, 1.2)) ?? null;

/** Getting in: a moment at the door, then behind the wheel with the engine cranking. */
export function planEnter(s: GameState, carId: number): Plan {
  const c = s.cars.find((k) => k.id === carId), p = s.player;
  if (!c || p.driving || s.dead || Math.abs(c.speed) > 0.5 || !doorReach(c, p.x, p.y, 1.6)) return { err: '' };
  return { kind: 'enter', label: 'Getting in', secs: 0.7, apply: () => {
    p.driving = c.id; p.x = c.x; p.y = c.y; p.vx = 0; p.vy = 0;
    const ev: GameEvent[] = [{ t: 'car', e: 'door', x: c.x, y: c.y, power: 0 }];
    startEngine(s, c, ev);
    return ev;
  } };
}

/** Getting out by the first door with room to stand, never into a wall or another car. Refused while moving or boxed in. */
export function exitCar(s: GameState, m: GameMap, ev: GameEvent[]) {
  const p = s.player, car = s.cars.find((c) => c.id === p.driving);
  if (!car) { p.driving = 0; return; }
  if (Math.abs(car.speed) > 2) { ev.push(msg('Slow down first')); return; }
  const spot = exitSpots(car).find(([x, y]) => standable(s, m, car, x, y));
  if (!spot) { ev.push(msg('No room to open a door')); return; }
  stopEngine(car, ev); car.speed = 0; car.steer = 0;
  p.driving = 0; p.x = spot[0]; p.y = spot[1]; p.vx = 0; p.vy = 0;
  const d = Math.hypot(spot[0] - car.x, spot[1] - car.y) || 1; p.fx = (spot[0] - car.x) / d; p.fy = (spot[1] - car.y) / d;
  ev.push({ t: 'car', e: 'door', x: car.x, y: car.y, power: 0 });
}
/** The engine button on the dashboard. */
export function toggleEngine(s: GameState, ev: GameEvent[]) {
  const car = s.cars.find((c) => c.id === s.player.driving); if (!car) return;
  if (car.eng === 'running' || car.eng === 'starting') stopEngine(car, ev); else startEngine(s, car, ev);
}

/** Infected pound on a barricade they are stuck behind. */
export function zombieVsBarricade(s: GameState, z: Zombie, dt: number) {
  if (z.mode !== 'chase') return;
  for (const b of s.barricades) if (dist(b, z.x, z.y) < TUNING.barricadeReach) b.hp -= TUNING.zombieBarricadeDps * dt;
}

/** Per-tick base systems: driving, generators, broken barricades. Returns true while the player is driving (so step skips walking). */
export function tickBase(s: GameState, m: GameMap, drive: DriveInput, dt: number, ev: GameEvent[]): boolean {
  const p = s.player, car = p.driving ? s.cars.find((c) => c.id === p.driving) : undefined;
  if (p.driving && !car) p.driving = 0;
  const driving = !!car;
  if (car) { driveTick(s, m, car, drive, dt, ev); p.x = car.x; p.y = car.y; p.fx = car.fx; p.fy = car.fy; }
  for (const c of s.cars) if (c !== car && c.speed !== 0) { c.speed = Math.sign(c.speed) * Math.max(0, Math.abs(c.speed) - 6 * dt); } // nobody at the wheel: it stops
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

