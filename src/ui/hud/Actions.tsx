import type { Controller, Hud } from '../../game';
import { Icon } from '../Icon';
import { WEAPONS } from '../../sim/items';

/** Phones and tablets: no key chips, no keyboard prompt (the action button carries the label). */
export const touchOnly = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;

/** Readable text for the sim's context codes (sim/base.ts contextAction). `false` = shown but nothing useful happens. */
const CTX: Record<string, [string, boolean?]> = {
  'EXIT CAR': ['Get out'], DRIVE: ['Drive'], START: ['Start generator'], STOP: ['Stop generator'],
  FOLLOW: ['Tell them to follow'], WAIT: ['Tell them to wait'], TALK: ['Talk'], RECRUIT: ['Ask them to join'],
  'ADD WOOD': ['Add wood'], FIRE: ['Fire is burning', false], LIGHT: ['Light fire'], 'NEED WOOD': ['Needs wood', false],
  HARVEST: ['Harvest'], WATER: ['Water crop'], GROWING: ['Still growing', false], CRATE: ['Open crate'], BARREL: ['Fill bottle'],
  OPEN: ['Open door'], CLOSE: ['Close door'], DISMANTLE: ['Take down wall'], REMOVE: ['Remove barricade'],
  SMASH: ['Smash window'], CLAIM: ['Claim safehouse'], DRINK: ['Drink from tap'], FISH: ['Fish'], FORAGE: ['Forage'],
};
export function context(h: Hud): { text: string; live: boolean } | null {
  if (h.ctx) { const c = CTX[h.ctx]; return { text: c?.[0] ?? h.ctx.toLowerCase(), live: c?.[1] ?? true }; }
  return h.canLoot ? { text: 'Search', live: true } : null;
}

interface ActProps { icon: string; label: string; k: string; on?: boolean; toggle?: boolean; cls?: string; onDown: () => void }
function Act({ icon, label, k, on, toggle, cls = '', onDown }: ActProps) {
  return (
    <button className={`dw-btn hud-act ${cls}${on ? ' on' : ''}`} aria-pressed={toggle ? !!on : undefined} onPointerDown={onDown}>
      <Icon id={icon} />
      <span className="lbl">{label}</span>
      {!touchOnly && <span className="dw-kbd">{k}</span>}
    </button>
  );
}

interface BarProps { hud: Hud; ctl: () => Controller; pack: boolean; craft: boolean; togglePack: () => void; toggleCraft: () => void }
export function ActionBar({ hud, ctl, pack, craft, togglePack, toggleCraft }: BarProps) {
  const c = context(hud);
  return (
    <div className="hud-actions">
      <Act icon="act/pack" label="Pack" k="I" on={pack} toggle onDown={togglePack} />
      <Act icon="act/craft" label="Craft" k="C" on={craft} toggle onDown={toggleCraft} />
      <Act icon="act/sneak" label={hud.sneak ? 'Sneaking' : 'Sneak'} k="X" on={hud.sneak} toggle onDown={() => ctl().toggleSneak()} />
      <Act icon={hud.ctx ? 'act/use' : 'act/loot'} label={c?.text ?? 'Search'} k="E" on={!!c?.live} cls={`hud-use${c?.live ? '' : ' dim'}`} onDown={() => ctl().interact()} />
      {hud.weapon === 'pistol' && hud.mag < (WEAPONS.pistol.mag ?? 0) && (hud.inv.ammo ?? 0) > 0 && !hud.act && <Act icon="item/ammo" label="Reload" k="R" onDown={() => ctl().reload()} />}
      <button className="dw-btn hud-act hud-attack" onPointerDown={() => ctl().attackHeld(true)} onPointerUp={() => ctl().attackHeld(false)}
        onPointerCancel={() => ctl().attackHeld(false)} onPointerLeave={() => ctl().attackHeld(false)}>
        <Icon id="act/attack" size={48} />
        <span className="lbl">Attack</span>
        {!touchOnly && <span className="dw-kbd">Space</span>}
      </button>
    </div>
  );
}

/** "E  Open door" above the hotbar, only on a keyboard and only when E would do something here. */
/** The timed action under way: what, how far along, and a cancel button big enough for a thumb. Moving also cancels. */
export function ActProgress({ hud, ctl }: { hud: Hud; ctl: () => Controller }) {
  const a = hud.act;
  if (!a || hud.dead) return null;
  return (
    <div className="dw-glass hud-progress" role="status" aria-label={`${a.label}, ${Math.round(a.frac * 100)} percent`}>
      <span className="lbl">{a.label}</span>
      <span className="bar"><span className="fill" style={{ width: `${a.frac * 100}%` }} /></span>
      <button className="dw-btn x" aria-label="Cancel" onClick={() => ctl().cancel()}>✕</button>
    </div>
  );
}
export function Prompt({ hud }: { hud: Hud }) {
  const c = context(hud);
  if (!c || touchOnly || hud.dead || hud.act || hud.drive) return null; // driving: the EXIT pedal carries it
  return <div className={`dw-glass hud-prompt${c.live ? '' : ' dim'}`}><span className="dw-kbd">E</span>{c.text}</div>;
}

function Util({ icon, label, text, k, onClick }: { icon: string; label: string; text?: string; k?: string; onClick: () => void }) {
  return (
    <button className="dw-btn hud-util-btn tip-down tip-left" data-tip={label} aria-label={label} onClick={onClick}>
      <Icon id={icon} size={16} />{text && <span>{text}</span>}{k && !touchOnly && <span className="dw-kbd">{k}</span>}
    </button>
  );
}
export function UtilityBar({ hud, ctl, openMap }: { hud: Hud; ctl: () => Controller; openMap: () => void }) {
  return (
    <div className="hud-util">
      <Util icon={hud.muted ? 'act/soundOff' : 'act/soundOn'} label={hud.muted ? 'Sound off' : 'Sound on'} k="M" onClick={() => ctl().toggleMute()} />
      <Util icon="act/quality" label="Graphics quality (reloads)" text={hud.quality} onClick={() => ctl().cycleQuality()} />
      <Util icon="act/map" label="Region map" k="N" onClick={openMap} />
    </div>
  );
}
