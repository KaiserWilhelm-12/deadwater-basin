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

/** Capped A* over tiles (8-dir, no corner cutting). Returns tile-centre waypoints or null. */
export function findPath(m: GameMap, sx: number, sy: number, gx: number, gy: number, maxNodes = 600): Vec[] | null {
  const S = m.size;
  const start = Math.floor(sy) * S + Math.floor(sx), goal = Math.floor(gy) * S + Math.floor(gx);
  if (start === goal) return [];
  const h = (i: number) => Math.hypot((i % S) - (goal % S), Math.floor(i / S) - Math.floor(goal / S));
  const g = new Map<number, number>([[start, 0]]);
  const from = new Map<number, number>();
  const open: number[] = [start];
  const closed = new Set<number>();
  let expanded = 0;
  while (open.length && expanded < maxNodes) {
    let bi = 0;
    for (let i = 1; i < open.length; i++) if (g.get(open[i])! + h(open[i]) < g.get(open[bi])! + h(open[bi])) bi = i;
    const cur = open.splice(bi, 1)[0];
    if (cur === goal) {
      const out: Vec[] = [];
      for (let c = cur; c !== start; c = from.get(c)!) out.push({ x: (c % S) + 0.5, y: Math.floor(c / S) + 0.5 });
      return out.reverse();
    }
    closed.add(cur); expanded++;
    const cx = cur % S, cy = Math.floor(cur / S);
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = cx + dx, ny = cy + dy;
        if (isBlocked(m, nx, ny) || closed.has(ny * S + nx)) continue;
        if (dx && dy && (isBlocked(m, cx + dx, cy) || isBlocked(m, cx, cy + dy))) continue;
        const ni = ny * S + nx, ng = g.get(cur)! + (dx && dy ? 1.414 : 1);
        if (ng < (g.get(ni) ?? Infinity)) { g.set(ni, ng); from.set(ni, cur); if (!open.includes(ni)) open.push(ni); }
      }
  }
  return null;
}
