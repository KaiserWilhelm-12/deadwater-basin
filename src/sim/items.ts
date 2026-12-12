import type { Skill } from './skills';

export type Cat = 'food' | 'drink' | 'medical' | 'weapon' | 'ammo' | 'material' | 'tool' | 'placeable' | 'seed';
export interface ItemDef {
  name: string; cat: Cat;
  /** Weight in kg. */
  w: number;
  /** Eaten or drunk: hunger / thirst points restored (0..100 scale) and health. */
  eat?: { hunger?: number; thirst?: number; hp?: number };
  /** Seconds it takes to eat, drink or apply it (first aid shortens treatment). */
  secs?: number;
}

/** Every item in the game, as data. Adding an item is adding a row here (and, if it should be found, to a loot table). */
export const ITEMS = {
  canned: { name: 'Canned food', cat: 'food', w: 0.4, eat: { hunger: 35 }, secs: 3 },
  water: { name: 'Water bottle', cat: 'drink', w: 0.5, eat: { thirst: 40 }, secs: 1.8 },
  berries: { name: 'Wild berries', cat: 'food', w: 0.1, eat: { hunger: 8, thirst: 4 }, secs: 1 },
  tomato: { name: 'Tomato', cat: 'food', w: 0.2, eat: { hunger: 12, thirst: 4 }, secs: 1.4 },
  corn: { name: 'Corn', cat: 'food', w: 0.3, eat: { hunger: 16 }, secs: 2 },
  fish: { name: 'Raw fish', cat: 'food', w: 0.5, eat: { hunger: 6, hp: -4 }, secs: 2.5 },
  soup: { name: 'Hot soup', cat: 'food', w: 0.5, eat: { hunger: 50, thirst: 10, hp: 6 }, secs: 3.5 },
  grilled: { name: 'Grilled fish', cat: 'food', w: 0.4, eat: { hunger: 40, hp: 4 }, secs: 3 },
  stew: { name: 'Vegetable stew', cat: 'food', w: 0.5, eat: { hunger: 45, thirst: 8, hp: 4 }, secs: 3.5 },
  burnt: { name: 'Burnt food', cat: 'food', w: 0.3, eat: { hunger: 12, hp: -2 }, secs: 2.5 },
  bandage: { name: 'Bandage', cat: 'medical', w: 0.1, secs: 3 },
  splint: { name: 'Splint', cat: 'medical', w: 0.4, secs: 5 },
  antibiotics: { name: 'Antibiotics', cat: 'medical', w: 0.1, secs: 1.2 },
  painkillers: { name: 'Painkillers', cat: 'medical', w: 0.1, secs: 1.2 },
  ammo: { name: 'Pistol ammo', cat: 'ammo', w: 0.03 },
  bat: { name: 'Baseball bat', cat: 'weapon', w: 1 },
  knife: { name: 'Kitchen knife', cat: 'weapon', w: 0.3 },
  axe: { name: 'Fire axe', cat: 'weapon', w: 2 },
  crowbar: { name: 'Crowbar', cat: 'weapon', w: 1.5 },
  pistol: { name: 'Pistol', cat: 'weapon', w: 1 },
  rag: { name: 'Rags', cat: 'material', w: 0.1 },
  scrap: { name: 'Scrap metal', cat: 'material', w: 0.5 },
  planks: { name: 'Planks', cat: 'material', w: 1.5 },
  wood: { name: 'Firewood', cat: 'material', w: 2 },
  nails: { name: 'Nails', cat: 'material', w: 0.02 },
  matches: { name: 'Matches', cat: 'tool', w: 0.02 },
  hammer: { name: 'Hammer', cat: 'tool', w: 1 },
  rod: { name: 'Fishing rod', cat: 'tool', w: 0.8 },
  pot: { name: 'Cooking pot', cat: 'tool', w: 1 },
  trowel: { name: 'Trowel', cat: 'tool', w: 0.4 },
  wallkit: { name: 'Wall section', cat: 'placeable', w: 3 },
  kit: { name: 'Barricade kit', cat: 'placeable', w: 3 },
  fuel: { name: 'Fuel can', cat: 'placeable', w: 4 },
  genset: { name: 'Generator', cat: 'placeable', w: 20 },
  campfire: { name: 'Campfire kit', cat: 'placeable', w: 3 },
  crate: { name: 'Storage crate', cat: 'placeable', w: 8 },
  barrel: { name: 'Rain barrel', cat: 'placeable', w: 6 },
  seed_tomato: { name: 'Tomato seeds', cat: 'seed', w: 0.01 },
  seed_corn: { name: 'Corn seeds', cat: 'seed', w: 0.01 },
  repair: { name: 'Repair kit', cat: 'tool', w: 2 },
} as const satisfies Record<string, ItemDef>;

