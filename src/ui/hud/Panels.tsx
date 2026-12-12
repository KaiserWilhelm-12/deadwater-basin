import type { ReactNode } from 'react';
import type { Controller, Hud } from '../../game';
import { craftBlock } from '../../sim/craft';
import { ITEM_NAMES, ITEMS, ItemId, RECIPES, WeaponId } from '../../sim/items';
import { FX, SKILL_NAMES, TRAITS } from '../../sim/skills';
import { Icon } from '../Icon';
import { touchOnly } from './Actions';
import './panels.css';

export type PackTab = 'items' | 'body' | 'skills';
const TABS: [PackTab, string][] = [['items', 'Items'], ['body', 'Body'], ['skills', 'Skills']];
const CATS: [string, string[]][] = [['Weapons', ['weapon', 'ammo']], ['Food and drink', ['food', 'drink']], ['Medical', ['medical']], ['Materials and tools', ['material', 'tool']], ['Placeable', ['placeable', 'seed']]];
const pct = (v: number) => `scaleX(${Math.max(0, Math.min(1, v))})`;

function Close({ onClose, k }: { onClose: () => void; k: string }) {
  return <button className="dw-btn small ghost hp-close" onClick={onClose}>Close{!touchOnly && <span className="dw-kbd">{k}</span>}</button>;
}

function ItemRow({ id, n, meta, children }: { id: ItemId; n: number; meta?: string; children: ReactNode }) {
  return (
    <div className="hp-row">
      <span className="dw-iconbox hp-ib"><Icon id={`item/${id}`} /></span>
      <span className="hp-name">{ITEM_NAMES[id]} <b>×{n}</b>{meta && <small>{meta}</small>}</span>
      <span className="hp-acts">{children}</span>
    </div>
  );
}

function Items({ hud, ctl }: { hud: Hud; ctl: () => Controller }) {
  const ids = Object.keys(hud.inv).filter((k) => (hud.inv[k as ItemId] ?? 0) > 0) as ItemId[];
  const b = (label: string, on: () => void, cls = '') => <button className={`dw-btn small ${cls}`} onClick={on}>{label}</button>;
  return (<>
    {hud.container && (
      <section className="hp-box">
        <div className="dw-label">Nearby container</div>
        {!Object.keys(hud.container.items).length && <p className="hp-empty">Empty.</p>}
        {(Object.entries(hud.container.items) as [ItemId, number][]).map(([id, n]) => <ItemRow key={id} id={id} n={n} meta={`${(ITEMS[id].w * n).toFixed(1)} kg`}>{b('Take', () => ctl().take(hud.container!.id, id))}</ItemRow>)}
      </section>)}
    {hud.crate && (
      <section className="hp-box">
        <div className="dw-label">{hud.crate.kind === 'trunk' ? 'Car trunk' : hud.crate.kind === 'barrel' ? 'Rain barrel' : 'Storage crate'}</div>
        {!Object.keys(hud.crate.items).length && <p className="hp-empty">{hud.crate.kind === 'barrel' ? 'Empty. It fills with water when it rains.' : 'Empty. Use Store on pack items below.'}</p>}
        {(Object.entries(hud.crate.items) as [ItemId, number][]).map(([id, n]) => <ItemRow key={id} id={id} n={n}>{b('Take 1', () => ctl().crateMove(id, false))}</ItemRow>)}
      </section>)}
    {!ids.length && <p className="hp-empty">Your pack is empty.</p>}
    {CATS.map(([title, cats]) => {
      const rows = ids.filter((id) => cats.includes(ITEMS[id].cat)); if (!rows.length) return null;
      return (
        <section key={title}>
          <div className="dw-label">{title}</div>
          {rows.map((id) => {
            const d = ITEMS[id], n = hud.inv[id] ?? 0, c = hud.cond[id];
            return (
              <ItemRow key={id} id={id} n={n} meta={`${(d.w * n).toFixed(1)} kg${c !== undefined ? ` · ${Math.round(c * 100)}% condition` : ''}${hud.spoil[id] ? ` · ${hud.spoil[id]}` : ''}`}>
                {d.cat === 'weapon' && <button className={`dw-btn small${hud.weapon === id ? ' on' : ''}`} onClick={() => ctl().equip(id as WeaponId)}>{hud.weapon === id ? 'In hand' : 'Equip'}</button>}
                {(d.cat === 'food' || d.cat === 'drink' || d.cat === 'medical') && b(d.cat === 'medical' ? 'Treat' : d.cat === 'drink' ? 'Drink' : 'Eat', () => ctl().use(id))}
                {(d.cat === 'placeable' || d.cat === 'seed' || id === 'fuel' || id === 'repair') && b('Place', () => ctl().use(id))}
                {hud.crate && b('Store 1', () => ctl().crateMove(id, true))}
                {b('Drop', () => ctl().drop(id), 'ghost')}
              </ItemRow>
            );
          })}
        </section>
      );
    })}
  </>);
}

