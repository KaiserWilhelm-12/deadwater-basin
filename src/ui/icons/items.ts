import type { Draw } from './pixel';
import { can, drop } from './hud';

/** One icon per item id in sim/items.ts (tests check none is missing). */
const bottle: Draw = (p) => { p.rect(6, 1, 4, 2, 'u'); p.rect(7, 3, 2, 1, 'c'); p.rect(5, 4, 6, 10, 'c'); p.rect(5, 7, 6, 4, 'u'); p.rect(6, 5, 1, 2, 'W'); };
const berries: Draw = (p) => { p.disc(5, 10, 2.3, 'v').disc(10, 10, 2.3, 'v').disc(7.5, 6.5, 2.3, 'v'); p.line(7, 4, 9, 2, 'e'); p.ell(11, 2.5, 2, 1, 'l'); p.px(4, 9, 'p').px(9, 9, 'p').px(7, 5, 'p'); };
const tomato: Draw = (p) => { p.disc(7.5, 8.5, 5, 'r'); p.rect(6, 3, 4, 1, 'e'); p.px(5, 4, 'e').px(10, 4, 'e').px(7, 2, 'e').px(8, 2, 'e'); p.px(5, 6, 'W'); };
const corn: Draw = (p) => {
  p.ell(7.5, 7, 2.8, 5.5, 'y');
  for (let y = 3; y <= 11; y += 2) for (let x = 6; x <= 8; x += 2) p.px(x + (y % 4 === 1 ? 1 : 0), y, 'Y');
  p.line(3, 13, 5, 7, 'l', 2).line(11, 13, 9, 7, 'e', 2);
};
const fish: Draw = (p) => { p.ell(6.5, 8, 5, 3, 'g'); for (let i = 0; i < 3; i++) p.rect(11 + i, 7 - i, 1, 3 + 2 * i, 'g'); p.rect(4, 9, 6, 2, 'c'); p.px(3, 7, 'k'); p.px(7, 5, 'G').px(8, 5, 'G'); };
const soup: Draw = (p) => {
  p.rect(2, 7, 12, 1, 'o'); p.rect(2, 8, 12, 2, 'b').rect(3, 10, 10, 1, 'b').rect(4, 11, 8, 1, 'b').rect(5, 12, 6, 1, 'B');
  p.px(6, 9, 'y').px(10, 8, 'l');
  for (const x of [5, 9]) p.px(x, 5, 'g').px(x + 1, 4, 'g').px(x, 3, 'g').px(x + 1, 2, 'g');
};
const stew: Draw = (p) => { p.rect(4, 3, 8, 2, 'o'); p.px(5, 3, 'l').px(8, 4, 'y').px(10, 3, 'l'); p.rect(2, 5, 12, 1, 'G'); p.rect(3, 6, 10, 7, 'd'); p.rect(1, 7, 2, 1, 'd').rect(13, 7, 2, 1, 'd'); };
export const roll: Draw = (p) => { p.rect(4, 4, 7, 8, 'w'); p.ell(7, 4, 3, 1.2, 'g'); p.rect(6, 4, 2, 1, 'G'); p.ell(7, 12, 3, 1.2, 'w'); p.rect(11, 6, 2, 8, 'w'); };
const splint: Draw = (p) => { p.rect(4, 2, 3, 12, 't').rect(9, 2, 3, 12, 't'); p.rect(3, 5, 10, 2, 'w').rect(3, 10, 10, 2, 'w'); };
const pillBottle: Draw = (p) => { p.rect(5, 1, 6, 2, 'w'); p.rect(4, 3, 8, 11, 'o'); p.rect(4, 6, 8, 5, 'w'); p.rect(7, 7, 2, 3, 'r').rect(6, 8, 4, 1, 'r'); };
const capsules: Draw = (p) => {
  p.ell(7, 5, 5, 1.6, 'w');
  for (let y = 0; y < 16; y++) for (let x = 0; x < 7; x++) if (p.g[y][x] === 'w') p.g[y][x] = 'r';
  p.disc(9.5, 11, 2.6, 'w'); p.rect(8, 11, 4, 1, 'g');
};
const ammo: Draw = (p) => { for (const x of [3, 7, 11]) { p.rect(x, 6, 2, 8, 'y'); p.rect(x, 4, 2, 2, 'M'); p.px(x, 3, 'M'); p.rect(x, 12, 2, 1, 'Y'); } };
const bat: Draw = (p) => { p.line(3, 12, 7, 8, 't', 2); p.line(7, 8, 11, 4, 't', 3); p.disc(2.5, 13.5, 1.2, 'b'); };
const knife: Draw = (p) => { p.line(2, 12, 5, 9, 'B', 2); p.px(6, 9, 'M').px(5, 8, 'M'); p.line(6, 8, 11, 3, 'm', 2); p.line(12, 2, 13, 1, 'm'); p.px(12, 3, 'm'); };
const axe: Draw = (p) => { p.line(3, 13, 10, 6, 'b', 2); p.rect(8, 2, 3, 5, 'd'); p.rect(11, 1, 3, 7, 'r'); p.rect(13, 1, 1, 7, 'm'); p.rect(6, 3, 2, 2, 'd'); };
const crowbar: Draw = (p) => { p.line(4, 12, 10, 4, 'r', 2); p.rect(10, 2, 3, 2, 'r'); p.rect(13, 3, 1, 2, 'r'); p.rect(2, 13, 3, 1, 'R'); p.px(2, 12, 'R'); };
const pistol: Draw = (p) => {
  p.rect(2, 4, 12, 3, 'd'); p.rect(12, 3, 2, 1, 'd'); p.rect(3, 5, 9, 1, 'G');
  p.rect(3, 7, 4, 3, 'd'); p.rect(2, 10, 4, 3, 'd'); p.rect(7, 7, 3, 1, 'd'); p.px(9, 8, 'd').px(9, 9, 'd').px(8, 9, 'd');
};
const rag: Draw = (p) => { p.rect(3, 4, 10, 8, 'u'); for (const y of [6, 9]) p.rect(3, y, 10, 1, 'c'); for (const x of [5, 9]) p.rect(x, 4, 1, 8, 'U'); p.clear(4, 11).clear(8, 11).clear(11, 11).clear(12, 4); p.px(13, 6, 'u').px(2, 8, 'u'); };
const scrap: Draw = (p) => { p.rect(2, 7, 7, 6, 'M'); p.rect(7, 3, 6, 6, 'm'); p.line(9, 9, 12, 12, 'M', 2); p.px(4, 9, 'o').px(5, 10, 'o').px(9, 5, 'o').px(11, 6, 'R'); };
const planks: Draw = (p) => { p.rect(1, 3, 13, 3, 't'); p.rect(2, 7, 13, 3, 'b'); p.rect(1, 11, 13, 3, 't'); p.px(4, 4, 'b').px(9, 4, 'b').px(6, 8, 'B').px(11, 8, 'B').px(5, 12, 'b').px(10, 12, 'b'); };
const logs: Draw = (p) => { for (const [x, y] of [[4.5, 10.5], [10.5, 10.5], [7.5, 5]]) { p.disc(x, y, 3, 'b'); p.disc(x, y, 1.8, 't'); p.px(Math.floor(x), Math.floor(y), 'b'); } };
const nails: Draw = (p) => { for (const x of [4, 8, 12]) { p.rect(x - 1, 2, 3, 1, 'M'); p.rect(x, 3, 1, 9, 'm'); p.px(x, 12, 'M'); } };
const matches: Draw = (p) => { p.rect(2, 8, 12, 5, 'r'); p.rect(2, 8, 12, 1, 'R'); p.rect(4, 10, 8, 1, 'y'); p.line(6, 7, 10, 3, 't'); p.disc(11, 2.5, 1.2, 'r'); };
export const hammer: Draw = (p) => { p.line(4, 13, 9, 6, 'b', 2); p.rect(6, 2, 8, 3, 'M'); p.rect(12, 5, 2, 1, 'M'); p.rect(9, 5, 2, 1, 'd'); };
const rod: Draw = (p) => { p.line(2, 13, 12, 2, 'b'); p.line(2, 13, 4, 11, 'B', 2); p.disc(6.5, 11.5, 1.4, 'm'); p.line(12, 2, 13, 9, 'w'); p.px(13, 10, 'm').px(12, 11, 'm'); };
const pot: Draw = (p) => { p.rect(7, 2, 2, 1, 'g'); p.rect(4, 3, 8, 2, 'G'); p.rect(2, 5, 12, 1, 'G'); p.rect(3, 6, 10, 7, 'd'); p.rect(1, 7, 2, 1, 'd').rect(13, 7, 2, 1, 'd'); };
const trowel: Draw = (p) => { p.rect(7, 1, 2, 5, 'b'); p.rect(7, 6, 2, 1, 'M'); p.rect(5, 7, 6, 3, 'm'); p.rect(6, 10, 4, 2, 'm'); p.rect(7, 12, 2, 2, 'm'); };
const bricks: Draw = (p) => {
  p.rect(1, 3, 14, 11, 'r');
  for (const y of [5, 8, 11]) p.rect(1, y, 14, 1, 'g');
  for (const [x, y] of [[5, 3], [10, 3], [3, 6], [8, 6], [12, 6], [5, 9], [10, 9], [3, 12], [8, 12], [12, 12]]) p.rect(x, y, 1, 2, 'g');
};
const barricade: Draw = (p) => { p.line(1, 4, 12, 11, 't', 3); p.line(1, 11, 12, 4, 'b', 3); p.px(2, 5, 'm').px(13, 5, 'm').px(2, 12, 'm').px(13, 12, 'm'); };
const jerry: Draw = (p) => { p.rect(3, 4, 10, 10, 'r'); p.rect(4, 2, 5, 2, 'r'); p.clear(5, 3, 3, 1); p.rect(10, 1, 2, 3, 'M'); p.line(4, 6, 11, 12, 'R').line(11, 6, 4, 12, 'R'); };
const genset: Draw = (p) => {
  p.rect(2, 3, 12, 11, 'd'); p.rect(3, 4, 10, 9, 'o');
  p.rect(4, 6, 5, 5, 'd'); p.rect(5, 7, 3, 3, 'G'); p.rect(10, 6, 2, 1, 'w'); p.rect(10, 8, 2, 1, 'g');
};
const campfire: Draw = (p) => { p.ell(7.5, 6.5, 3.2, 4, 'o'); p.ell(7.5, 7.5, 1.8, 2.6, 'y'); p.px(7, 1, 'o').px(10, 2, 'o').px(5, 3, 'o'); p.line(2, 13, 12, 10, 'b', 2).line(2, 10, 12, 13, 'B', 2); };
const crate: Draw = (p) => { p.rect(2, 3, 12, 11, 't'); p.rect(2, 3, 12, 1, 'b').rect(2, 13, 12, 1, 'b').rect(2, 3, 1, 11, 'b').rect(13, 3, 1, 11, 'b'); p.line(3, 12, 12, 4, 'b'); };
const barrel: Draw = (p) => { p.rect(3, 4, 10, 10, 'M'); p.rect(3, 6, 10, 1, 'd').rect(3, 11, 10, 1, 'd'); p.ell(7.5, 4, 5, 1.5, 'u'); p.ell(7.5, 4, 3, 0.8, 'c'); };
const packet = (pic: Draw): Draw => (p) => { p.rect(3, 2, 10, 12, 'w'); p.rect(3, 2, 10, 2, 'g'); p.rect(4, 12, 8, 1, 'y'); pic(p); };
export const toolbox: Draw = (p) => { p.rect(5, 3, 6, 1, 'M').rect(5, 3, 1, 3, 'M').rect(10, 3, 1, 3, 'M'); p.rect(2, 6, 12, 8, 'r'); p.rect(2, 6, 12, 2, 'R'); p.rect(7, 8, 2, 2, 'm'); };

