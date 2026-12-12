import { describe, expect, it } from 'vitest';
import { generateMap, GameMap, setTile, Tile } from '../src/sim/map';
import { Car, createState, deserialize, GameState, loadSave, serialize, spawnZombie, SAVE_VERSION } from '../src/sim/state';
import { step, StepInput } from '../src/sim/step';
import { TUNING } from '../src/sim/items';
import { classOf, DriveInput, engineState, exitSpots, inCar, NO_DRIVE, outline, VEHICLES } from '../src/sim/vehicle';
import { contextAction } from '../src/sim/base';
import { skyAt } from '../src/sim/weather';

/** A 64x64 car park: all road, so only the walls a test puts down get in the way. */
const lot = (): GameMap => { const m = generateMap(); for (let y = 0; y < m.size; y++) for (let x = 0; x < m.size; x++) setTile(m, x, y, Tile.Road); return m; };
const idle: StepInput = { mx: 0, my: 0, attack: false, interact: false };
const car0 = (id = 100, over: Partial<Car> = {}): Car => ({ id, x: 20.5, y: 32.5, fx: 1, fy: 0, fuel: 300, speed: 0, noiseT: 0, ...over });
function setup(over: Partial<Car> = {}) {
  const m = lot(), s = createState(m, 3); s.zombies = []; s.containers = []; s.cars = [car0(100, over)];
  const c = s.cars[0], [dx, dy] = exitSpots(c)[0]; s.player.x = dx; s.player.y = dy;
  return { m, s, c };
}
const drive = (s: GameState, m: GameMap, d: Partial<DriveInput>, secs: number) => { const ev = []; for (let i = 0; i < Math.round(secs / TUNING.dt); i++) ev.push(...step(s, m, { ...idle, drive: { ...NO_DRIVE, ...d } })); return ev; };
const getIn = (s: GameState, m: GameMap) => { step(s, m, { ...idle, interact: true }); drive(s, m, {}, 2.5); };
/** Brake to a stop and let go (holding on would start reversing). */
const halt = (s: GameState, m: GameMap, c: Car) => { for (let i = 0; i < 600 && c.speed > 0.05; i++) step(s, m, { ...idle, drive: { ...NO_DRIVE, brake: 1 } }); drive(s, m, {}, 0.5); };