export type ItemId = keyof typeof ITEMS;
export type WeaponId = 'fists' | 'bat' | 'knife' | 'axe' | 'crowbar' | 'pistol';

export const ITEM_NAMES = Object.fromEntries(Object.entries(ITEMS).map(([k, v]) => [k, v.name])) as Record<ItemId, string>;
export const itemWeight = (id: ItemId) => ITEMS[id].w;
export const WEAPON_IDS: WeaponId[] = ['bat', 'knife', 'axe', 'crowbar', 'pistol'];

/**
 * A weapon: damage, reach (tiles) and its attack in three phases (seconds): `wind` (anticipation), `active` (the hit is decided
 * as it begins), `recover`. `arc` is the half-angle (rad) in front that a swing covers, `knock` the shove (tiles), `stun` how
 * long a hit staggers (0.4 s or more also breaks an infected's lunge), `stam` the stamina a swing costs, `cleave` how many it
 * can hit at once. Firearms: rounds per magazine, reload seconds, and the spread (rad) each shot adds.
 */
export interface WeaponDef {
  kind: 'unarmed' | 'blade' | 'blunt' | 'heavy' | 'firearm'; dmg: number; range: number; noise: number; ranged: boolean;
  /** Hits before it breaks (melee). */ hits: number; skill: Skill;
  wind: number; active: number; recover: number; arc: number; knock: number; stun: number; stam: number; cleave?: number;
  mag?: number; reload?: number; recoil?: number;
}
export const WEAPONS: Record<WeaponId, WeaponDef> = {
  fists: { kind: 'unarmed', dmg: 0.5, range: 1.1, noise: 4, ranged: false, hits: Infinity, skill: 'melee', wind: 0.12, active: 0.08, recover: 0.3, arc: 0.9, knock: 0.25, stun: 0.3, stam: 0.03 },
  bat: { kind: 'blunt', dmg: 1.5, range: 1.6, noise: 7, ranged: false, hits: 120, skill: 'melee', wind: 0.25, active: 0.1, recover: 0.35, arc: 1.2, knock: 0.5, stun: 0.45, stam: 0.07 },
  knife: { kind: 'blade', dmg: 1.2, range: 1.15, noise: 3, ranged: false, hits: 80, skill: 'melee', wind: 0.1, active: 0.08, recover: 0.27, arc: 0.7, knock: 0.1, stun: 0.2, stam: 0.03 },
  axe: { kind: 'heavy', dmg: 2.4, range: 1.75, noise: 9, ranged: false, hits: 150, skill: 'melee', wind: 0.38, active: 0.12, recover: 0.45, arc: 1.0, knock: 0.6, stun: 0.5, stam: 0.11, cleave: 2 },
  crowbar: { kind: 'blunt', dmg: 1.8, range: 1.55, noise: 8, ranged: false, hits: 220, skill: 'melee', wind: 0.28, active: 0.1, recover: 0.42, arc: 1.0, knock: 0.45, stun: 0.4, stam: 0.08 },
  pistol: { kind: 'firearm', dmg: 3, range: 12, noise: 26, ranged: true, hits: Infinity, skill: 'shooting', wind: 0.1, active: 0.05, recover: 0.3, arc: 0.35, knock: 0.15, stun: 0.3, stam: 0, mag: 8, reload: 1.6, recoil: 0.25 },
};

