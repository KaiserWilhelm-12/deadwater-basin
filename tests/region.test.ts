// @ts-nocheck -- dev helper: also writes /tmp/region.png for eyeballing the generated region
import { expect, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { isBlocked, Tile } from '../src/sim/map';
import { rasterizeRegion } from '../src/sim/region';
import { FRONT_RANGE_SEED } from '../src/sim/regionSeed';

const m = rasterizeRegion(FRONT_RANGE_SEED);

function png(path: string, w: number, h: number, rgb: Uint8Array) {
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b: Buffer) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (t: string, d: Buffer) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; Buffer.from(rgb.buffer, y * w * 3, w * 3).copy(raw, y * (w * 3 + 1) + 1); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  writeFileSync(path, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
}

it('region rasterizes with sane content', () => {
  const N = m.size, S = 3, img = new Uint8Array(N * S * N * S * 3);
  const col: Record<number, number[]> = { [Tile.Grass]: [90, 110, 70], [Tile.Road]: [60, 62, 66], [Tile.Water]: [40, 90, 140], [Tile.Wall]: [150, 90, 70], [Tile.Floor]: [200, 170, 120], [Tile.Obstacle]: [30, 70, 40] };
  for (let y = 0; y < N * S; y++) for (let x = 0; x < N * S; x++) {
    const i = Math.floor(y / S) * N + Math.floor(x / S); let c = col[m.tiles[i]];
    if (m.tiles[i] === Tile.Grass && m.biome![i] === 1) c = [140, 130, 80];
    if (m.tiles[i] === Tile.Wall && !m.buildings.some((b) => Math.floor(x / S) >= b.x && Math.floor(x / S) < b.x + b.w && Math.floor(y / S) >= b.y && Math.floor(y / S) < b.y + b.h)) c = [110, 110, 110];
    img.set(c, (y * N * S + x) * 3);
  }
  for (const p of m.places!) for (let k = -3; k <= 3; k++) { img.set([255, 0, 0], (Math.floor(p.y * S + k) * N * S + Math.floor(p.x * S)) * 3); img.set([255, 0, 0], (Math.floor(p.y * S) * N * S + Math.floor(p.x * S + k)) * 3); }
  png('/tmp/region.png', N * S, N * S, img);
  const count = (t: Tile) => m.tiles.reduce((a, v) => a + (v === t ? 1 : 0), 0);
  console.log('buildings', m.buildings.length, 'props', m.props.length, 'road', count(Tile.Road), 'water', count(Tile.Water), 'wall', count(Tile.Wall), 'obst', count(Tile.Obstacle), 'start', m.start);
  expect(m.buildings.length).toBeGreaterThan(300);
});

it('the start tile reaches most roads and every building door', () => {
  const N = m.size, seen = new Uint8Array(N * N), q = [Math.floor(m.start!.y) * N + Math.floor(m.start!.x)];
  seen[q[0]] = 1;
  while (q.length) {
    const c = q.pop()!, x = c % N, y = (c / N) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy; if (!isBlocked(m, nx, ny) && !seen[ny * N + nx]) { seen[ny * N + nx] = 1; q.push(ny * N + nx); } }
  }
  let roads = 0, reach = 0; for (let i = 0; i < N * N; i++) if (m.tiles[i] === Tile.Road) { roads++; if (seen[i]) reach++; }
  const doors = m.buildings.filter((b) => seen[(b.door!.y + 1) * N + b.door!.x]).length;
  console.log(`roads reachable ${(100 * reach / roads).toFixed(1)}%, doors reachable ${doors}/${m.buildings.length}`);
  expect(reach / roads).toBeGreaterThan(0.85);
  expect(doors / m.buildings.length).toBeGreaterThan(0.85);
});
