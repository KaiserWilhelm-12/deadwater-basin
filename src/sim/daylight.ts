import { TUNING } from './items';

/** 0 = full daylight, 1 = deepest night, for game time t. The single source for the screen tint, spawn pacing and infected sight. */
export const darknessAt = (t: number) => {
  const p = (t % TUNING.dayLength) / TUNING.dayLength;
  if (p < 0.6) return 0;
  if (p < 0.7) return (p - 0.6) / 0.1;
  if (p < 0.95) return 1;
  return (1 - p) / 0.05;
};
