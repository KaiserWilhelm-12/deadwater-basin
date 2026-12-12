// Timed actions. The sim decides and the animation shows: an action is validated when it starts, validated again when it
// completes, and its effects (items used up, needs restored, things built) apply exactly once, at completion. Cancelling
// costs nothing. Only plain data lives in the state, so a save never holds a function.
import { ITEM_NAMES, ITEMS, ItemId, TUNING } from './items';
import { canTreat, treat } from './body';
import { FX } from './skills';
import { GameMap } from './map';
import { planEnter, planWorldItem, WORLD_ITEMS, WorldItem } from './base';
import { planCraft } from './craft';
import { planFish, planForage, xpGain } from './homestead';
import { planTap } from './utilities';
import { planReload } from './combat';
import type { GameEvent, GameState } from './state';
import { freshness, SPOILED } from './spoil';

export type ActKind = 'eat' | 'drink' | 'pills' | 'bandage' | 'splint' | 'craft' | 'cook' | 'search' | 'repair' | 'refuel' | 'build' | 'place' | 'plant' | 'forage' | 'fish' | 'tap' | 'enter' | 'reload';
/** What started the action; re-planned at completion, so the world may have changed in between. */
export type ActSrc = { t: 'use'; id: ItemId } | { t: 'craft'; id: string; n: number } | { t: 'search'; cid: number } | { t: 'fish' } | { t: 'forage' } | { t: 'tap' } | { t: 'enter'; car: number } | { t: 'reload' };
export interface Act { src: ActSrc; kind: ActKind; label: string; t: number; dur: number }
/** An action that cannot happen (err: '' means fail quietly), or how long it takes and its effect, applied once at the end. */
export type Plan = { err: string } | { kind: ActKind; label: string; secs: number; apply: () => GameEvent[] };

/** Small things you can do on the move, at a walk. Everything else stops when you move. */
export const MOBILE = new Set<ActKind>(['eat', 'drink', 'pills', 'reload']);

const msg = (text: string): GameEvent => ({ t: 'msg', text });
const have = (s: GameState, id: ItemId) => s.inv[id] ?? 0;

export function planOf(s: GameState, m: GameMap, src: ActSrc): Plan {
  switch (src.t) {
    case 'use': return planUse(s, m, src.id);
    case 'craft': return planCraft(s, src.id);
    case 'search': return planSearch(s, src.cid);
    case 'fish': return planFish(s, m);
    case 'forage': return planForage(s, m);
    case 'tap': return planTap(s, m);
    case 'enter': return planEnter(s, src.car);
    case 'reload': return planReload(s);
  }
}

/** Begin an action. Refused (and nothing changes) while another runs, while driving, or when the plan fails. */
export function startAct(s: GameState, m: GameMap, src: ActSrc, ev: GameEvent[]): boolean {
  const p = s.player;
  if (s.dead || p.act) return false; // one thing at a time: a second tap never stacks a second use
  if (p.driving) { ev.push(msg('Not while driving')); return false; }
  const plan = planOf(s, m, src);
  if ('err' in plan) { if (plan.err) ev.push(msg(plan.err)); return false; }
  p.act = { src, kind: plan.kind, label: plan.label, t: 0, dur: Math.max(TUNING.dt, plan.secs) };
  ev.push({ t: 'act', phase: 'start', kind: plan.kind });
  return true;
}

export function cancelAct(s: GameState, ev: GameEvent[], why?: string) {
  const a = s.player.act; if (!a) return;
  s.player.act = undefined;
  ev.push({ t: 'act', phase: 'cancel', kind: a.kind });
  if (why) ev.push(msg(why));
}

/** Advance the running action. Moving (for stationary work) or attacking cancels it; a hit cancels it from zombie.ts. */
export function tickAct(s: GameState, m: GameMap, dt: number, moveMag: number, attack: boolean, ev: GameEvent[]) {
  const p = s.player, a = p.act; if (!a) return;
  if (s.dead || p.driving) { p.act = undefined; return; }
  if (attack && a.kind !== 'reload') return cancelAct(s, ev); // a held trigger waits for the reload it started
  if (moveMag > 0.2 && !MOBILE.has(a.kind)) return cancelAct(s, ev, `Stopped ${a.label.toLowerCase()}`);
  a.t += dt;
  if (a.t < a.dur) return;
  p.act = undefined;
  const plan = planOf(s, m, a.src);
  if ('err' in plan) { ev.push({ t: 'act', phase: 'cancel', kind: a.kind }); if (plan.err) ev.push(msg(plan.err)); return; }
  ev.push(...plan.apply(), { t: 'act', phase: 'done', kind: a.kind });
  if (a.src.t === 'craft' && a.src.n > 1) startAct(s, m, { ...a.src, n: a.src.n - 1 }, ev); // "make several": the next one starts only if it can
}

