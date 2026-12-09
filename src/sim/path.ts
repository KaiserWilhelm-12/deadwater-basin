import { GameMap, isBlocked, Tile, tileAt } from './map';
import type { Vec } from './iso';

/** Wall-only line of sight, sampled every <=0.2 tiles so diagonal corners cannot be skipped. */
export function losClear(m: GameMap, x0: number, y0: number, x1: number, y1: number): boolean {
  const dx = x1 - x0, dy = y1 - y0;
  const n = Math.ceil(Math.hypot(dx, dy) / 0.2);
  for (let i = 1; i < n; i++) if (tileAt(m, x0 + (dx * i) / n, y0 + (dy * i) / n) === Tile.Wall) return false;
  return true;
}

/** Like losClear but any movement blocker (water, obstacles) counts: can a body walk this straight line? */
export function walkClear(m: GameMap, x0: number, y0: number, x1: number, y1: number): boolean {
  const dx = x1 - x0, dy = y1 - y0;
  const n = Math.ceil(Math.hypot(dx, dy) / 0.2);
  for (let i = 1; i < n; i++) if (isBlocked(m, x0 + (dx * i) / n, y0 + (dy * i) / n)) return false;
  return true;
}

/** Binary min-heap of (priority, node) pairs with lazy deletion: stale entries are skipped on pop. */
class MinHeap {
  private f: number[] = []; private n: number[] = [];
  get size() { return this.f.length; }
  push(f: number, n: number) {
    let i = this.f.length; this.f.push(f); this.n.push(n);
    while (i > 0) { const p = (i - 1) >> 1; if (this.f[p] <= f) break; this.f[i] = this.f[p]; this.n[i] = this.n[p]; i = p; }
    this.f[i] = f; this.n[i] = n;
  }
  pop(): number {
    const top = this.n[0], lf = this.f.pop()!, ln = this.n.pop()!, len = this.f.length;
    if (len) {
      let i = 0;
      for (;;) { let c = 2 * i + 1; if (c >= len) break; if (c + 1 < len && this.f[c + 1] < this.f[c]) c++; if (this.f[c] >= lf) break; this.f[i] = this.f[c]; this.n[i] = this.n[c]; i = c; }
      this.f[i] = lf; this.n[i] = ln;
    }
    return top;
  }
}

/** Capped A* over tiles (8-dir, no corner cutting). Returns tile-centre waypoints or null. */
export function findPath(m: GameMap, sx: number, sy: number, gx: number, gy: number, maxNodes = 600): Vec[] | null {
  const S = m.size;
  const start = Math.floor(sy) * S + Math.floor(sx), goal = Math.floor(gy) * S + Math.floor(gx);
  if (start === goal) return [];
  const gX = goal % S, gY = Math.floor(goal / S);
  const h = (i: number) => Math.hypot((i % S) - gX, Math.floor(i / S) - gY);
  const g = new Map<number, number>([[start, 0]]);
  const from = new Map<number, number>();
  const open = new MinHeap();
  open.push(h(start), start);
  const closed = new Set<number>();
  let expanded = 0;
  while (open.size && expanded < maxNodes) {
    const cur = open.pop();
    if (closed.has(cur)) continue;
    if (cur === goal) {
      const out: Vec[] = [];
      for (let c = cur; c !== start; c = from.get(c)!) out.push({ x: (c % S) + 0.5, y: Math.floor(c / S) + 0.5 });
      return out.reverse();
    }
    closed.add(cur); expanded++;
    const cx = cur % S, cy = Math.floor(cur / S), gc = g.get(cur)!;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = cx + dx, ny = cy + dy;
        if (isBlocked(m, nx, ny) || closed.has(ny * S + nx)) continue;
        if (dx && dy && (isBlocked(m, cx + dx, cy) || isBlocked(m, cx, cy + dy))) continue;
        const ni = ny * S + nx, ng = gc + (dx && dy ? 1.414 : 1);
        if (ng < (g.get(ni) ?? Infinity)) { g.set(ni, ng); from.set(ni, cur); open.push(ng + h(ni), ni); }
      }
  }
  return null;
}
