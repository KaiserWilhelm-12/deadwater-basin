// Vehicles: data-driven classes and a kinematic bicycle model on the fixed tick. The car has a heading and a signed speed;
// turning needs speed (yaw = v * tan(steer) / wheelbase), so reverse steers the way a real car does with no special case.
// Collision samples the car's outline (points under a tile apart) against the map and other cars.
import { TUNING } from './items';
import { GameMap, isBlocked, tileAt, Tile } from './map';
import { losClear } from './path';
import { rand } from './rng';
import type { Car, GameEvent, GameState } from './state';
import { skyAt } from './weather';

export interface VehicleClass {
  name: string; /** Body length and width (m), axle spacing (m). */ len: number; wid: number; wheelbase: number;
  /** Top speed forward and in reverse (m/s), acceleration and braking (m/s²), steering lock (rad), tank (fuel units), burn multiplier, mass (crash damage). */
  top: number; reverse: number; accel: number; brake: number; steer: number; tank: number; burn: number; mass: number;
}
/** Indexed by car id % 4: the same order as the car sprites (sedan, pickup, hatch, van). */
export const VEHICLES: VehicleClass[] = [
  { name: 'Sedan', len: 4.6, wid: 1.85, wheelbase: 2.7, top: 15, reverse: 4, accel: 5, brake: 9, steer: 0.6, tank: 360, burn: 1, mass: 1 },
  { name: 'Pickup', len: 5.2, wid: 2.0, wheelbase: 3.2, top: 13.5, reverse: 3.5, accel: 4.2, brake: 8, steer: 0.55, tank: 480, burn: 1.35, mass: 1.4 },
  { name: 'Hatchback', len: 4.0, wid: 1.75, wheelbase: 2.5, top: 14, reverse: 4, accel: 5.4, brake: 9.5, steer: 0.65, tank: 300, burn: 0.8, mass: 0.85 },
  { name: 'Van', len: 5.0, wid: 2.0, wheelbase: 3.0, top: 12, reverse: 3.2, accel: 3.6, brake: 7.5, steer: 0.52, tank: 450, burn: 1.25, mass: 1.5 },
];
export const classOf = (c: Car): VehicleClass => VEHICLES[c.id % VEHICLES.length];

/** Driver controls, all analog: steer -1 (left) .. 1 (right), throttle and brake 0..1. */
export interface DriveInput { steer: number; throttle: number; brake: number; handbrake: boolean }
export const NO_DRIVE: DriveInput = { steer: 0, throttle: 0, brake: 0, handbrake: false };

export type Engine = 'off' | 'starting' | 'running' | 'stalled';
export type EngineState = Engine | 'nofuel' | 'disabled';
export const engineHp = (c: Car) => c.ehp ?? c.hp ?? 100;
/** What the dashboard shows: a wrecked body or engine disables the car; an empty tank stops a car that is not running. */
export function engineState(c: Car): EngineState {
  if ((c.hp ?? 100) <= 0 || engineHp(c) <= 0) return 'disabled';
  if (c.fuel <= 0 && c.eng !== 'running') return 'nofuel';
  return c.eng ?? 'off';
}

/** Ground under the car: speed cap, extra rolling drag, and grip (how well steering bites). */
function surface(m: GameMap, x: number, y: number) {
  const t = tileAt(m, x, y);
  return t === Tile.Road || t === Tile.Pave ? { top: 1, drag: 0, grip: 1 } : t === Tile.Floor ? { top: 0.7, drag: 0.4, grip: 0.9 } : { top: 0.6, drag: 1.2, grip: 0.75 };
}

