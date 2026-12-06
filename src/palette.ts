/** Deadwater palette: slate, basalt, moss, wet cedar, rust, fog, sodium lamp. Muted on purpose so figures and loot pop. */
export const PAL = {
  grass: 0x3f4f3a, grassAlt: 0x465842, verge: 0x4d4a3e, road: 0x2e343a, roadLine: 0x7d7a62, puddle: 0x6f8794,
  water: 0x25414a, floor: 0x5d4e3d, basalt: 0x2f353b, basaltTop: 0x4a5258,
  cedar: [0x4e3d30, 0x574435, 0x463a31], cedarDark: 0x2e2520, roofs: [0x6a3f2c, 0x39444d, 0x384836],
  window: 0x2a343b, windowLit: 0xc89a52, sodium: 0xffb35a, fog: 0x9aa6a8, night: 0x070d22,
} as const;

/** Multiply a 0xRRGGBB colour by f (clamped). */
export function shade(c: number, f: number): number {
  const r = Math.min(255, ((c >> 16) & 255) * f), g = Math.min(255, ((c >> 8) & 255) * f), b = Math.min(255, (c & 255) * f);
  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b);
}

/** Blend colour a toward b by k (0..1). */
export function mix(a: number, b: number, k: number): number {
  const ch = (s: number) => Math.round(((a >> s) & 255) * (1 - k) + ((b >> s) & 255) * k);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

/** Cheap deterministic hash in [0,1). */
export const hash2 = (x: number, y: number): number => {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
