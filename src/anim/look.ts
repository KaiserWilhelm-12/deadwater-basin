import type { Sex } from '../sim/appearance';
import { hash2 } from '../palette';

export type Headgear = 'none' | 'beanie' | 'hardhat' | 'souwester' | 'hairnet' | 'hood' | 'cap';
export type Outfit = 'plain' | 'slicker' | 'plaid' | 'apron' | 'vest' | 'scrubs' | 'coat';

export interface Look {
  name: string;
  height: number;      // z scale
  girth: number;       // width scale of torso/limbs
  skin: number; hair: number | null; shirt: number; shirt2: number; pants: number; shoes: number;
  outfit: Outfit; headgear: Headgear; hatColor: number; beard: boolean; mask: boolean;
  decay: 0 | 1 | 2;    // infected only: 0 recent, 1 rotting, 2 advanced (necrotic, limp arm)
  /** Sets the standing height (anim/scale.ts STAND_M); looks without one use the adult mean. */
  sex?: Sex;
}

/** Original survivors of the Kestrel Valley. */
export const SURVIVORS: Look[] = [
  { name: 'Marlow (ferry deckhand)', height: 1.04, girth: 1.0, skin: 0xe2c298, hair: 0x3a2e24, shirt: 0xd6b25a, shirt2: 0xd6b25a, pants: 0x39424b, shoes: 0x2a2a2a, outfit: 'coat', headgear: 'beanie', hatColor: 0x2f4a5a, beard: true, mask: false, decay: 0 },
  { name: 'Ines (county nurse)', height: 0.97, girth: 0.92, skin: 0xd8a98a, hair: 0x5a3a2a, shirt: 0xe9eef0, shirt2: 0x4fa3a0, pants: 0x3a4650, shoes: 0xdddddd, outfit: 'scrubs', headgear: 'none', hatColor: 0, beard: false, mask: false, decay: 0 },
  { name: 'Tobias (timber cruiser)', height: 1.08, girth: 1.12, skin: 0xcfa27c, hair: 0x6a4a2a, shirt: 0xb5483a, shirt2: 0x2a2a2a, pants: 0x4a4636, shoes: 0x3a2a1c, outfit: 'plaid', headgear: 'cap', hatColor: 0x6a7a3a, beard: true, mask: false, decay: 0 },
  { name: 'Wren (cannery runner)', height: 0.93, girth: 0.88, skin: 0xb98a6a, hair: 0x1f1a18, shirt: 0xe0a24a, shirt2: 0xe0a24a, pants: 0x2f3a44, shoes: 0x4a4a4a, outfit: 'vest', headgear: 'hood', hatColor: 0x5a6a72, beard: false, mask: false, decay: 0 },
  { name: 'Dana (retired bus driver)', height: 0.95, girth: 1.14, skin: 0x8a6048, hair: 0xb4b0a8, shirt: 0x7a8a6a, shirt2: 0x7a8a6a, pants: 0x4a4a42, shoes: 0x4a3a30, outfit: 'plain', headgear: 'none', hatColor: 0, beard: false, mask: false, decay: 0 },
  { name: 'Ruben (line mechanic)', height: 1.02, girth: 0.9, skin: 0xb98c64, hair: 0x1c1814, shirt: 0x6a6e48, shirt2: 0x6a6e48, pants: 0x6a6e48, shoes: 0x3a2c20, outfit: 'plain', headgear: 'none', hatColor: 0, beard: true, mask: false, decay: 0 },
  { name: 'Priya (grad student)', height: 0.98, girth: 0.9, skin: 0xa87a58, hair: 0x16110f, shirt: 0x5a6a8a, shirt2: 0x5a6a8a, pants: 0x4a4a52, shoes: 0x3a3028, outfit: 'plain', headgear: 'none', hatColor: 0, beard: false, mask: false, decay: 0 },
  { name: 'Gus (retired grocer)', height: 1.0, girth: 1.2, skin: 0xc89c80, hair: 0xc8c4bc, shirt: 0x8a5a3a, shirt2: 0x8a5a3a, pants: 0x3c3a36, shoes: 0x2c241e, outfit: 'coat', headgear: 'cap', hatColor: 0x4a4038, beard: true, mask: false, decay: 0 },
];
export const SURVIVOR_COUNT = SURVIVORS.length;