/** A point in the car's frame (u forward, v to the right) in world space. Right of heading (fx, fy) is (-fy, fx). */
const local = (x: number, y: number, fx: number, fy: number, u: number, v: number): [number, number] => [x + fx * u - fy * v, y + fy * u + fx * v];
/** Is (x, y) within the car's body (grown by `pad`)? */
export function inCar(c: Car, x: number, y: number, pad = 0): boolean {
  const k = classOf(c), dx = x - c.x, dy = y - c.y;
  return Math.abs(dx * c.fx + dy * c.fy) <= k.len / 2 + pad && Math.abs(-dx * c.fy + dy * c.fx) <= k.wid / 2 + pad;
}
/** Outline samples, under a tile apart, so a wall tile cannot slip between two of them. */
export function outline(c: Car, x = c.x, y = c.y, fx = c.fx, fy = c.fy): [number, number][] {
  const k = classOf(c), hl = k.len / 2, hw = k.wid / 2, pts: [number, number][] = [];
  for (let i = -3; i <= 3; i++) { pts.push(local(x, y, fx, fy, (i / 3) * hl, -hw), local(x, y, fx, fy, (i / 3) * hl, hw)); }
  pts.push(local(x, y, fx, fy, hl, 0), local(x, y, fx, fy, -hl, 0));
  return pts;
}
/** How many outline points sit in a wall or another car. A car may only move to a pose with none, or with fewer than now (to get unstuck). */
function overlap(s: GameState, m: GameMap, c: Car, x: number, y: number, fx: number, fy: number): number {
  const near = s.cars.filter((o) => o !== c && Math.abs(o.x - x) < 7 && Math.abs(o.y - y) < 7);
  let n = 0;
  for (const [px, py] of outline(c, x, y, fx, fy)) if (isBlocked(m, px, py) || near.some((o) => inCar(o, px, py))) n++;
  return n;
}
/** Is this pose clear of walls and other cars (for placing cars)? */
export const poseClear = (s: GameState, m: GameMap, c: Car, x = c.x, y = c.y, fx = c.fx, fy = c.fy) => overlap(s, m, c, x, y, fx, fy) === 0;

const msg = (text: string): GameEvent => ({ t: 'msg', text });
const carEv = (c: Car, e: 'start' | 'stall' | 'stop' | 'crash' | 'door' | 'brake', power = 0): GameEvent => ({ t: 'car', e, x: c.x, y: c.y, power });

/** Turn the key. Refused (with the reason) when the car is disabled or the tank is empty. */
export function startEngine(s: GameState, c: Car, ev: GameEvent[]): boolean {
  const st = engineState(c);
  if (st === 'disabled') { ev.push(msg('The engine is wrecked. A repair kit might bring it back')); return false; }
  if (st === 'nofuel') { ev.push(msg('The tank is empty')); return false; }
  if (st === 'running' || st === 'starting') return true;
  c.eng = 'starting'; c.engT = 0.8 + (1 - engineHp(c) / 100) * 1.4; // a tired engine cranks longer
  ev.push(carEv(c, 'start'));
  return true;
}
export function stopEngine(c: Car, ev: GameEvent[]) { if (c.eng === 'running' || c.eng === 'starting') ev.push(carEv(c, 'stop')); c.eng = 'off'; }

function tickEngine(s: GameState, c: Car, d: DriveInput, dt: number, ev: GameEvent[]) {
  if (c.eng === 'starting' && (c.engT = (c.engT ?? 0) - dt) <= 0) {
    if (engineHp(c) < 30 && rand(s) < 0.5) { c.eng = 'stalled'; c.engT = 1; ev.push(carEv(c, 'stall'), msg("The engine won't catch")); } // a beaten engine may need a few tries
    else c.eng = 'running';
  } else if (c.eng === 'stalled' && (c.engT = (c.engT ?? 0) - dt) <= 0 && d.throttle > 0) startEngine(s, c, ev); // press the pedal to crank again
  if (c.eng === 'running') {
    const st = engineState(c);
    if (c.fuel <= 0) { c.fuel = 0; c.eng = 'off'; ev.push(carEv(c, 'stop'), msg('Out of fuel. The engine dies')); }
    else if (st === 'disabled') { c.eng = 'off'; ev.push(carEv(c, 'stop'), msg('The engine is wrecked. A repair kit might bring it back')); }
  }
}

