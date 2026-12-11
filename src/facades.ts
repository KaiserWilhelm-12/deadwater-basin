import { Matrix, Texture } from 'pixi.js';
import { worldToScreen } from './sim/iso';
import type { Building } from './sim/map';
import { STYLE } from './sim/downtown';

/** Height of one upper storey on screen (px). The ground floor keeps the 72 px wall. */
export const STOREY = 36;
/** One repeat of a facade: two tile columns wide (32 px each along the face), one storey tall. Row 0 is the top of the storey. */
const TW = 64, TH = STOREY;

/** Wall colours per style: muted, weathered, nothing saturated. The facade texture is drawn light and tinted with one of these. */
export const STYLE_COL: Record<number, number[]> = {
  [STYLE.glass]: [0x6f8796, 0x5f7482, 0x74888a, 0x66707e],
  [STYLE.ribbon]: [0x9c9a92, 0x8a8e90, 0xa39b8a, 0x8f938a],
  [STYLE.grid]: [0x928d82, 0x7f8283, 0x9a8d7a, 0x868a80],
  [STYLE.brick]: [0x8a4f3e, 0x7c5446, 0x6f4a3c, 0x93705a, 0x84604c],
  [STYLE.stone]: [0xb0a48a, 0xa39880, 0x9c9488, 0xa89a7c],
  [STYLE.parking]: [0x8c8a84, 0x7e7c76, 0x96928a],
  [STYLE.skeleton]: [0x8e8c86],
  [STYLE.flats]: [0xa89c88, 0x8a7a6a, 0x9aa0a0, 0xb49a80],
};

/** Where a window sits in one 32 px tile column of a storey (texture px: u0, u1 across, v0, v1 down from the storey top). Null: no windows to light. */
export const STYLE_WIN: Record<number, [number, number, number, number] | null> = {
  [STYLE.glass]: [3, 15, 6, 33],
  [STYLE.ribbon]: [2, 14, 15, 32],
  [STYLE.grid]: [4, 13, 10, 29],
  [STYLE.brick]: [9, 23, 9, 28],
  [STYLE.stone]: [9, 23, 7, 31],
  [STYLE.parking]: null,
  [STYLE.skeleton]: null,
  [STYLE.flats]: [5, 12, 8, 24],
};

type Px = (x: number, y: number, w: number, h: number, c: string) => void;