type Archetype = Omit<Look, 'decay' | 'height' | 'girth' | 'name'> & { name: string };
/** Infected archetypes drawn from Kestrel Valley work: fishing, logging, cannery, clinic, docks, townsfolk. */
const ARCH: Archetype[] = [
  { name: 'Fisherman', skin: 0x9aa690, hair: 0x6a6a64, shirt: 0xc9a227, shirt2: 0xc9a227, pants: 0x3a4a3a, shoes: 0x222a22, outfit: 'slicker', headgear: 'souwester', hatColor: 0xb59424, beard: true, mask: false },
  { name: 'Logger', skin: 0x9a9e8a, hair: 0x4a3a2a, shirt: 0x8a3a30, shirt2: 0x222222, pants: 0x4a4636, shoes: 0x3a2a1c, outfit: 'plaid', headgear: 'beanie', hatColor: 0x3a4a3a, beard: true, mask: false },
  { name: 'Cannery worker', skin: 0xa3ab9a, hair: null, shirt: 0xb8c0c4, shirt2: 0x6f8794, pants: 0x4a525a, shoes: 0x2a3a3a, outfit: 'apron', headgear: 'hairnet', hatColor: 0xdfe6e8, beard: false, mask: false },
  { name: 'Clinic staff', skin: 0xa8b0a2, hair: 0x4a4038, shirt: 0x4fa3a0, shirt2: 0x4fa3a0, pants: 0x3f8a88, shoes: 0xcfcfcf, outfit: 'scrubs', headgear: 'none', hatColor: 0, beard: false, mask: true },
  { name: 'Dock hand', skin: 0x969e8c, hair: 0x2a2a2a, shirt: 0xd2762a, shirt2: 0xcfd6d8, pants: 0x30363c, shoes: 0x1e1e1e, outfit: 'vest', headgear: 'hardhat', hatColor: 0xd9b52a, beard: false, mask: false },
  { name: 'Mechanic', skin: 0x9aa08a, hair: 0x3a3028, shirt: 0x3a5a7a, shirt2: 0x3a5a7a, pants: 0x3a5a7a, shoes: 0x2a2420, outfit: 'plain', headgear: 'none', hatColor: 0, beard: false, mask: false },
  { name: 'Teacher', skin: 0xa4a898, hair: 0x6a5a4a, shirt: 0x6a6a74, shirt2: 0x6a6a74, pants: 0x6a6a74, shoes: 0x2a2a2a, outfit: 'coat', headgear: 'none', hatColor: 0, beard: false, mask: false },
  { name: 'Jogger', skin: 0x8e9684, hair: 0x1c1814, shirt: 0x5a7a5a, shirt2: 0x5a7a5a, pants: 0x3a3f4a, shoes: 0xc8c8c0, outfit: 'plain', headgear: 'none', hatColor: 0, beard: false, mask: false },
  { name: 'Townsperson', skin: 0xa0a896, hair: 0x5a4a3a, shirt: 0x5a6670, shirt2: 0x5a6670, pants: 0x3a3f4a, shoes: 0x2a2a2a, outfit: 'coat', headgear: 'hood', hatColor: 0x4a5a66, beard: false, mask: false },
];
/** One in ten infected drags itself along the ground. The sim slows it (TUNING.crawlerSpeedMul). */
const CRAWLER: Archetype = { name: 'Crawler', skin: 0x8f9c86, hair: 0x4a4038, shirt: 0x6b5a48, shirt2: 0x6b5a48, pants: 0x3a3f4a, shoes: 0x2a2a2a, outfit: 'plain', headgear: 'none', hatColor: 0, beard: false, mask: false };
export const CRAWLER_SHARE = 0.1;
export const isCrawler = (id: number): boolean => hash2(id, 11) < CRAWLER_SHARE;

/** Deterministic look for an infected id (stable across saves). Size and decay vary within each archetype. */
export function zombieLook(id: number): Look {
  const a = isCrawler(id) ? CRAWLER : ARCH[id % ARCH.length];
  const body = hash2(id, 3);
  const decay = (Math.floor(hash2(id, 5) * 3) as 0 | 1 | 2);
  const kind = body < 0.25 ? { height: 1.13, girth: 0.82 } : body < 0.5 ? { height: 0.98, girth: 1.3 } : { height: 1.0 + (hash2(id, 8) - 0.5) * 0.1, girth: 1.0 };
  return { ...a, ...kind, decay };
}
