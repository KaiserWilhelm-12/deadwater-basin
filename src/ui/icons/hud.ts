import type { Draw } from './pixel';

/** Survival needs, status effects (moodles) and the info line. */
export const heart: Draw = (p) => { p.disc(5, 5.5, 3, 'r').disc(10, 5.5, 3, 'r'); for (let i = 0; i < 6; i++) p.rect(2 + i, 7 + i, 12 - 2 * i, 1, 'r'); p.px(4, 4, 'W'); };
const bolt: Draw = (p) => p.rows(1, 1, [
  '........yyyy',
  '.......yyyy.',
  '......yyyy..',
  '.....yyyy...',
  '....yyyyyyyy',
  '.......yyyy.',
  '......yyyy..',
  '.....yyyy...',
  '....yyy.....',
  '...yy.......',
  '..y.........',
]);
export const can: Draw = (p) => { p.ell(7.5, 3.5, 3.6, 1.1, 'm'); p.rect(4, 5, 8, 8, 'r'); p.rect(4, 7, 8, 3, 'w'); p.rect(5, 8, 6, 1, 'y'); p.rect(4, 12, 8, 1, 'M'); };
export const drop: Draw = (p) => { p.rect(7, 2, 2, 2, 'u'); p.rect(6, 4, 4, 1, 'u'); p.rect(5, 5, 6, 1, 'u'); p.disc(7.5, 9, 4, 'u'); p.rect(5, 8, 1, 3, 'c'); p.px(6, 7, 'c'); };
const thermo: Draw = (p) => { p.rect(6, 2, 4, 9, 'g'); p.disc(7.5, 11.5, 3, 'g'); p.rect(7, 4, 2, 7, 'r'); p.disc(7.5, 11.5, 2, 'r'); p.clear(6, 2).clear(9, 2); p.rect(10, 4, 2, 1, 'g').rect(10, 7, 2, 1, 'g'); };
export const flake: Draw = (p) => {
  p.line(7, 2, 7, 14, 'c').line(1, 8, 13, 8, 'c').line(3, 4, 11, 12, 'c').line(11, 4, 3, 12, 'c');
  p.px(6, 3, 'c').px(8, 3, 'c').px(6, 13, 'c').px(8, 13, 'c').px(2, 7, 'c').px(2, 9, 'c').px(12, 7, 'c').px(12, 9, 'c');
};
const virus: Draw = (p) => {
  p.disc(7.5, 7.5, 4, 'l');
  p.rect(7, 2, 2, 2, 'e').rect(7, 12, 2, 2, 'e').rect(2, 7, 2, 2, 'e').rect(12, 7, 2, 2, 'e');
  p.px(4, 4, 'e').px(11, 4, 'e').px(4, 11, 'e').px(11, 11, 'e');
  p.px(6, 6, 'E').px(9, 8, 'E').px(7, 10, 'E').px(10, 5, 'E');
};
const plaster: Draw = (p) => { p.line(2, 2, 11, 11, 't', 3).line(11, 2, 2, 11, 't', 3); p.rect(6, 6, 4, 4, 'w'); p.px(7, 7, 'g').px(8, 8, 'g'); };
const weight: Draw = (p) => { p.disc(7.5, 9.5, 4.5, 'd'); p.rect(5, 2, 6, 2, 'G').rect(4, 3, 2, 4, 'G').rect(10, 3, 2, 4, 'G'); p.clear(6, 4, 4, 2); p.rect(5, 10, 6, 1, 'G'); };
const sun: Draw = (p) => {
  p.disc(7.5, 7.5, 3, 'y'); p.px(6, 6, 'W');
  for (const [x, y] of [[7, 1], [7, 13], [1, 7], [13, 7], [3, 3], [11, 3], [3, 11], [11, 11]]) p.rect(x, y, 2, 2, 'o');
};
const moon: Draw = (p) => { p.disc(7.5, 7.5, 5, 'y'); p.disc(10.5, 5.5, 4, '.'); };
const cloudAt = (dy: number): Draw => (p) => { p.disc(5.5, 8.5 + dy, 3, 'g').disc(9.5, 7 + dy, 3.5, 'g').disc(12, 9.5 + dy, 2, 'g'); p.rect(3, 9 + dy, 10, 3, 'g'); };
const skull: Draw = (p) => { p.disc(7.5, 6.5, 5, 'w'); p.rect(5, 10, 6, 3, 'w'); p.rect(4, 6, 3, 3, 'k').rect(9, 6, 3, 3, 'k'); p.px(7, 9, 'k').px(8, 9, 'k'); p.px(6, 12, 'k').px(9, 12, 'k'); };
const clock: Draw = (p) => { p.disc(7.5, 7.5, 6, 'w'); p.line(7, 3, 7, 8, 'k').line(7, 8, 11, 8, 'k'); p.px(7, 2, 'G').px(13, 7, 'G').px(7, 13, 'G').px(2, 7, 'G'); };

export const HUD_ICONS: Record<string, Draw | Draw[]> = {
  health: heart, stamina: bolt, food: can, water: drop, warmth: thermo,
  cold: flake, bleeding: [drop, (p) => p.swap({ u: 'r', c: 'p' })], infected: virus, injured: plaster,
  hurt: [heart, (p) => p.line(8, 3, 6, 7, 'k').line(6, 7, 9, 9, 'k').line(9, 9, 7, 12, 'k')], load: weight,
  day: sun, night: moon, clear: sun, cloudy: cloudAt(0),
  rain: [cloudAt(-3), (p) => p.line(4, 11, 3, 13, 'u').line(8, 11, 7, 13, 'u').line(12, 11, 11, 13, 'u')], snow: flake,
  kills: skull, time: clock,
};