/** Eat, drink, treat a wound, or place / apply something in the world. */
export function planUse(s: GameState, m: GameMap | undefined, id: ItemId): Plan {
  const p = s.player;
  if (s.dead || have(s, id) <= 0) return { err: '' };
  if (WORLD_ITEMS.has(id as WorldItem)) return m ? planWorldItem(s, m, id as WorldItem) : { err: '' };
  const def = ITEMS[id] as { name: string; cat: string; eat?: { hunger?: number; thirst?: number; hp?: number }; secs?: number }, aid = p.skills.firstaid.lvl;
  const take = () => { s.inv[id] = have(s, id) - 1; };
  const used = (): GameEvent => msg(`Used ${ITEM_NAMES[id]}`);
  if (id === 'bandage' || id === 'splint' || id === 'antibiotics' || id === 'painkillers') {
    if (!canTreat(p, id)) return { err: id === 'splint' ? 'Nothing needs a splint' : id === 'antibiotics' ? 'No infection to treat' : 'No pain to dull' };
    const kind = id === 'bandage' ? 'bandage' : id === 'splint' ? 'splint' : 'pills';
    return {
      kind, label: kind === 'pills' ? `Taking ${ITEM_NAMES[id].toLowerCase()}` : kind === 'bandage' ? 'Applying a bandage' : 'Applying a splint',
      secs: (def.secs ?? 2) * (kind === 'pills' ? 1 : FX.workTime(aid)),
      apply: () => {
        const note = treat(s, id, aid), ev: GameEvent[] = [used()];
        if (id === 'bandage') p.hp = Math.min(TUNING.playerMaxHp, p.hp + TUNING.eat.bandage * FX.healMul(aid));
        take();
        if (note) ev.push(msg(note));
        if (kind !== 'pills' || note) xpGain(s, 'firstaid', id === 'bandage' ? 3 : 5, ev);
        return ev;
      },
    };
  }
  if (def.eat) {
    const e = def.eat, drink = def.cat === 'drink';
    return {
      kind: drink ? 'drink' : 'eat', label: `${drink ? 'Drinking' : 'Eating'} ${ITEM_NAMES[id].toLowerCase()}`, secs: def.secs ?? 2,
      apply: () => {
        if (id === 'soup' || id === 'stew' || id === 'grilled') p.warmth = Math.min(100, (p.warmth ?? 100) + 25); // a hot meal warms you
        const f = freshness(s, id), k = f === 'fresh' ? { food: 1, hp: 0 } : SPOILED[f]; // stale food feeds less; rotten food makes you sick
        if (e.hunger) p.hunger = Math.min(100, p.hunger + e.hunger * k.food);
        if (e.thirst) p.thirst = Math.min(100, p.thirst + e.thirst * k.food);
        p.hp = Math.min(TUNING.playerMaxHp, p.hp + (e.hp ?? 0) + k.hp);
        take(); return f === 'rotten' ? [used(), msg('That was rotten. Your stomach turns')] : [used()];
      },
    };
  }
  return { err: '' };
}

/** Go through a container: a short search, then everything in it goes into the pack. */
export function planSearch(s: GameState, cid: number): Plan {
  const c = s.containers.find((k) => k.id === cid), p = s.player;
  if (!c || c.looted || Math.hypot(c.x - p.x, c.y - p.y) > 1.6) return { err: '' };
  return {
    kind: 'search', label: 'Searching', secs: c.f !== undefined ? TUNING.searchSecs * 1.5 : TUNING.searchSecs,
    apply: () => {
      c.looted = true; c.touched = true; (s.looted ??= {})[c.id] = 1;
      for (const [id, n] of Object.entries(c.items) as [ItemId, number][]) s.inv[id] = have(s, id) + n;
      return [{ t: 'loot', items: c.items }];
    },
  };
}

/** Run a plan straight away (the instant API kept for scripts and tests): the same effect a completed action applies. */
export function runPlan(plan: Plan): GameEvent[] { return 'err' in plan ? (plan.err ? [msg(plan.err)] : []) : plan.apply(); }
