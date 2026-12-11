import type { Draw } from './pixel';

/** Occupation icons (ids from data/occupations.json). */
const boot: Draw = (p) => {
  p.rect(4, 2, 5, 9, 'b'); p.rect(4, 9, 8, 3, 'b'); p.disc(11.5, 10, 1.6, 'b'); p.rect(3, 12, 11, 2, 'B'); p.rect(4, 2, 5, 1, 'B');
  for (const [x, y] of [[5, 4], [7, 4], [6, 5], [5, 6], [7, 6], [6, 7]]) p.px(x, y, 'w');
};
const medbag: Draw = (p) => { p.rect(6, 2, 4, 1, 'd').rect(5, 2, 1, 3, 'd').rect(10, 2, 1, 3, 'd'); p.rect(2, 5, 12, 9, 'e'); p.rect(2, 5, 12, 1, 'E'); p.rect(7, 7, 2, 6, 'w').rect(5, 9, 6, 2, 'w'); };
export const wrench: Draw = (p) => { p.line(3, 12, 9, 6, 'm', 2); p.disc(11, 4.5, 3, 'm'); p.line(11, 4, 14, 1, '.', 2); p.disc(3, 12.5, 1.6, 'm'); p.clear(3, 12); };
const saw: Draw = (p) => {
  p.rect(1, 3, 4, 6, 'b'); p.clear(2, 5, 2, 2);
  for (let x = 5; x <= 14; x++) { const top = 3 + Math.floor((x - 5) / 3); p.rect(x, top, 1, 10 - top, 'm'); if (x % 2 === 0) p.px(x, 10, 'M'); }
};
const pitchfork: Draw = (p) => { for (const x of [4, 6, 9, 11]) p.rect(x, 1, 1, 5, 'm'); p.rect(4, 6, 8, 1, 'm'); p.rect(7, 7, 2, 1, 'M'); p.rect(7, 8, 2, 7, 'b'); };
const badge: Draw = (p) => {
  p.rect(3, 3, 10, 6, 'y'); p.rect(4, 9, 8, 2, 'y'); p.rect(5, 11, 6, 1, 'y'); p.rect(6, 12, 4, 1, 'y'); p.rect(7, 13, 2, 1, 'y'); p.rect(7, 2, 2, 1, 'y'); p.clear(3, 3).clear(12, 3);
  p.rect(7, 5, 2, 5, 'Y'); p.rect(5, 6, 6, 2, 'Y'); p.px(6, 9, 'Y').px(9, 9, 'Y');
};
const pan: Draw = (p) => { p.line(10, 6, 13, 3, 'B', 2); p.disc(6, 9, 4.6, 'd'); p.disc(6, 9, 3.4, 'G'); p.disc(6, 9, 2.4, 'w'); p.rect(5, 8, 2, 2, 'y'); };
const parcel: Draw = (p) => { p.rect(2, 4, 12, 10, 't'); p.rect(2, 4, 12, 2, 'b'); p.rect(7, 4, 2, 10, 'Y'); p.rect(3, 10, 3, 2, 'w'); p.px(4, 11, 'G'); };
const shovel: Draw = (p) => {
  p.rect(5, 1, 6, 1, 'b'); p.px(5, 2, 'b').px(10, 2, 'b').px(6, 3, 'b').px(9, 3, 'b');
  p.rect(7, 2, 2, 7, 'b'); p.rect(5, 8, 6, 4, 'm'); p.rect(6, 12, 4, 1, 'm'); p.rect(7, 13, 2, 1, 'm'); p.rect(7, 8, 2, 1, 'M');
};
const wallet: Draw = (p) => {
  p.rect(2, 4, 12, 9, 'B'); p.rect(2, 4, 12, 4, 'b'); p.rect(10, 6, 4, 3, 'b'); p.px(12, 7, 'm');
  for (let x = 3; x < 13; x += 2) p.px(x, 11, 'Y');
  p.clear(13, 12).clear(2, 4); p.px(5, 8, 'k').px(6, 9, 'k');
};
export const OCC_ICONS: Record<string, Draw | Draw[]> = {
  drifter: boot, paramedic: medbag, mechanic: wrench, carpenter: saw, farmhand: pitchfork,
  officer: badge, cook: pan, courier: parcel, labourer: shovel, unemployed: wallet,
};

