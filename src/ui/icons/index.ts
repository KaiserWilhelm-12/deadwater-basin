import { Draw, dataUrl } from './pixel';
import { HUD_ICONS } from './hud';
import { ITEM_ICONS } from './items';
import { OCC_ICONS, TRAIT_ICONS } from './people';
import { ACT_ICONS } from './actions';

/** Every icon by `group/name`: hud/, act/, occ/, trait/, item/. */
export const ICONS: Record<string, Draw | Draw[]> = {};
for (const [g, set] of Object.entries({ hud: HUD_ICONS, act: ACT_ICONS, occ: OCC_ICONS, trait: TRAIT_ICONS, item: ITEM_ICONS }))
  for (const [k, d] of Object.entries(set)) ICONS[`${g}/${k}`] = d;

const UNKNOWN: Draw = (p) => { p.rect(3, 3, 10, 10, 'G'); p.rect(6, 5, 4, 1, 'w').rect(9, 6, 1, 2, 'w').rect(7, 8, 2, 1, 'w').rect(7, 10, 2, 1, 'w'); };
/** PNG data URL for an icon id; an unknown id gets a '?' tile rather than breaking the UI. */
export const iconUrl = (id: string): string => dataUrl(ICONS[id] ? id : '?', ICONS[id] ?? UNKNOWN);