describe('vehicles', () => {
  it('classes come from data and the car sprite order', () => {
    expect(VEHICLES.map((v) => v.name)).toEqual(['Sedan', 'Pickup', 'Hatchback', 'Van']);
    expect(classOf(car0(101)).name).toBe('Pickup');
    for (const v of VEHICLES) expect(v.len).toBeGreaterThan(v.wid);
  });

  it('is entered from a door, starts its engine, and the driver is never inside a wall on the way out', () => {
    const { m, s, c } = setup();
    s.player.x = c.x + classOf(c).len / 2 + 2; s.player.y = c.y; // by the bumper: no door there
    expect(contextAction(s, m)).not.toBe('DRIVE');
    const [dx, dy] = exitSpots(c)[0]; s.player.x = dx; s.player.y = dy;
    expect(contextAction(s, m)).toBe('DRIVE');
    const ev = step(s, m, { ...idle, interact: true });
    expect(ev).toContainEqual({ t: 'act', phase: 'start', kind: 'enter' }); expect(s.player.driving).toBe(0);
    drive(s, m, {}, 2.5);
    expect(s.player.driving).toBe(c.id); expect(engineState(c)).toBe('running');
    // a wall along the driver's side: out by the passenger door instead
    for (let x = 16; x <= 25; x++) setTile(m, x, 31, Tile.Wall);
    step(s, m, { ...idle, interact: true });
    expect(s.player.driving).toBe(0);
    expect(s.player.y).toBeGreaterThan(c.y + 1); expect(m.tiles[Math.floor(s.player.y) * m.size + Math.floor(s.player.x)]).toBe(Tile.Road);
    expect(engineState(c)).toBe('off');
  });

  it('refuses to let you out while moving or boxed in', () => {
    const { m, s, c } = setup(); getIn(s, m);
    drive(s, m, { throttle: 1 }, 1.5);
    const ev = step(s, m, { ...idle, interact: true, drive: { ...NO_DRIVE, throttle: 1 } });
    expect(ev.some((e) => e.t === 'msg' && e.text === 'Slow down first')).toBe(true); expect(s.player.driving).toBe(c.id);
    drive(s, m, { brake: 1 }, 0.25); // stop before it can reverse
    for (const [x, y] of exitSpots(c)) setTile(m, x, y, Tile.Wall);
    const ev2 = step(s, m, { ...idle, interact: true });
    expect(ev2.some((e) => e.t === 'msg' && e.text === 'No room to open a door')).toBe(true); expect(s.player.driving).toBe(c.id);
  });

  it('accelerates gradually, coasts, brakes, and only reverses after stopping', () => {
    const { m, s, c } = setup(); getIn(s, m);
    drive(s, m, { throttle: 1 }, 0.5); const v05 = c.speed;
    drive(s, m, { throttle: 1 }, 0.5); const v1 = c.speed;
    expect(v05).toBeGreaterThan(0.5); expect(v1).toBeGreaterThan(v05); expect(v1).toBeLessThan(classOf(c).top);
    drive(s, m, {}, 1); expect(c.speed).toBeLessThan(v1); expect(c.speed).toBeGreaterThan(v1 * 0.5); // coasting loses speed slowly
    drive(s, m, { brake: 1 }, 0.15); expect(c.speed).toBeGreaterThanOrEqual(0); // braking from speed never jumps into reverse
    drive(s, m, { brake: 1 }, 2); expect(c.speed).toBeLessThan(-0.5); // held at a stop: reverse
    expect(c.speed).toBeGreaterThanOrEqual(-classOf(c).reverse);
  });

  it('needs speed to turn, turns less sharply when fast, and steers correctly in reverse', () => {
    const { m, s, c } = setup(); getIn(s, m);
    drive(s, m, { steer: 1 }, 1); expect(c.fx).toBeCloseTo(1, 5); // standing still: the wheels turn, the car does not
    const h = () => Math.atan2(c.fy, c.fx);
    drive(s, m, { throttle: 0.4 }, 1.2); let a = h(); drive(s, m, { throttle: 0.2, steer: 1 }, 0.5); const slowTurn = h() - a;
    expect(slowTurn).toBeGreaterThan(0); // steer right: heading turns clockwise on screen (y down)
    const { m: m2, s: s2, c: c2 } = setup(); getIn(s2, m2); drive(s2, m2, { throttle: 1 }, 3);
    const v = c2.speed; a = Math.atan2(c2.fy, c2.fx); drive(s2, m2, { throttle: 1, steer: 1 }, 0.5);
    const radiusFast = v / ((Math.atan2(c2.fy, c2.fx) - a) / 0.5);
    expect(radiusFast).toBeGreaterThan(classOf(c2).wheelbase / Math.tan(classOf(c2).steer) * 1.5); // a wider circle at speed
    const { m: m3, s: s3, c: c3 } = setup(); getIn(s3, m3); drive(s3, m3, { brake: 1 }, 1.5); expect(c3.speed).toBeLessThan(0);
    a = Math.atan2(c3.fy, c3.fx); drive(s3, m3, { brake: 1, steer: 1 }, 0.6);
    expect(Math.atan2(c3.fy, c3.fx) - a).toBeLessThan(0); // backing up with the wheel right swings the nose left, like a real car
  });

  it('stops at a wall without passing through it, takes one knock per impact, and the damage slows it', () => {
    const { m, s, c } = setup(); getIn(s, m);
    for (let y = 26; y <= 39; y++) setTile(m, 32, y, Tile.Wall);
    drive(s, m, { throttle: 1 }, 4);
    for (const [x, y] of outline(c)) expect(x).toBeLessThan(32);
    const hp1 = c.hp ?? 100; expect(hp1).toBeLessThan(100);
    drive(s, m, { throttle: 1 }, 3); // pressing on against the wall
    expect(c.hp).toBe(hp1);
    expect(Math.abs(c.speed)).toBeLessThan(1);
  });

  it('a damaged engine is weaker, a wrecked one will not start, and a repair kit brings it back', () => {
    const top = (ehp: number) => { const { m, s, c } = setup({ ehp }); getIn(s, m); drive(s, m, { throttle: 1 }, 4); return c.speed; };
    expect(top(40)).toBeLessThan(top(100));
    const { m, s, c } = setup({ ehp: 0 });
    getIn(s, m); expect(engineState(c)).toBe('disabled'); drive(s, m, { throttle: 1 }, 1); expect(c.speed).toBe(0);
    step(s, m, { ...idle, interact: true }); s.inv.repair = 1;
    step(s, m, { ...idle, cmd: { t: 'use', id: 'repair' } }); drive(s, m, {}, 9);
    expect(c.ehp).toBeGreaterThan(20); expect(s.inv.repair).toBe(0); expect(engineState(c)).toBe('off');
  });

  it('burns fuel faster with the pedal down, and the engine dies when the tank runs dry', () => {
    const { m, s, c } = setup({ fuel: 2 }); getIn(s, m);
    const f0 = c.fuel; drive(s, m, {}, 1); const idleBurn = f0 - c.fuel;
    const f1 = c.fuel; drive(s, m, { throttle: 1 }, 1); expect(f1 - c.fuel).toBeGreaterThan(idleBurn * 4);
    const ev = drive(s, m, { throttle: 1 }, 5);
    expect(ev.some((e) => e.t === 'msg' && /Out of fuel/.test(e.text))).toBe(true); expect(engineState(c)).toBe('nofuel');
    expect(s.player.driving).toBe(c.id); // you stay in; get out when you choose
  });

  it('runs infected down at speed, pushes them aside at a crawl, and they reach in only when it stops', () => {
    const { m, s, c } = setup(); getIn(s, m);
    spawnZombie(s, c.x + 9, c.y); s.zombies[0].mode = 'idle';
    drive(s, m, { throttle: 1 }, 2.5);
    expect(s.kills === 1 || (s.zombies[0]?.stun ?? 0) > 0).toBe(true); // killed, or knocked down and stunned
    expect(s.player.hp).toBe(TUNING.playerMaxHp);
    halt(s, m, c); expect(Math.abs(c.speed)).toBeLessThan(0.05);
    s.zombies = []; spawnZombie(s, c.x, c.y + classOf(c).wid / 2 + 0.4); const z = s.zombies[0]; z.mode = 'chase';
    drive(s, m, {}, 3);
    expect(s.player.hp).toBeLessThan(TUNING.playerMaxHp); // a stopped car is no fortress
  });

  it('a parked car is solid to walk into', () => {
    const { m, s, c } = setup(); s.player.x = c.x; s.player.y = c.y - 3;
    for (let i = 0; i < 120; i++) step(s, m, { ...idle, my: 1 });
    expect(inCar(c, s.player.x, s.player.y)).toBe(false); expect(s.player.y).toBeLessThan(c.y);
  });

  it('saves keep fuel, condition and position; a load stops the car; a v4 save migrates', () => {
    const { m, s, c } = setup({ ehp: 70, hp: 60 }); getIn(s, m); drive(s, m, { throttle: 1 }, 1);
    const back = deserialize(serialize(s))!, b = back.cars[0];
    expect(b).toMatchObject({ fuel: c.fuel, hp: 60, ehp: 70, x: c.x, y: c.y, speed: 0, eng: 'running' });
    expect(back.player.driving).toBe(c.id);
    const old = JSON.parse(serialize(s)); old.version = 4; old.cars = [{ id: 9, x: 5.5, y: 5.5, fx: 0, fy: 1, fuel: 50, speed: 3, noiseT: 0, hp: 40 }]; old.player.driving = 0;
    const r = loadSave(JSON.stringify(old)); expect(r.state?.version).toBe(SAVE_VERSION);
    expect(r.state!.cars[0]).toMatchObject({ ehp: 40, hp: 40, eng: 'off', speed: 0, fuel: 50 });
  });

  it('a fresh game parks its starting car clear of walls', () => {
    const s = createState(generateMap(), 9); for (const c of s.cars) for (const [x, y] of outline(c)) expect(generateMap().tiles[Math.floor(y) * 64 + Math.floor(x)]).not.toBe(Tile.Wall);
  });

  it('takes longer to stop on a wet road than a dry one', () => {
    const stopping = (sky: 'clear' | 'rain') => {
      const { m, s, c } = setup();
      for (let d = 0; d < 300 && skyAt(s) !== sky; d++) s.time += TUNING.dayLength;
      expect(skyAt(s)).toBe(sky);
      getIn(s, m); drive(s, m, { throttle: 1 }, 3);
      const x0 = c.x; halt(s, m, c);
      return c.x - x0;
    };
    expect(stopping('rain')).toBeGreaterThan(stopping('clear') * 1.15);
  });
});