function Body({ hud }: { hud: Hud }) {
  const traitId = (name: string) => TRAITS.find((t) => t.name === name)?.id ?? '?';
  return (<>
    <section className="hp-vitals">
      <span><Icon id="hud/health" size={16} />Health</span><div className="dw-bar"><i style={{ transform: pct(hud.hp / 100), background: 'var(--dw-health)' }} /></div><b>{Math.round(hud.hp)}</b>
      <span><Icon id="hud/infected" size={16} />Infection</span><div className="dw-bar"><i style={{ transform: pct(hud.body.infection), background: 'var(--dw-good)' }} /></div><b>{hud.body.infection > 0 ? `${Math.round(hud.body.infection * 100)}%` : 'none'}</b>
    </section>
    {hud.body.numb && <p className="hp-note">Painkillers active</p>}
    <section>
      <div className="dw-label">Wounds</div>
      {!hud.body.wounds.length && <p className="hp-empty">No wounds.</p>}
      {hud.body.wounds.map((w, i) => (
        <div key={i} className="hp-row">
          <span className="dw-iconbox hp-ib"><Icon id={w.bleeding ? 'hud/bleeding' : 'hud/injured'} /></span>
          <span className="hp-name cap">{w.part}: {w.kind}</span>
          <span className="hp-acts">{w.bleeding && <span className="dw-tag bad">bleeding</span>}{w.dressed && <span className="dw-tag">dressed</span>}{w.splinted && <span className="dw-tag">splinted</span>}</span>
        </div>
      ))}
    </section>
    {hud.traits.length > 0 && (
      <section>
        <div className="dw-label">Traits</div>
        <div className="hp-traits">{hud.traits.map((t) => <span key={t} className="dw-tag"><Icon id={`trait/${traitId(t)}`} size={16} />{t}</span>)}</div>
      </section>)}
  </>);
}

function Skills({ hud }: { hud: Hud }) {
  return (
    <section className="hp-skills">
      {hud.skills.map((k) => (<div key={k.id} className="hp-skill">
        <span>{k.name}</span><b>{k.lvl}</b>
        <div className="dw-bar" data-tip={`${Math.round(k.frac * 100)}% to level ${k.lvl + 1}`}><i style={{ transform: pct(k.frac), background: 'var(--dw-good)' }} /></div>
      </div>))}
    </section>
  );
}

export function PackPanel({ hud, ctl, tab, setTab }: { hud: Hud; ctl: () => Controller; tab: PackTab; setTab: (t: PackTab | null) => void }) {
  const over = hud.kg > hud.cap;
  return (
    <div className="dw-panel hp-pack" role="dialog" aria-label="Pack">
      <div className="hp-head">
        <div className="dw-tabs">{TABS.map(([t, label]) => <button key={t} className={`dw-tab${tab === t ? ' on' : ''}`} aria-pressed={tab === t} onClick={() => setTab(t)}>{label}</button>)}</div>
        <div className={`hp-weight${over ? ' over' : ''}`} data-tip={over ? 'Overloaded: you move slower' : 'Carried weight'}>
          <Icon id="hud/load" size={16} />
          <div className="dw-bar"><i style={{ transform: pct(hud.kg / hud.cap), background: over ? 'var(--dw-red)' : 'var(--dw-sage)' }} /></div>
          <span>{hud.kg.toFixed(1)} / {hud.cap.toFixed(0)} kg</span>
        </div>
        <Close onClose={() => setTab(null)} k="Esc" />
      </div>
      <div className="hp-body">
        {tab === 'items' && <Items hud={hud} ctl={ctl} />}
        {tab === 'body' && <Body hud={hud} />}
        {tab === 'skills' && <Skills hud={hud} />}
      </div>
    </div>
  );
}

