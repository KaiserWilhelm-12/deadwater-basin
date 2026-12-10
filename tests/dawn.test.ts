import { describe, expect, it } from 'vitest';
import { generateMap } from '../src/sim/map';
import { createState, GameEvent } from '../src/sim/state';
import { darkness, restockAtDawn, step } from '../src/sim/step';
import { TUNING } from '../src/sim/items';

const map = generateMap();
const idle = { mx: 0, my: 0, attack: false, interact: false };

describe('dawn resupply', () => {
  it('refills some looted containers, never one within 15 tiles of the player, and announces it', () => {
    const s = createState(map, 7); s.zombies = [];
    s.player.x = 0.5; s.player.y = 0.5;
    s.containers = [];
    for (let i = 0; i < 200; i++) s.containers.push({ id: i + 1, x: i < 100 ? 3 : 40, y: 0.5, looted: true, items: {} });
    const ev: GameEvent[] = [];
    restockAtDawn(s, ev);
    const near = s.containers.filter((c) => c.x < 10), far = s.containers.filter((c) => c.x > 10);
    expect(near.every((c) => c.looted)).toBe(true);
    const refilled = far.filter((c) => !c.looted);
    expect(refilled.length).toBeGreaterThan(20); expect(refilled.length).toBeLessThan(60); // ~40% of 100
    expect(refilled.every((c) => Object.keys(c.items).length > 0)).toBe(true);
    expect(ev).toContainEqual({ t: 'msg', text: 'New supplies were left out overnight' });
  });
  it('fires when the day number increments', () => {
    const s = createState(map, 9); s.zombies = []; s.player.x = 0.5; s.player.y = 0.5;
    s.containers = Array.from({ length: 50 }, (_, i) => ({ id: i + 1, x: 40, y: 40, looted: true, items: {} }));
    s.time = TUNING.dayLength - 0.01; s.rng = 1;
    let msg = false;
    for (let i = 0; i < 3; i++) for (const e of step(s, map, idle)) if (e.t === 'msg' && e.text.includes('overnight')) msg = true;
    expect(s.time).toBeGreaterThan(TUNING.dayLength);
    expect(msg).toBe(true);
  });
});

describe('night pacing', () => {
  it('starts in the early morning and is dark at night', () => {
    const s = createState(map, 1);
    expect(s.time).toBeCloseTo(0.05 * TUNING.dayLength);
    expect(darkness(s)).toBe(0);
    s.time = 0.8 * TUNING.dayLength; expect(darkness(s)).toBe(1);
    expect(TUNING.nightRespawnSecs).toBeLessThan(TUNING.respawnSecs); expect(TUNING.nightZombieCap).toBeGreaterThan(TUNING.zombieCap);
  });
});

describe('chase tuning', () => {
  it('catches a walker from 8 tiles in 12-16 s, but cannot catch a sprinter', () => {
    const t = 8 / (TUNING.speedChase - TUNING.walkSpeed);
    expect(t).toBeGreaterThan(12); expect(t).toBeLessThan(16);
    expect(TUNING.speedChase).toBeLessThan(TUNING.sprintSpeed);
  });
});