/** Loot weights: [item, weight, min qty, max qty]. */
export const LOOT_TABLE: [ItemId, number, number, number][] = [
  ['canned', 3, 1, 2], ['water', 3, 1, 2], ['bandage', 2, 1, 2], ['ammo', 2, 3, 8], ['bat', 0.6, 1, 1], ['pistol', 0.5, 1, 1], ['rag', 2.5, 1, 3], ['scrap', 2, 1, 3], ['planks', 2.5, 1, 3], ['fuel', 1.4, 1, 1], ['genset', 0.3, 1, 1],
  ['knife', 0.6, 1, 1], ['matches', 1.2, 1, 3], ['nails', 1.5, 5, 20], ['seed_tomato', 0.5, 1, 3], ['seed_corn', 0.5, 1, 3], ['painkillers', 0.5, 1, 1], ['wood', 1, 1, 2],
];

type LootRow = [ItemId, number, number, number];
/** Loot by building kind (data, not logic). Kinds not listed fall back to LOOT_TABLE. */
export const LOOT_BY_KIND: Record<string, LootRow[]> = {
  grocery: [['canned', 7, 1, 3], ['water', 7, 1, 3], ['rag', 1, 1, 2], ['bandage', 0.6, 1, 1]],
  hospital: [['bandage', 7, 1, 3], ['water', 2, 1, 2], ['canned', 1, 1, 1], ['rag', 3, 1, 3]],
  pharmacy: [['bandage', 7, 1, 3], ['rag', 3, 1, 2], ['water', 2, 1, 1]],
  police: [['ammo', 6, 4, 10], ['pistol', 1.6, 1, 1], ['bat', 1, 1, 1], ['bandage', 1.5, 1, 2], ['canned', 1, 1, 1]],
  gas: [['fuel', 6, 1, 2], ['water', 2, 1, 2], ['canned', 2, 1, 1], ['scrap', 1.5, 1, 2]],
  warehouse: [['planks', 4, 1, 3], ['scrap', 4, 1, 3], ['fuel', 2, 1, 1], ['genset', 0.7, 1, 1], ['rag', 1, 1, 2]],
  depot: [['fuel', 3, 1, 2], ['ammo', 2, 3, 6], ['scrap', 3, 1, 3], ['planks', 2, 1, 3], ['genset', 0.5, 1, 1]],
  hardware: [['planks', 6, 2, 4], ['scrap', 5, 1, 3], ['fuel', 1.5, 1, 1], ['genset', 0.5, 1, 1], ['bat', 1, 1, 1]],
  farm: [['canned', 3, 1, 2], ['water', 3, 1, 2], ['fuel', 2, 1, 1], ['planks', 2, 1, 3], ['bat', 0.8, 1, 1]],
  cabin: [['canned', 3, 1, 2], ['water', 2, 1, 1], ['planks', 2, 1, 2], ['ammo', 1, 3, 5], ['pistol', 0.4, 1, 1]],
  stadium: [['water', 4, 1, 3], ['canned', 3, 1, 2], ['rag', 2, 1, 2], ['scrap', 1, 1, 2]],
  school: [['canned', 2, 1, 2], ['water', 3, 1, 2], ['bandage', 2, 1, 2], ['rag', 2, 1, 2]],
  terminal: [['water', 3, 1, 2], ['canned', 3, 1, 2], ['rag', 2, 1, 3], ['fuel', 1, 1, 1]],
  fire: [['bandage', 4, 1, 3], ['fuel', 2, 1, 1], ['water', 3, 1, 2], ['scrap', 2, 1, 2]],
  // downtown
  office: [['water', 4, 1, 2], ['canned', 1.5, 1, 1], ['rag', 2, 1, 2], ['bandage', 1.2, 1, 1], ['painkillers', 1, 1, 1], ['scrap', 1.5, 1, 2], ['matches', 0.8, 1, 2]],
  diner: [['canned', 6, 1, 3], ['water', 5, 1, 2], ['rag', 2, 1, 2], ['matches', 1.5, 1, 2], ['knife', 0.8, 1, 1]],
  apartments: [['canned', 3, 1, 2], ['water', 3, 1, 2], ['bandage', 1.5, 1, 2], ['rag', 2, 1, 3], ['painkillers', 0.8, 1, 1], ['bat', 0.5, 1, 1], ['pistol', 0.25, 1, 1], ['ammo', 0.8, 3, 6]],
  hotel: [['water', 4, 1, 2], ['canned', 2, 1, 2], ['rag', 3, 1, 3], ['bandage', 1, 1, 1], ['painkillers', 0.6, 1, 1]],
  drugstore: [['bandage', 7, 1, 3], ['painkillers', 3, 1, 2], ['rag', 3, 1, 2], ['water', 2, 1, 1], ['canned', 1, 1, 1]],
  convenience: [['canned', 7, 1, 3], ['water', 7, 1, 3], ['matches', 2, 1, 3], ['rag', 1, 1, 2], ['painkillers', 0.6, 1, 1]],
  parking: [['fuel', 4, 1, 2], ['scrap', 3, 1, 3], ['rag', 2, 1, 2], ['water', 1, 1, 1]],
  holdout: [['water', 6, 1, 3], ['canned', 6, 1, 3], ['planks', 3, 1, 2], ['nails', 3, 5, 15], ['bandage', 2, 1, 2], ['matches', 2, 1, 2], ['rag', 2, 1, 3]], // someone stockpiled and dug in
  construction: [['planks', 6, 2, 4], ['nails', 5, 8, 20], ['scrap', 4, 1, 3], ['fuel', 1.5, 1, 1], ['crowbar', 0.6, 1, 1], ['hammer', 0.8, 1, 1]],
};

