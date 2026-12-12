import { describe, expect, it } from 'vitest';
import CAT from '../src/data/creator.json';
import { HEAD_H, NEUTRAL, pose } from '../src/anim/pose';
import { layerScale, MODEL_M, PX_M, PX_UP, STAND_M } from '../src/anim/scale';
import { CAR_SCALE, sheetHeightM } from '../src/anim/sprites';
import TOBIAS from '../public/chars/tobias.json';
import PRIYA from '../public/chars/priya.json';
import { VEHICLES } from '../src/sim/vehicle';
import M_BODY from '../public/chars/L_m_body.json';
import F_BODY from '../public/chars/L_f_body.json';

const ANCHOR_Y = 104; // feet in the 112x128 layered cell (blender/dw_cam.py)
const ATLAS = { m: M_BODY, f: F_BODY } as Record<'m' | 'f', { frames: Record<string, { spriteSourceSize: { y: number } }> }>;
const crownRaw = (sex: 'm' | 'f') => ANCHOR_Y - ATLAS[sex].frames.idle_S_00.spriteSourceSize.y;

describe('world scale', () => {
  it('is the projection of a 1 m tile: 32x16 px diamonds, a camera 30 degrees down', () => {
    expect(PX_M * Math.SQRT1_2).toBeCloseTo(32, 6);
    expect(PX_UP / PX_M).toBeCloseTo(Math.cos(Math.PI / 6), 6);
  });
  it('the body-model heights match the atlases (top rows are faint hair and edge alpha, up to 0.09 m)', () => {
    for (const sex of ['m', 'f'] as const) {
      const fromAtlas = crownRaw(sex) / PX_UP;
      expect(fromAtlas - MODEL_M[sex], sex).toBeGreaterThanOrEqual(0);
      expect(fromAtlas - MODEL_M[sex], sex).toBeLessThan(0.09);
    }
  });
  it('the layered and procedural paths stand the same height', () => {
    for (const sex of ['m', 'f'] as const) {
      const layered = MODEL_M[sex] * PX_UP * layerScale(sex); // crown px of the scaled sprite
      const j = pose(NEUTRAL), puppet = (j.head.z + HEAD_H / 2) * STAND_M[sex] * PX_UP; // crown px of the projected rig
      expect(Math.abs(puppet - layered) / layered, sex).toBeLessThan(0.03);
    }
  });
  it('every build is an adult height', () => {
    for (const sex of ['m', 'f'] as const) for (const b of CAT.builds) {
      const h = STAND_M[sex] * b.height;
      expect(h, `${sex} ${b.id}`).toBeGreaterThan(1.5); expect(h, `${sex} ${b.id}`).toBeLessThan(1.95);
    }
    const hs = CAT.builds.map((b) => b.height);
    expect(Math.max(...hs) - Math.min(...hs)).toBeGreaterThan(0.1); // short to tall is a visible difference
  });
  it('cars are drawn at camera scale, so the sprite covers the collision footprint', () => {
    expect(CAR_SCALE).toBe(1);
    expect(VEHICLES[0].len).toBe(4.6); // blender/cars.py builds the sedan 4.6 m long
  });
});

describe('adult proportions of the rig', () => {
  const j = pose(NEUTRAL), crown = j.head.z + HEAD_H / 2;
  it('stands one height tall on the ground', () => {
    expect(crown).toBeCloseTo(1, 2);
    expect(Math.min(j.ftL.z, j.ftR.z)).toBeCloseTo(0, 3);
  });
  it('has a head about an eighth of its height', () => {
    expect(HEAD_H).toBeGreaterThan(1 / 8.5); expect(HEAD_H).toBeLessThan(1 / 7);
  });
  it('hangs its elbows at the waist and its fingertips at mid-thigh', () => {
    expect(j.elL.z).toBeGreaterThan(0.58); expect(j.elL.z).toBeLessThan(0.67);
    const tips = j.haL.z - 0.054, midThigh = (j.hpL.z + j.knL.z) / 2;
    expect(Math.abs(tips - midThigh)).toBeLessThan(0.04);
  });
  it('puts the hips a little above half height and the knees near a quarter', () => {
    expect(j.hpL.z).toBeGreaterThan(0.5); expect(j.hpL.z).toBeLessThan(0.56);
    expect(j.knL.z).toBeGreaterThan(0.25); expect(j.knL.z).toBeLessThan(0.31);
  });
  it('sizes the single-sheet stand-in rig to the sheet it replaces (tallest and shortest survivor, measured by alpha bbox)', () => {
    expect(sheetHeightM({ sheet: { data: TOBIAS } })).toBeCloseTo(2.07, 1);
    expect(sheetHeightM({ sheet: { data: PRIYA } })).toBeCloseTo(1.53, 1);
  });
});
