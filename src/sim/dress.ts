/** Outdoor sprite dressing: names in the Blender prop kit, and tree species. 'spr' props index OUT_NAMES with Prop.v. */
export const OUT_NAMES = ['bin', 'dumpster', 'hydrant', 'cone', 'barrel', 'barrels', 'bench', 'sign_stop', 'sign_street', 'bush', 'bush_flowers', 'bush_dry', 'tires', 'firewood', 'propane', 'ac_unit', 'shopping_cart', 'picnic_table', 'grill', 'doghouse', 'trampoline', 'garden_bed', 'wheelbarrow', 'swing', 'bus_stop', 'phone_box', 'vending', 'generator', 'solar', 'rock_big', 'log_pile', 'stump', 'cardboard_litter', 'sandbags', 'trash_bag_pile', 'boxes', 'crate', 'shed'] as const;
export const outIdx = (n: (typeof OUT_NAMES)[number]) => OUT_NAMES.indexOf(n);
/** Solid ones block movement (set as Obstacle at generation); the rest are walk-through litter. */
export const OUT_SOLID = new Set<string>(['bin', 'dumpster', 'hydrant', 'barrel', 'barrels', 'bench', 'bush', 'bush_flowers', 'bush_dry', 'tires', 'firewood', 'propane', 'ac_unit', 'picnic_table', 'grill', 'doghouse', 'trampoline', 'garden_bed', 'wheelbarrow', 'bus_stop', 'phone_box', 'vending', 'generator', 'solar', 'rock_big', 'log_pile', 'sandbags', 'crate', 'boxes', 'shed']);
function h(a: number, b: number): number { let x = Math.imul(a * 31 | 0, 374761393) + Math.imul(b * 31 | 0, 668265263) | 0; x = Math.imul(x ^ (x >>> 13), 1274126177); return ((x ^ (x >>> 16)) >>> 0) / 4294967295; }
/** Species of a tree at (x, y): mostly conifers and round trees, with birch, autumn colours and the odd dead one. */
export function treeName(x: number, y: number): string {
  const r = h(x, y), patch = h(Math.floor(x / 24), Math.floor(y / 24)); // colour patches, so a stand of trees shares a season
  if (r < 0.06) return 'tree_dead';
  if (patch < 0.34) return r < 0.5 ? 'tree_pine_tall' : r < 0.8 ? 'tree_pine_tall' : 'tree_birch';
  if (patch < 0.6) return r < 0.45 ? 'tree_round' : r < 0.7 ? 'tree_birch' : 'tree_pine_tall';
  if (patch < 0.8) return r < 0.4 ? 'tree_autumn' : r < 0.65 ? 'tree_yellow' : r < 0.85 ? 'tree_round' : 'tree_red';
  return r < 0.5 ? 'tree_round' : r < 0.75 ? 'tree_autumn' : 'tree_pine_tall';
}
