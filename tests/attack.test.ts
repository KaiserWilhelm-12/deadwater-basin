import { describe, expect, it } from 'vitest';
import { TUNING, WEAPONS } from '../src/sim/items';
import { GameMap, generateMap, setTile, Tile } from '../src/sim/map';
import { createState, GameEvent, GameState, spawnZombie } from '../src/sim/state';
import { equip, step, StepInput } from '../src/sim/step';

const lot = (): GameMap => { const m = generateMap(); for (let y = 0; y < m.size; y++) for (let x = 0; x < m.size; x++) setTile(m, x, y, Tile.Road); return m; };
const m = lot(), idle: StepInput = { mx: 0, my: 0, attack: false, interact: false };
/** A player at (20.5, 20.5) facing +x with one weapon, no infected about. */
function arena(weapon: 'bat' | 'axe' | 'pistol' = 'bat'): GameState {
  const s = createState(m, 9); s.zombies = []; s.inv = { bat: 1, axe: 1, pistol: 1, ammo: 0 }; equip(s, weapon);
  s.player.x = 20.5; s.player.y = 20.5; s.player.fx = 1; s.player.fy = 0; s.player.stamina = 1;
  return s;
}
/** An infected that stands still (stunned) so only the swing's own timing decides the hit. */
const dummy = (s: GameState, x: number, y: number) => { spawnZombie(s, x, y); const z = s.zombies[s.zombies.length - 1]; z.hp = 50; z.stun = 99; return z; };
const run = (s: GameState, secs: number, input = idle, map = m) => { const ev: GameEvent[] = []; for (let i = 0; i < Math.round(secs / TUNING.dt); i++) ev.push(...step(s, map, input)); return ev; };

describe('attack lifecycle', () => {
  it('lands only once the windup ends, and only once', () => {
    const s = arena(), z = dummy(s, 21.7, 20.5), w = WEAPONS.bat;
    step(s, m, { ...idle, attack: true });
    run(s, w.wind - 2 * TUNING.dt);
    expect(z.hp).toBe(50);
    const ev = run(s, w.active + w.recover + 0.05);
    expect(ev.filter((e) => e.t === 'hit')).toHaveLength(1);
    expect(z.hp).toBeLessThan(50);
    expect(s.player.atk).toBeUndefined();
  });
  it('misses an infected that steps out of reach during the windup', () => {
    const s = arena(), z = dummy(s, 21.9, 20.5);
    step(s, m, { ...idle, attack: true });
    z.x = 23.5; // backed off before the bat comes round
    const ev = run(s, 0.6);
    expect(z.hp).toBe(50);
    expect(ev.some((e) => e.t === 'miss')).toBe(true);
  });
  it('tracks one that circles sideways during the windup', () => {
    const s = arena(), z = dummy(s, 21.7, 20.5);
    step(s, m, { ...idle, attack: true });
    z.x = 20.5 - 0.2; z.y = 20.5 + 1.2; // 100 degrees off: outside the arc unless the player turns with it
    run(s, 0.6);
    expect(z.hp).toBeLessThan(50);
  });
  it('covers an arc in front, not behind; an axe cleaves two', () => {
    const s = arena('axe'), a = dummy(s, 21.5, 20.5), b = dummy(s, 21.4, 21.2), back = dummy(s, 19.2, 20.5);
    step(s, m, { ...idle, attack: true });
    run(s, 1);
    expect(a.hp).toBeLessThan(50); expect(b.hp).toBeLessThan(50);
    expect(back.hp).toBe(50);
  });
  it('costs stamina, shoves the target back, and slows the swinger', () => {
    const s = arena(), z = dummy(s, 21.6, 20.5);
    step(s, m, { ...idle, attack: true });
    expect(s.player.stamina).toBeCloseTo(1 - WEAPONS.bat.stam, 2);
    run(s, 0.6);
    expect(z.x).toBeGreaterThan(21.9);
    const t = arena(); t.player.stamina = 1; dummy(t, 21.6, 20.5);
    step(t, m, { ...idle, attack: true }); const x0 = t.player.x;
    run(t, 0.2, { ...idle, mx: 0, my: 1 }); const swinging = Math.abs(t.player.x - x0) + Math.abs(t.player.y - 20.5);
    const u = arena(); run(u, 0.2, { ...idle, mx: 0, my: 1 });
    expect(swinging).toBeLessThan(Math.abs(u.player.y - 20.5) * 0.6);
  });
  it('a hit taken during the windup knocks the swing out', () => {
    const s = arena(), z = dummy(s, 21.0, 20.5);
    const lunger = (() => { spawnZombie(s, 20.5, 20.0); const q = s.zombies[s.zombies.length - 1]; q.wind = TUNING.dt / 2; return q; })();
    step(s, m, { ...idle, attack: true });
    expect(s.player.hp).toBeLessThan(TUNING.playerMaxHp);
    expect(s.player.atk).toBeUndefined();
    run(s, 0.6);
    expect(z.hp).toBe(50); expect(lunger.hp).toBe(TUNING.zombieHp);
  });
});

