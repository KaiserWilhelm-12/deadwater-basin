import type { GameState } from './sim/state';

interface P { x: number; y: number }
const near1 = (a: P, x: number, y: number) => Math.abs(a.x - x) < 1.5 && Math.abs(a.y - y) < 1.5;

/** Render-time interpolation: remembers each moving thing's position one sim tick ago so drawing can blend toward the current tick.
 *  Without it, frames that run 0 or 2 sim steps make everything stutter even at a steady 60 fps. */
export class Interp {
  alpha = 0;
  private prev = new Map<string, P>();
  private out: P = { x: 0, y: 0 };

  /** Call right before each sim step. */
  snap(s: GameState) {
    const put = (k: string, o: P) => { const p = this.prev.get(k); if (p) { p.x = o.x; p.y = o.y; } else this.prev.set(k, { x: o.x, y: o.y }); };
    put('p', s.player);
    for (const z of s.zombies) put(`z${z.id}`, z);
    for (const c of s.cars) put(`c${c.id}`, c);
    const npcs = s.npcs ?? [];
    for (const n of npcs) put(`n${n.id}`, n);
    if (this.prev.size > s.zombies.length + s.cars.length + npcs.length + 80) { // forget the dead
      const live = new Set(['p', ...s.zombies.map((z) => `z${z.id}`), ...s.cars.map((c) => `c${c.id}`), ...npcs.map((n) => `n${n.id}`)]);
      for (const k of this.prev.keys()) if (!live.has(k)) this.prev.delete(k);
    }
  }

  /** Where to draw `o` now. The returned object is reused: read it before the next call. */
  at(key: string, o: P): P {
    const p = this.prev.get(key), a = this.alpha;
    if (!p || !near1(p, o.x, o.y)) { this.out.x = o.x; this.out.y = o.y; } // new or teleported: no blend
    else { this.out.x = p.x + (o.x - p.x) * a; this.out.y = p.y + (o.y - p.y) * a; }
    return this.out;
  }
}