/**
 * Crafting: data-driven. `station` is where it can be made, `skill` the skill it trains and the level it needs, `secs` how long the
 * work takes at level 0 (skill shortens it). `mend` repairs the weapon in hand (by that fraction of its condition) instead of
 * making an item. Old recipes need none of the optional fields.
 */
export interface Recipe {
  id: string; name: string; needs: Partial<Record<ItemId, number>>; makes: Partial<Record<ItemId, number>>; station?: 'fire'; tools?: ItemId[]; skill?: [Skill, number]; xp?: number;
  secs?: number; mend?: number;
}
export const RECIPES: Recipe[] = [
  { id: 'bandage', name: 'Bandage', needs: { rag: 2 }, makes: { bandage: 1 }, skill: ['firstaid', 0], xp: 4, secs: 3 },
  { id: 'kit', name: 'Barricade kit', needs: { planks: 2, scrap: 1 }, makes: { kit: 1 }, skill: ['carpentry', 0], xp: 8, secs: 6 },
  { id: 'ammo', name: 'Pistol ammo x4', needs: { scrap: 2, rag: 1 }, makes: { ammo: 4 }, skill: ['mechanics', 1], xp: 6, secs: 6 },
  { id: 'splint', name: 'Splint', needs: { planks: 1, rag: 2 }, makes: { splint: 1 }, skill: ['firstaid', 1], xp: 8, secs: 4 },
  { id: 'campfire', name: 'Campfire kit', needs: { wood: 2 }, makes: { campfire: 1 }, skill: ['carpentry', 0], xp: 2, secs: 3 },
  { id: 'wallkit', name: 'Wall section', needs: { planks: 3, nails: 6 }, makes: { wallkit: 1 }, tools: ['hammer'], skill: ['carpentry', 0], xp: 10, secs: 8 },
  { id: 'crate', name: 'Storage crate', needs: { planks: 4, nails: 8 }, makes: { crate: 1 }, tools: ['hammer'], skill: ['carpentry', 1], xp: 12, secs: 8 },
  { id: 'barrel', name: 'Rain barrel', needs: { scrap: 3, rag: 2, nails: 4 }, makes: { barrel: 1 }, tools: ['hammer'], skill: ['carpentry', 1], xp: 10, secs: 8 }, // a drum with a cloth funnel
  { id: 'rod', name: 'Fishing rod', needs: { planks: 1, rag: 1, scrap: 1 }, makes: { rod: 1 }, skill: ['fishing', 0], xp: 4, secs: 5 },
  { id: 'soup', name: 'Hot soup', needs: { canned: 1, water: 1 }, makes: { soup: 1 }, station: 'fire', tools: ['pot'], skill: ['cooking', 0], xp: 6, secs: 8 },
  { id: 'grilled', name: 'Grilled fish', needs: { fish: 1 }, makes: { grilled: 1 }, station: 'fire', skill: ['cooking', 0], xp: 5, secs: 6 },
  { id: 'stew', name: 'Vegetable stew', needs: { tomato: 1, corn: 1, water: 1 }, makes: { stew: 1 }, station: 'fire', tools: ['pot'], skill: ['cooking', 1], xp: 10, secs: 10 },
  { id: 'repair', name: 'Repair kit', needs: { scrap: 4, rag: 2 }, makes: { repair: 1 }, skill: ['mechanics', 0], xp: 10, secs: 8 },
  { id: 'nails', name: 'Nails x6', needs: { scrap: 1 }, makes: { nails: 6 }, tools: ['hammer'], skill: ['carpentry', 0], xp: 2, secs: 4 },
  { id: 'planks', name: 'Split planks', needs: { wood: 2 }, makes: { planks: 1 }, tools: ['axe'], skill: ['carpentry', 0], xp: 3, secs: 5 },
  { id: 'mend', name: 'Mend weapon in hand', needs: { scrap: 1, rag: 1 }, makes: {}, skill: ['mechanics', 0], xp: 4, secs: 6, mend: 0.35 },
];