/** Recipes with what each needs: have/need per material (dashed when short), tools, fire and skill level, the time it takes, and the reason it is greyed out. */
export function CraftPanel({ hud, ctl, onClose }: { hud: Hud; ctl: () => Controller; onClose: () => void }) {
  const skills = Object.fromEntries(hud.skills.map((k) => [k.id, k.lvl])), ctx = { skills, nearFire: hud.nearFire, weapon: hud.weapon, cond: hud.cond[hud.weapon] ?? 1 };
  return (
    <div className="dw-panel hp-craft" role="dialog" aria-label="Crafting">
      <div className="hp-head"><b className="hp-title"><Icon id="act/craft" size={16} />Craft</b><Close onClose={onClose} k="C" /></div>
      <div className="hp-body">
        {RECIPES.map((r) => {
          const why = craftBlock(hud.inv, r, ctx), out = (Object.keys(r.makes)[0] as ItemId | undefined) ?? (hud.weapon === 'fists' ? 'scrap' : hud.weapon);
          const lvl = r.skill ? skills[r.skill[0]] ?? 0 : 0, many = why ? 0 : Math.min(20, ...(Object.entries(r.needs) as [ItemId, number][]).map(([id, n]) => Math.floor((hud.inv[id] ?? 0) / n)));
          return (
            <div key={r.id} className="hp-recipe-row">
              <button className="dw-card hp-recipe" disabled={!!why || !!hud.act} onClick={() => ctl().craft(r.id)} aria-label={`Make ${r.name}${why ? ` (${why})` : ''}`}>
                <span className="dw-iconbox hp-ib"><Icon id={`item/${out}`} /></span>
                <span className="txt">{r.name}<span className="hp-secs">{Math.round((r.secs ?? 3) * FX.workTime(lvl))}s</span>
                  <span className="hp-needs">
                    {(Object.entries(r.needs) as [ItemId, number][]).map(([id, n]) => { const have = hud.inv[id] ?? 0; return <span key={id} className={`hp-need${have >= n ? ' ok' : ''}`} title={ITEM_NAMES[id]}><Icon id={`item/${id}`} size={16} />{have}/{n}</span>; })}
                    {r.tools?.map((t) => <span key={t} className={`hp-need${(hud.inv[t] ?? 0) > 0 ? ' ok' : ''}`} title={`Tool: ${ITEM_NAMES[t]}`}><Icon id={`item/${t}`} size={16} />tool</span>)}
                    {r.station === 'fire' && <span className={`hp-need${hud.nearFire ? ' ok' : ''}`} title="Stand by a lit fire"><Icon id="item/campfire" size={16} />fire</span>}
                    {r.skill && r.skill[1] > 0 && <span className={`hp-need${lvl >= r.skill[1] ? ' ok' : ''}`} title={`${SKILL_NAMES[r.skill[0]]} level ${r.skill[1]}`}>{SKILL_NAMES[r.skill[0]]} {r.skill[1]}</span>}
                  </span>
                  {why && why !== 'materials' && <span className="hp-why">{why[0].toUpperCase() + why.slice(1)}</span>}
                </span>
              </button>
              {many >= 2 && !r.mend && <button className="dw-btn hp-many" disabled={!!hud.act} onClick={() => ctl().craft(r.id, many)} aria-label={`Make ${many} ${r.name}`}>×{many}</button>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
