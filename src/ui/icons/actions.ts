import type { Draw } from './pixel';
import { hammer } from './items';
import { wrench } from './people';

/** Action buttons and utility toggles. */
const pack: Draw = (p) => {
  p.rect(4, 4, 8, 10, 'e'); p.rect(5, 3, 6, 1, 'e'); p.rect(6, 1, 4, 1, 'E'); p.px(6, 2, 'E').px(9, 2, 'E');
  p.rect(4, 4, 8, 4, 'E'); p.px(7, 7, 'y').px(8, 7, 'y'); p.rect(5, 10, 6, 3, 'E'); p.rect(3, 9, 1, 4, 'E').rect(12, 9, 1, 4, 'E');
};
const sneak: Draw = (p) => {
  p.ell(7.5, 8, 6, 3, 'w'); p.disc(7.5, 8.5, 2.2, 'u'); p.rect(7, 8, 2, 2, 'k');
  for (let y = 0; y < 8; y++) for (let x = 0; x < 16; x++) if (p.g[y][x] !== '.') p.g[y][x] = 'G'; // heavy lid: peeking
};
const search: Draw = (p) => { p.line(9, 9, 13, 13, 'b', 2); p.disc(6.5, 6.5, 4.5, 'M'); p.disc(6.5, 6.5, 3, 'c'); p.px(5, 4, 'W').px(4, 5, 'W'); };
const hand: Draw = (p) => { p.rect(3, 3, 2, 5, 's').rect(6, 2, 2, 6, 's').rect(9, 2, 2, 6, 's').rect(12, 4, 2, 4, 's'); p.rect(3, 7, 11, 5, 's'); p.rect(1, 8, 2, 3, 's'); p.rect(4, 12, 8, 2, 'u'); };
const burst: Draw = (p) => {
  p.disc(7.5, 7.5, 3, 'y'); p.px(7, 7, 'W').px(8, 7, 'W');
  p.rect(7, 1, 2, 4, 'o').rect(7, 11, 2, 4, 'o').rect(1, 7, 4, 2, 'o').rect(11, 7, 4, 2, 'o');
  p.line(3, 3, 5, 5, 'o').line(12, 3, 10, 5, 'o').line(3, 12, 5, 10, 'o').line(12, 12, 10, 10, 'o');
};
const speaker: Draw = (p) => { p.rect(2, 6, 3, 4, 'g'); for (let i = 0; i < 4; i++) p.rect(5 + i, 5 - i, 1, 6 + 2 * i, 'g'); };
const sliders: Draw = (p) => { for (const y of [4, 8, 12]) p.rect(2, y, 12, 1, 'G'); p.rect(4, 3, 2, 3, 'y').rect(10, 7, 2, 3, 'y').rect(7, 11, 2, 3, 'y'); };
const map: Draw = (p) => { p.rect(2, 3, 4, 10, 't').rect(6, 4, 4, 10, 'S').rect(10, 3, 4, 10, 't'); p.line(3, 10, 12, 6, 'u'); p.px(4, 5, 'e').px(5, 6, 'e').px(11, 11, 'e'); p.rect(11, 8, 2, 2, 'r'); };

export const ACT_ICONS: Record<string, Draw | Draw[]> = {
  pack, craft: [wrench, (p) => p.flipX(), hammer], sneak, loot: search, use: hand, attack: burst,
  soundOn: [speaker, (p) => { p.line(11, 6, 11, 9, 'w'); p.px(10, 5, 'w').px(10, 10, 'w'); p.line(13, 4, 13, 11, 'w'); p.px(12, 3, 'w').px(12, 12, 'w'); }],
  soundOff: [speaker, (p) => p.line(10, 5, 14, 10, 'r').line(14, 5, 10, 10, 'r')],
  quality: sliders, map,
};