/** Trait icons (ids from data/traits.json). */
const sneaker: Draw = (p) => {
  p.rect(3, 6, 3, 1, 'u'); p.rect(2, 7, 4, 5, 'u'); p.rect(5, 8, 7, 4, 'u'); p.disc(11.5, 10.5, 1.6, 'u'); p.rect(2, 12, 12, 2, 'w');
  p.px(6, 8, 'w').px(8, 8, 'w').px(10, 9, 'w'); p.rect(5, 10, 6, 1, 'c');
};
const dumbbell: Draw = (p) => { p.rect(5, 7, 6, 2, 'm'); p.rect(2, 4, 3, 8, 'd').rect(11, 4, 3, 8, 'd'); p.rect(1, 6, 1, 4, 'd').rect(14, 6, 1, 4, 'd'); };
const feather: Draw = (p) => { p.line(4, 8, 10, 2, 'w', 3); p.clear(4, 10).clear(9, 5).clear(12, 3); p.line(2, 13, 12, 3, 'g'); };
const shield: Draw = (p) => {
  p.rect(3, 2, 10, 7, 'G'); p.rect(4, 9, 8, 2, 'G'); p.rect(5, 11, 6, 1, 'G'); p.rect(6, 12, 4, 1, 'G'); p.rect(7, 13, 2, 1, 'G');
  p.rect(7, 3, 2, 9, 'm'); p.rect(4, 5, 8, 2, 'm');
};
const seedling: Draw = (p) => { p.ell(7.5, 12.5, 5, 1.6, 'B'); p.rect(7, 6, 2, 6, 'e'); p.ell(4.5, 6, 2.8, 1.5, 'l'); p.ell(10.5, 4.5, 2.8, 1.5, 'l'); };
const stumble: Draw = (p) => { // banana peel: a slip waiting to happen
  p.rect(7, 2, 2, 3, 'Y'); p.ell(7.5, 6.5, 2.4, 2.2, 'y');
  p.line(6, 7, 2, 12, 'y', 2).line(9, 7, 13, 12, 'y', 2).rect(7, 8, 2, 6, 'y');
  p.px(3, 12, 'Y').px(13, 12, 'Y').px(7, 13, 'Y').px(8, 13, 'Y').px(7, 6, 'W');
};
const lungs: Draw = (p) => { p.ell(4.5, 9, 3, 4.6, 'p').ell(10.5, 9, 3, 4.6, 'p'); p.clear(7, 5, 2, 10); p.rect(7, 1, 2, 7, 'w'); p.px(6, 7, 'w').px(9, 7, 'w'); p.px(4, 10, 'P').px(11, 9, 'P').px(5, 12, 'P'); };
const drumstick: Draw = (p) => { p.ell(6, 6, 4.2, 3.6, 'b'); p.px(4, 4, 't').px(5, 4, 't'); p.line(9, 9, 12, 12, 'w', 2); p.disc(13, 11.5, 1.2, 'w').disc(11.5, 13, 1.2, 'w'); };
const bone: Draw = (p) => { p.rect(4, 7, 8, 2, 'w'); p.disc(3, 6.5, 1.6, 'w').disc(3, 9.5, 1.6, 'w').disc(12, 6.5, 1.6, 'w').disc(12, 9.5, 1.6, 'w'); p.px(6, 7, 'g').px(9, 8, 'g'); };
export const TRAIT_ICONS: Record<string, Draw | Draw[]> = {
  fit: sneaker, strong: dumbbell, quiet: feather, thick: shield, green: seedling,
  clumsy: stumble, lungs, hungry: drumstick, frail: bone,
};