export const ITEM_ICONS: Record<string, Draw | Draw[]> = {
  canned: can, water: bottle, berries, tomato, corn, fish, soup,
  grilled: [fish, (p) => { p.swap({ g: 'b', c: 't', G: 'B' }); p.line(4, 6, 6, 10, 'B').line(7, 5, 9, 10, 'B'); }],
  burnt: [fish, (p) => { p.swap({ g: 'k', c: 'B', G: 'k', t: 'k' }); p.px(5, 4, 'g').px(9, 3, 'g').px(7, 2, 'g'); }],
  stew, bandage: roll, splint, antibiotics: pillBottle, painkillers: capsules, ammo,
  bat, knife, axe, crowbar, pistol, rag, scrap, planks, wood: logs, nails, matches, hammer, rod, pot, trowel,
  wallkit: bricks, kit: barricade, fuel: jerry, genset, campfire, crate, barrel,
  seed_tomato: packet((p) => { p.disc(7.5, 8, 2.6, 'r'); p.px(7, 5, 'e').px(8, 5, 'e'); }),
  seed_corn: packet((p) => { p.ell(7.5, 8, 1.6, 3.2, 'y'); p.px(5, 10, 'l').px(10, 10, 'l').px(6, 11, 'l').px(9, 11, 'l'); }),
  repair: toolbox,
  fists: (p) => { p.rect(4, 4, 8, 4, 's'); p.clear(6, 4).clear(9, 4); p.rect(3, 8, 10, 4, 's'); p.rect(2, 6, 2, 4, 's'); p.rect(5, 12, 6, 2, 'S'); p.rect(4, 6, 8, 1, 'S'); },
  water_drop: drop,
};