/** One tick of driving: engine, pedals, steering, movement with collision, crashes, infected underneath, fuel and noise. */
export function driveTick(s: GameState, m: GameMap, c: Car, d: DriveInput, dt: number, ev: GameEvent[]) {
  const k = classOf(c), run = c.eng === 'running';
  tickEngine(s, c, d, dt, ev);
  const power = run ? 0.45 + 0.55 * engineHp(c) / 100 : 0, surf = surface(m, c.x, c.y), sky = skyAt(s);
  const slick = sky === 'snow' ? 0.6 : sky === 'rain' ? 0.75 : 1; // a wet or snowy road: the brakes and the steering both bite less
  const top = k.top * Math.max(0.3, power) * surf.top, revTop = k.reverse * Math.max(0.3, power);
  let v = c.speed;
  if (d.throttle > 0 && run) {
    if (v < -0.3) v = Math.min(0, v + k.brake * d.throttle * dt); // rolling backwards: the pedal brakes first
    else if (v < top) v = Math.min(top, v + k.accel * power * d.throttle * (1 - 0.6 * Math.max(0, v) / top) * dt); // pulls hard from rest, tapers near top speed
  }
  if (d.brake > 0) {
    if (v > 0.3) { if (!c.braking && v > 5) ev.push(carEv(c, 'brake', v / k.top)); v = Math.max(0, v - k.brake * slick * d.brake * dt); c.revT = 0; }
    else if ((c.revT = (c.revT ?? 0) + dt) > 0.3 && run) v = Math.max(-revTop, v - k.accel * 0.6 * power * d.brake * dt); // stopped and still pressing: reverse
    else v = Math.max(0, v - k.brake * dt);
  } else c.revT = 0;
  c.braking = d.brake > 0 && v > 0.3;
  const drag = (0.25 + surf.drag * 1.5 + 0.008 * v * v + (d.handbrake ? 7 : 0)) * dt; // rolling, air and handbrake
  v = Math.sign(v) * Math.max(0, Math.abs(v) - drag);
  if (Math.abs(v) > top && v > 0) v = Math.max(top, v - k.brake * 0.5 * dt); // off the road: slowed to what the ground allows
  // steering: the wheel turns at a finite rate and centres itself; less lock at speed
  const want = Math.max(-1, Math.min(1, d.steer)), rate = (want === 0 || Math.sign(want) !== Math.sign(c.steer ?? 0) ? 4 : 2.5) * dt;
  c.steer = (c.steer ?? 0) + Math.max(-rate, Math.min(rate, want - (c.steer ?? 0)));
  const angle = c.steer * k.steer / (1 + Math.abs(v) / 7) * (d.handbrake ? 1.35 : 1);
  const yaw = (v * Math.tan(angle) / k.wheelbase) * surf.grip * slick;
  const h = Math.atan2(c.fy, c.fx) + yaw * dt, nfx = Math.cos(h), nfy = Math.sin(h);
  const nx = c.x + nfx * v * dt, ny = c.y + nfy * v * dt;
  if (v !== 0 || yaw !== 0) {
    const now = overlap(s, m, c, c.x, c.y, c.fx, c.fy), ok = (x: number, y: number, fx: number, fy: number) => { const o = overlap(s, m, c, x, y, fx, fy); return o === 0 || o < now; };
    const want = Math.abs(v) * dt || 1, mx = Math.abs(nx - c.x), my = Math.abs(ny - c.y);
    if (ok(nx, ny, nfx, nfy)) { c.x = nx; c.y = ny; c.fx = nfx; c.fy = nfy; }
    else if (mx > 1e-4 && mx >= my && ok(nx, c.y, c.fx, c.fy)) { c.x = nx; v *= Math.min(1, mx / want); scrape(c, v, ev); } // glancing: slide along the wall, keeping only the speed along it
    else if (my > 1e-4 && ok(c.x, ny, c.fx, c.fy)) { c.y = ny; v *= Math.min(1, my / want); scrape(c, v, ev); }
    else if (mx > 1e-4 && ok(nx, c.y, c.fx, c.fy)) { c.x = nx; v *= Math.min(1, mx / want); scrape(c, v, ev); }
    else { crash(s, c, v, nx, ny, ev); v = Math.abs(v) > 2 ? -v * 0.15 : 0; }
  }
  c.speed = v;
  c.hitT = Math.max(0, (c.hitT ?? 0) - dt);
  if (Math.abs(v) > 1.2) runOver(s, c, v, ev);
  if (run || c.eng === 'starting') {
    c.fuel = Math.max(0, c.fuel - (0.08 + 0.92 * d.throttle) * TUNING.carBurn * k.burn * dt);
    if ((c.noiseT -= dt) <= 0) { c.noiseT = TUNING.carNoiseEvery; s.noises.push({ x: c.x, y: c.y, r: TUNING.carNoiseR * (0.4 + 0.6 * Math.max(d.throttle, Math.abs(v) / k.top)), t: 0.8 }); } // idling is quieter than revving
  }
}

