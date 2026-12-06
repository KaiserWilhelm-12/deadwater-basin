import { TUNING } from './items';

export type Gait = 'stand' | 'sneak' | 'walk' | 'run';

/** One source of truth for gait: the noise zombies hear and the animation Ali sees come from the same band. */
export function gaitOf(mag: number): Gait {
  return mag < 0.1 ? 'stand' : mag < 0.45 ? 'sneak' : mag < 0.75 ? 'walk' : 'run';
}

export const GAIT_NOISE: Record<Gait, number> = {
  stand: TUNING.quietNoise, sneak: TUNING.sneakNoise, walk: TUNING.walkNoise, run: TUNING.runNoise,
};