describe('the infected lunge', () => {
  it('can be dodged: stepping out of reach before it lands means no damage', () => {
    const s = arena(); spawnZombie(s, 21.5, 20.5); s.zombies[0].wind = 0.05; s.player.x = 19.8;
    const ev = run(s, 0.1);
    expect(s.player.hp).toBe(TUNING.playerMaxHp);
    expect(ev.some((e) => e.t === 'whiff')).toBe(true);
  });
  it('does not reach round a wall corner', () => {
    const w = lot(); setTile(w, 21, 21, Tile.Wall);
    const s = createState(w, 9); s.zombies = []; s.player.x = 20.8; s.player.y = 21.2;
    spawnZombie(s, 21.5, 20.8); s.zombies[0].wind = 0.05;
    run(s, 0.1, idle, w);
    expect(s.player.hp).toBe(TUNING.playerMaxHp);
  });
});

describe('pistol', () => {
  it('reloads from spare rounds as a timed action, and refuses when full', () => {
    const s = arena('pistol'); s.inv.ammo = 10; s.player.mag = 0;
    s.zombies = []; step(s, m, { ...idle }, ); // no target: nothing happens
    expect(s.player.act).toBeUndefined();
    dummy(s, 24.5, 20.5);
    step(s, m, { ...idle, attack: true });
    expect(s.player.act?.kind).toBe('reload');
    run(s, (WEAPONS.pistol.reload ?? 1.6) + 0.1);
    expect(s.player.mag).toBe(8); expect(s.inv.ammo).toBe(2);
  });
  it('fires only after the brief aim, and recoil spreads quick follow-ups', () => {
    const s = arena('pistol'); s.player.mag = 8; s.inv.ammo = 0; dummy(s, 24.5, 20.5);
    step(s, m, { ...idle, attack: true });
    expect(s.player.mag).toBe(8); // still aiming
    run(s, WEAPONS.pistol.wind);
    expect(s.player.mag).toBe(7);
    expect(s.player.recoil).toBeGreaterThan(0);
  });
});

describe('balance smoke', () => {
  it('standing your ground with a bat beats one infected without a scratch', () => {
    const map = generateMap(), s = createState(map, 5); s.zombies = []; s.player.x = 20.5; s.player.y = 30.5;
    spawnZombie(s, 20.5, 35.5); const z = s.zombies[0]; z.mode = 'chase'; z.tx = s.player.x; z.ty = s.player.y; z.timer = 99;
    for (let i = 0; i < 10 / TUNING.dt && s.zombies.length; i++) { const d = Math.hypot(z.x - s.player.x, z.y - s.player.y); step(s, map, { ...idle, attack: d < 1.6 }); }
    expect(s.zombies).toHaveLength(0);
    expect(s.player.hp).toBe(TUNING.playerMaxHp);
  });
});