function scrape(c: Car, v: number, ev: GameEvent[]) {
  if (Math.abs(v) > 6 && (c.hitT ?? 0) <= 0) { c.hp = Math.max(0, (c.hp ?? 100) - Math.abs(v) * 0.4); c.hitT = 0.6; ev.push(carEv(c, 'crash', 0.3)); }
}
/** A head-on stop against a wall or car. One knock per impact (`hitT`), scaled by speed and mass; holding the pedal against a wall does nothing more. */
function crash(s: GameState, c: Car, v: number, nx: number, ny: number, ev: GameEvent[]) {
  const sp = Math.abs(v);
  if (sp < 3 || (c.hitT ?? 0) > 0) return;
  const k = classOf(c), dmg = (sp - 3) * 2.2 * k.mass;
  c.hitT = 0.6; c.hp = Math.max(0, (c.hp ?? 100) - dmg);
  c.ehp = Math.max(0, engineHp(c) - dmg * (v > 0 ? 0.5 : 0.1)); // the engine sits in front
  const other = s.cars.find((o) => o !== c && outline(c, nx, ny).some(([px, py]) => inCar(o, px, py)));
  if (other) other.hp = Math.max(0, (other.hp ?? 100) - dmg * 0.8);
  s.noises.push({ x: c.x, y: c.y, r: 30, t: 0.8 });
  ev.push(carEv(c, 'crash', Math.min(1, sp / k.top)));
  if (c.eng === 'running' && engineHp(c) < 40 && sp > 8) { c.eng = 'stalled'; c.engT = 1.2; ev.push(carEv(c, 'stall'), msg('The engine stalls')); }
}
/** Infected the car meets: shoved aside at a crawl, knocked down when it is going, killed when it is going fast. */
function runOver(s: GameState, c: Car, v: number, ev: GameEvent[]) {
  const sp = Math.abs(v);
  for (const z of [...s.zombies]) {
    if (Math.abs(z.x - c.x) > 4 || Math.abs(z.y - c.y) > 4 || !inCar(c, z.x, z.y, 0.3)) continue;
    const ax = z.x - c.x, ay = z.y - c.y, side = -ax * c.fy + ay * c.fx >= 0 ? 1 : -1; // thrown off to the side it was on
    if (sp < 2.5) { z.x += -c.fy * side * 0.08; z.y += c.fx * side * 0.08; continue; }
    z.hp -= sp * 0.6; c.hp = Math.max(0, (c.hp ?? 100) - (0.4 + sp * 0.06) * (c.hitT ? 0.5 : 1)); c.speed *= 0.93;
    ev.push({ t: 'hit', x: z.x, y: z.y });
    if (z.hp <= 0) { s.zombies = s.zombies.filter((o) => o !== z); s.kills++; ev.push({ t: 'kill', x: z.x, y: z.y }); }
    else { z.x += (c.fx * Math.sign(v) - c.fy * side) * 1.4; z.y += (c.fy * Math.sign(v) + c.fx * side) * 1.4; z.stun = Math.max(z.stun, 1.5); z.wind = 0; }
  }
}

/** Where the driver can step out, best first: driver door (left), passenger door, behind, in front. */
export function exitSpots(c: Car): [number, number][] {
  const k = classOf(c), side = k.wid / 2 + 0.55, u = k.len * 0.1;
  return [local(c.x, c.y, c.fx, c.fy, u, -side), local(c.x, c.y, c.fx, c.fy, u, side), local(c.x, c.y, c.fx, c.fy, -k.len / 2 - 0.6, 0), local(c.x, c.y, c.fx, c.fy, k.len / 2 + 0.6, 0)];
}
/** A spot a person can stand on: no wall within body radius, not inside a car, and reachable from the seat (no wall between). */
export function standable(s: GameState, m: GameMap, c: Car, x: number, y: number): boolean {
  for (const [ox, oy] of [[0, 0], [0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3]]) if (isBlocked(m, x + ox, y + oy)) return false;
  if (s.cars.some((o) => Math.abs(o.x - x) < 6 && Math.abs(o.y - y) < 6 && inCar(o, x, y, 0.3))) return false;
  return losClear(m, c.x, c.y, x, y);
}
/** The door a person at (x, y) could get in by, if any: either side door, within reach. */
export function doorReach(c: Car, x: number, y: number, r = 1.3): boolean {
  return exitSpots(c).slice(0, 2).some(([dx, dy]) => Math.hypot(dx - x, dy - y) <= r);
}

/** Turn a car to lie along the road it was dropped on and check it fits; null when it fits neither way. */
export function settleCar(s: GameState, m: GameMap, c: Car): Car | null {
  const along = (dx: number, dy: number) => { let n = 0; for (let i = -3; i <= 3; i++) { const t = tileAt(m, c.x + dx * i, c.y + dy * i); if (t === Tile.Road || t === Tile.Pave) n++; } return n; };
  const dirs: [number, number][] = along(1, 0) >= along(0, 1) ? [[1, 0], [0, 1]] : [[0, 1], [1, 0]];
  for (const [fx, fy] of dirs) for (const sh of [0, 0.5, -0.5, 1, -1]) {
    const x = c.x - fy * sh, y = c.y + fx * sh; // shuffle sideways to clear a kerb or lamp
    if (poseClear(s, m, c, x, y, fx, fy)) { c.x = x; c.y = y; c.fx = fx; c.fy = fy; return c; }
  }
  return null;
}
