/** Seeded mulberry32. The state lives in the game state (`s.rng`) so saves and tests reproduce. */
export function rand(s: { rng: number }): number {
  s.rng = (s.rng + 0x6d2b79f5) | 0;
  let t = Math.imul(s.rng ^ (s.rng >>> 15), 1 | s.rng);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export const randRange = (s: { rng: number }, a: number, b: number) => a + rand(s) * (b - a);
export const randInt = (s: { rng: number }, a: number, b: number) => Math.floor(randRange(s, a, b + 1));