/** Paint one storey repeat for a style. Walls are near-white so the tint sets their colour; glass and openings are dark. */
function paint(style: number, px: Px) {
  const col = (f: (c: number) => void) => { for (let c = 0; c < 2; c++) f(c * 32); };
  switch (style) {
    case STYLE.glass: // curtain wall: tall panes, thin mullions, a dark spandrel at each slab
      px(0, 0, TW, TH, '#c4d2dc');
      for (let y = 4; y < TH; y++) px(0, y, TW, 1, `rgba(255,255,255,${(0.22 * (1 - y / TH)).toFixed(3)})`);
      px(0, 0, TW, 4, '#7d8a94');
      for (let x = 0; x < TW; x += 16) px(x, 0, 1, TH, '#eef3f6');
      px(40, 6, 6, 20, 'rgba(255,255,255,0.18)'); // a reflection streak
      break;
    case STYLE.ribbon: // bands of concrete and strip windows
      px(0, 0, TW, TH, '#f0eee6');
      px(0, 15, TW, 17, '#3c4a54');
      for (let x = 0; x < TW; x += 8) px(x, 15, 1, 17, '#8f9aa0');
      px(0, 15, TW, 2, '#5d6b74');
      px(0, 32, TW, 1, '#ffffff');
      px(0, 0, TW, 1, '#d6d3ca');
      break;
    case STYLE.grid: // punched windows in a concrete grid
      px(0, 0, TW, TH, '#ebe7dd');
      col((o) => { for (const u of [4, 20]) { px(o + u, 10, 9, 19, '#38444e'); px(o + u, 10, 9, 2, '#5a6872'); px(o + u - 1, 29, 11, 2, '#ffffff'); } });
      col((o) => px(o, 0, 2, TH, '#d4d0c6'));
      px(0, 0, TW, 2, '#d4d0c6');
      break;
    case STYLE.brick: // brick courses, one tall window per tile with a stone lintel and sill
      px(0, 0, TW, TH, '#dadada');
      for (let y = 2; y < TH; y += 4) { px(0, y, TW, 1, '#c2c2c2'); for (let x = (y >> 2) % 2 ? 0 : 4; x < TW; x += 8) px(x, y - 3, 1, 3, '#c6c6c6'); }
      col((o) => { px(o + 9, 9, 14, 19, '#2e3438'); px(o + 15, 9, 2, 19, '#6a645c'); px(o + 9, 17, 14, 1, '#6a645c'); px(o + 8, 6, 16, 3, '#ffffff'); px(o + 8, 28, 16, 2, '#ffffff'); });
      break;
    case STYLE.stone: // dressed stone, tall windows, a cornice line
      px(0, 0, TW, TH, '#e2e0da');
      for (let y = 9; y < TH; y += 9) px(0, y, TW, 1, '#cbc8c0');
      col((o) => { px(o + 9, 7, 14, 24, '#323a40'); px(o + 9, 7, 14, 3, '#505a60'); px(o + 15, 7, 2, 24, '#7a766c'); px(o + 7, 31, 18, 2, '#ffffff'); });
      px(0, 0, TW, 3, '#ffffff');
      break;
    case STYLE.parking: // open decks: a slab, a dark opening between columns, a solid barrier
      px(0, 0, TW, TH, '#e4e2dc');
      px(0, 4, TW, 19, '#26292b');
      col((o) => { px(o, 4, 4, 19, '#c8c6c0'); px(o + 4, 18, 28, 5, '#33373a'); });
      px(10, 16, 14, 6, '#5a4a40'); px(44, 17, 12, 5, '#4a5a64'); // car roofs glimpsed through the openings
      px(0, 23, TW, 1, '#ffffff');
      break;
    case STYLE.skeleton: // a bare concrete frame: slab and columns, open between (transparent)
      px(0, 0, TW, 6, '#d0cec8');
      px(0, 6, TW, 2, '#7a7870');
      col((o) => { px(o, 6, 5, TH - 6, '#bcbab4'); px(o + 4, 6, 1, TH - 6, '#8a8880'); });
      px(18, 12, 1, TH - 12, '#9a6a3a'); px(50, 8, 1, TH - 8, '#9a6a3a'); // rebar and props
      px(34, 4, 28, 9, 'rgba(208,120,48,0.55)'); // safety netting
      break;
    default: // flats: paired windows, a balcony on every other column
      px(0, 0, TW, TH, '#e6e2da');
      col((o) => { px(o + 5, 8, 7, 16, '#38424a'); px(o + 19, 8, 7, 16, '#38424a'); px(o + 4, 24, 9, 1, '#ffffff'); px(o + 18, 24, 9, 1, '#ffffff'); });
      px(2, 22, 28, 2, '#bcb8b0'); for (let x = 3; x < 30; x += 3) px(x, 16, 1, 6, '#5a5650'); px(2, 15, 28, 1, '#5a5650');
      px(0, 0, TW, 1, '#cfcbc2');
  }
}

const cache = new Map<number, Texture>();
/** The shared, repeating facade texture for a style (made once, on first use). */
export function facadeTex(style: number): Texture {
  let t = cache.get(style);
  if (t) return t;
  const cv = document.createElement('canvas');
  cv.width = TW; cv.height = TH;
  const ctx = cv.getContext('2d')!;
  paint(style, (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); });
  t = Texture.from(cv);
  t.source.addressMode = 'repeat';
  cache.set(style, t);
  return t;
}

/** Texture placement for a building's south (L) or east (R) face: u runs along the face from its south-west / south-east corner, v down from the top of the ground floor. */
export function faceMatrix(b: Building, face: 'L' | 'R', wallH: number): Matrix {
  const yb = b.y + b.h;
  const o = worldToScreen(face === 'L' ? b.x : b.x + b.w, yb);
  return new Matrix(1, face === 'L' ? 0.5 : -0.5, 0, 1, o.x, o.y - wallH);
}

/** Screen height of a building's roof: the ground floor plus its upper storeys. */
export const storeysH = (b: Building, wallH: number) => (b.floors && b.floors > 1 ? wallH + (b.floors - 1) * STOREY : wallH);
