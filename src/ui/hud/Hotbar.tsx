import type { Controller, Hud } from '../../game';
import { ITEM_NAMES, ItemId, WeaponId, WEAPON_IDS } from '../../sim/items';
import { Icon } from '../Icon';

interface Slot { id: ItemId; weapon: boolean; count: number; qty: string; active: boolean; cond?: number }
const VERB: Partial<Record<ItemId, string>> = { canned: 'eat', water: 'drink', bandage: 'treat a wound', kit: 'barricade', genset: 'place', fuel: 'refuel' };

/** Same order as the 1-9 keys in game.ts: food, water, bandage, then owned weapons, then kit, generator, fuel. */
function slots(h: Hud): Slot[] {
  const s: Slot[] = [];
  for (const id of ['canned', 'water', 'bandage'] as const) s.push({ id, weapon: false, count: h.inv[id] ?? 0, qty: `${h.inv[id] ?? 0}`, active: false });
  for (const w of WEAPON_IDS) if (h.inv[w as ItemId]) s.push({ id: w as ItemId, weapon: true, count: 1, qty: w === 'pistol' ? `${h.mag}/${h.inv.ammo ?? 0}` : '', active: h.weapon === w, cond: h.cond[w] });
  for (const id of ['kit', 'genset', 'fuel'] as const) if (h.inv[id]) s.push({ id, weapon: false, count: h.inv[id]!, qty: `${h.inv[id]}`, active: false });
  return s;
}

export function Hotbar({ hud, ctl }: { hud: Hud; ctl: () => Controller }) {
  return (
    <div className="hud-hotbar">
      {slots(hud).map((s, i) => {
        const tip = `${ITEM_NAMES[s.id]}${s.weapon ? (s.active ? ' (in hand)' : ': equip') : `: ${VERB[s.id] ?? 'use'}`}${s.id === 'pistol' ? ` · ${s.qty} rounds` : ''}${s.cond !== undefined ? ` · ${Math.round(s.cond * 100)}%` : ''}`;
        return (
          <button key={s.id} className={`dw-slot${s.active ? ' on' : ''}${s.count ? '' : ' empty'}${s.cond !== undefined ? ' worn' : ''}`} disabled={!s.count} data-tip={tip} aria-label={`${i + 1}. ${tip}`}
            onClick={() => (s.weapon ? ctl().equip(s.id as WeaponId) : ctl().use(s.id))}>
            {i < 9 && <span className="num">{i + 1}</span>}
            <Icon id={`item/${s.id}`} />
            {s.qty && <span className="qty">{s.qty}</span>}
            {s.cond !== undefined && <span className="dur"><i className={s.cond < 0.25 ? 'low' : ''} style={{ width: `${Math.round(s.cond * 100)}%` }} /></span>}
          </button>
        );
      })}
    </div>
  );
}