/** Tunables (data-driven values live here, not in logic). */
export const TUNING = {
  dt: 1 / 60,
  /** One tile is about one metre. Walking pace is 1.4 m/s (5 km in an hour), sprinting 2.6 m/s while stamina lasts, sneaking 0.8 m/s. */
  walkSpeed: 1.4, sprintSpeed: 2.6, sneakSpeed: 0.8, playerSpeed: 2.6, playerAccel: 14, playerMaxHp: 100,
  staminaSprintSecs: 20, staminaRegenSecs: 12,
  hungerSecs: 1200, thirstSecs: 900, starveDps: 1.2,
  eat: { canned: 35, water: 40, bandage: 35 },
  zombieHp: 3, zombieDmg: 12, zombieHitCd: 1.0, playerInvuln: 0.7,
  speedWander: 0.35, speedInvestigate: 0.9, speedChase: 1.8, crawlerSpeedMul: 0.4,
  sightDay: 14, sightNight: 7, quietNoise: 2, sneakNoise: 3, walkNoise: 6, runNoise: 14, windup: 0.35,
  barricadeHp: 14, doorHp: 5, windowNoise: 22, doorNoise: 4, prybarNoise: 8, zombieWindowSecs: 3, safehouseRegen: 0.35, zombieBarricadeDps: 1.4, barricadeReach: 1.15, doorReach: 2.2,
  fireWoodSecs: 300, fireMaxSecs: 900, genFuelSecs: 900, genNoiseR: 30, genNoiseEvery: 5, genLightR: 7,
  /** Speed (m/s) at which the camera is pulled back furthest while driving. */
  carSpeed: 14, carBurn: 1, carFuelCan: 240, carStartFuel: 120, carNoiseR: 45, carNoiseEvery: 0.6, carCount: 3,
  /** Seconds to search a crate (furniture takes half as long again). */
  searchSecs: 0.9,
  infectionSecs: 1500, zombieStart: 26, zombieCap: 60, respawnSecs: 20, dayLength: 2880, activeRadius: 96, seedRadius: 2,
};

/** Player speed in tiles per second for a stick/keyboard magnitude 0..1: sneak band, walk band, then a ramp up to sprint. */
export function speedFor(mag: number): number {
  if (mag <= 0) return 0;
  if (mag < 0.45) return (mag / 0.45) * TUNING.sneakSpeed * 1.0;
  if (mag < 0.75) return TUNING.sneakSpeed + ((mag - 0.45) / 0.3) * (TUNING.walkSpeed - TUNING.sneakSpeed);
  return TUNING.walkSpeed + ((mag - 0.75) / 0.25) * (TUNING.sprintSpeed - TUNING.walkSpeed);
}

