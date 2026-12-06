export type ItemId = 'canned' | 'water' | 'bandage' | 'ammo' | 'bat' | 'pistol' | 'rag' | 'scrap' | 'planks' | 'kit' | 'fuel' | 'genset';
export type WeaponId = 'fists' | 'bat' | 'pistol';

export const ITEM_NAMES: Record<ItemId, string> = {
  canned: 'Canned food', water: 'Water bottle', bandage: 'Bandage', ammo: 'Pistol ammo', bat: 'Baseball bat', pistol: 'Pistol', rag: 'Rags', scrap: 'Scrap metal', planks: 'Planks', kit: 'Barricade kit', fuel: 'Fuel can', genset: 'Generator',
};

export interface WeaponDef { dmg: number; range: number; cooldown: number; noise: number; ranged: boolean }
export const WEAPONS: Record<WeaponId, WeaponDef> = {
  fists: { dmg: 0.5, range: 1.2, cooldown: 0.6, noise: 4, ranged: false },
  bat: { dmg: 1.5, range: 1.6, cooldown: 0.7, noise: 7, ranged: false },
  pistol: { dmg: 3, range: 12, cooldown: 0.45, noise: 26, ranged: true },
};

/** Loot weights: [item, weight, min qty, max qty]. */
export const LOOT_TABLE: [ItemId, number, number, number][] = [
  ['canned', 3, 1, 2], ['water', 3, 1, 2], ['bandage', 2, 1, 2], ['ammo', 2, 3, 8], ['bat', 0.6, 1, 1], ['pistol', 0.5, 1, 1], ['rag', 2.5, 1, 3], ['scrap', 2, 1, 3], ['planks', 2.5, 1, 3], ['fuel', 1.4, 1, 1], ['genset', 0.3, 1, 1],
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
};

/** Crafting basics: turn scavenged materials into supplies. */
export interface Recipe { id: string; name: string; needs: Partial<Record<ItemId, number>>; makes: Partial<Record<ItemId, number>> }
export const RECIPES: Recipe[] = [
  { id: 'bandage', name: 'Bandage', needs: { rag: 2 }, makes: { bandage: 1 } },
  { id: 'kit', name: 'Barricade kit', needs: { planks: 2, scrap: 1 }, makes: { kit: 1 } },
  { id: 'ammo', name: 'Pistol ammo x4', needs: { scrap: 2, rag: 1 }, makes: { ammo: 4 } },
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
  barricadeHp: 14, zombieBarricadeDps: 1.4, barricadeReach: 1.15, doorReach: 2.2,
  genFuelSecs: 900, genNoiseR: 30, genNoiseEvery: 5, genLightR: 7,
  carSpeed: 14, carBurn: 1, carFuelCan: 240, carStartFuel: 120, carNoiseR: 45, carNoiseEvery: 0.6, carHitSpeed: 4, carRadius: 1.0, carCount: 3,
  zombieStart: 26, zombieCap: 60, respawnSecs: 20, dayLength: 2880, activeRadius: 96, seedRadius: 2,
};

/** Player speed in tiles per second for a stick/keyboard magnitude 0..1: sneak band, walk band, then a ramp up to sprint. */
export function speedFor(mag: number): number {
  if (mag <= 0) return 0;
  if (mag < 0.45) return (mag / 0.45) * TUNING.sneakSpeed * 1.0;
  if (mag < 0.75) return TUNING.sneakSpeed + ((mag - 0.45) / 0.3) * (TUNING.walkSpeed - TUNING.sneakSpeed);
  return TUNING.walkSpeed + ((mag - 0.75) / 0.25) * (TUNING.sprintSpeed - TUNING.walkSpeed);
}

