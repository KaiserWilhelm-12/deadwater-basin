/** Tiny pixel-art icon kit: draw on a 16x16 grid with palette letters, then every icon gets the same lighting and 1px outline, so the whole set shares one look. */

export const SIZE = 16;
/** One muted palette for every icon, so they sit with the rendered world sprites. '.' is transparent. */
export const PALETTE: Record<string, number> = {
  k: 0x15140f, // near-black detail
  w: 0xe2dcc6, W: 0xf6f0dc, // off-white, highlight
  g: 0xa3a397, G: 0x74756b, d: 0x4a4b43, // greys
  m: 0xbfc3ba, M: 0x7d8079, // metal
  r: 0xb04a3c, R: 0x73302a, // red
  o: 0xc8803a, y: 0xd9b44a, Y: 0x8f7330, // orange, amber
  t: 0xc09a6a, b: 0x8c613d, B: 0x5c3f28, // wood: tan, brown, dark
  l: 0x7fa04a, e: 0x5f7a3a, E: 0x3f5228, // greens
  u: 0x5683a8, U: 0x34506e, c: 0x9cc0cc, // blues
  s: 0xd4a47e, S: 0xa87650, // skin
  p: 0xc98f8a, P: 0x8f5a58, // pink
  v: 0x6e4f8c, // berry
};
const OUTLINE = 0x15140f;

/** Drawing pen over a 16x16 grid of palette letters. Out-of-range pixels are ignored; centres may be fractional (7.5 = between pixels 7 and 8). */
export class Pen {
  readonly g: string[][] = Array.from({ length: SIZE }, () => Array<string>(SIZE).fill('.'));
  px(x: number, y: number, c: string) { if (x >= 0 && x < SIZE && y >= 0 && y < SIZE) this.g[y][x] = c; return this; }
  rect(x: number, y: number, w: number, h: number, c: string) { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.px(i, j, c); return this; }
  clear(x: number, y: number, w = 1, h = 1) { return this.rect(x, y, w, h, '.'); }
  /** Bresenham line; `w` > 1 stamps a w x w square at each step. */
  line(x0: number, y0: number, x1: number, y1: number, c: string, w = 1) {
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let e = dx + dy, x = x0, y = y0;
    for (;;) {
      this.rect(x, y, w, w, c);
      if (x === x1 && y === y1) break;
      const e2 = 2 * e;
      if (e2 >= dy) { e += dy; x += sx; }
      if (e2 <= dx) { e += dx; y += sy; }
    }
    return this;
  }
  ell(cx: number, cy: number, rx: number, ry: number, c: string) {
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) if (((x - cx) / (rx + 0.35)) ** 2 + ((y - cy) / (ry + 0.35)) ** 2 <= 1) this.px(x, y, c);
    return this;
  }
  disc(cx: number, cy: number, r: number, c: string) { return this.ell(cx, cy, r, r, c); }
  /** Paint rows of letters at (x, y); '.' leaves the pixel alone. */
  rows(x: number, y: number, lines: string[]) { lines.forEach((l, j) => [...l].forEach((c, i) => { if (c !== '.') this.px(x + i, y + j, c); })); return this; }
  /** Swap colours, e.g. recolour a water drop into a blood drop. */
  swap(map: Record<string, string>) { for (const row of this.g) for (let i = 0; i < SIZE; i++) row[i] = map[row[i]] ?? row[i]; return this; }
  flipX() { for (const row of this.g) row.reverse(); return this; }
}
export type Draw = (p: Pen) => void;

export function grid(draw: Draw | Draw[]): string[][] {
  const p = new Pen();
  for (const d of Array.isArray(draw) ? draw : [draw]) d(p);
  return p.g;
}

const mix = (c: number, t: number, k: number) => {
  const ch = (s: number) => Math.round(((c >> s) & 255) * (1 - k) + ((t >> s) & 255) * k);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
};

/** RGBA pixels: shared light from the top-left (lit top edges, shaded bottom and right edges), then a 1px outline around every shape. */
export function pixels(g: string[][]): Uint8ClampedArray {
  const out = new Uint8ClampedArray(SIZE * SIZE * 4);
  const on = (x: number, y: number) => x >= 0 && x < SIZE && y >= 0 && y < SIZE && g[y][x] !== '.';
  const put = (x: number, y: number, c: number) => { const o = (y * SIZE + x) * 4; out[o] = c >> 16; out[o + 1] = (c >> 8) & 255; out[o + 2] = c & 255; out[o + 3] = 255; };
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const ch = g[y][x];
    if (ch !== '.') {
      let c = PALETTE[ch] ?? 0xff00ff;
      if (ch !== 'k') {
        if (!on(x, y - 1) && on(x, y + 1)) c = mix(c, 0xffffff, 0.2);
        else if (!on(x, y + 1) && on(x, y - 1)) c = mix(c, 0x000000, 0.28);
        if (!on(x + 1, y) && on(x - 1, y)) c = mix(c, 0x000000, 0.16);
      }
      put(x, y, c);
    } else if (on(x - 1, y) || on(x + 1, y) || on(x, y - 1) || on(x, y + 1)) put(x, y, OUTLINE);
  }
  return out;
}

const cache = new Map<string, string>();
/** PNG data URL for a finished icon, made once per id. */
export function dataUrl(id: string, draw: Draw | Draw[]): string {
  const hit = cache.get(id); if (hit) return hit;
  const c = document.createElement('canvas'); c.width = SIZE; c.height = SIZE;
  const x = c.getContext('2d')!, img = x.createImageData(SIZE, SIZE);
  img.data.set(pixels(grid(draw)));
  x.putImageData(img, 0, 0);
  const url = c.toDataURL('image/png'); cache.set(id, url); return url;
}
