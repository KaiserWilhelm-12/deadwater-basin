import { useEffect, useRef, useState } from 'react';
import type { Hud } from '../../game';

// Sim messages are fixed strings (grep `msg(` in src/sim), so their tone can be read from the text.
const GOOD = /^(Found |Made |Harvested|Caught|Planted|Watered|Wall built|Car re|Generator refuelled|Safehouse claimed|Door (barricaded|boarded)|The fire catches)|is now level/;
const BAD = /broke|ran dry|wrecked|burned out|in the way|died|^(Out of|Cannot|No |Not |Nothing|Too close|Empty$|You are)/;
export const tone = (t: string) => (GOOD.test(t) ? 'good' : BAD.test(t) ? 'bad' : '');

type Note = { id: number; text: string };
let seq = 0;
/** One warning each time a need or condition crosses into danger (not every frame it stays there). */
export function useWarnings(h: Hud): Note[] {
  const flags: [string, boolean, string][] = [
    ['hp', h.hp < 25, 'Badly hurt: rest, treat wounds'],
    ['bleed', h.body.wounds.some((w) => w.bleeding), 'Bleeding: use a bandage (3)'],
    ['inf', h.body.infection > 0, 'The wound is infected'],
    ['food', h.hunger < 15, 'Starving: eat something'],
    ['water', h.thirst < 15, 'Dehydrated: drink something'],
    ['cold', h.warmth < 30, 'Freezing: find shelter or a fire'],
    ['load', h.kg > h.cap, 'Overloaded: you move slower'],
  ];
  const live = !h.dead && !h.creating;
  const key = live ? flags.map((f) => (f[1] ? 1 : 0)).join('') : '';
  const prev = useRef<Record<string, boolean>>({});
  const [notes, setNotes] = useState<Note[]>([]);
  useEffect(() => {
    if (!live) { prev.current = {}; return; }
    const add: Note[] = [];
    for (const [k, on, text] of flags) { if (on && !prev.current[k]) add.push({ id: ++seq, text }); prev.current[k] = on; }
    if (!add.length) return;
    setNotes((n) => [...n, ...add].slice(-3));
    setTimeout(() => setNotes((n) => n.filter((x) => !add.includes(x))), 4500); // no cleanup: a later flag change must not cancel this one's expiry
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return notes;
}

/** A note found in a building: its handwriting in a card, closed by the X or by walking away. */
export function NoteCard({ hud, onClose }: { hud: Hud; onClose: () => void }) {
  if (!hud.note) return null;
  return (
    <div className="hud-note dw-panel" role="dialog" aria-label={hud.note.title}>
      <div className="dw-label">{hud.note.title}</div>
      <p>{hud.note.text}</p>
      <button className="dw-btn small" onClick={onClose} aria-label="Close note">Close</button>
    </div>
  );
}

export function Toasts({ hud, warnings }: { hud: Hud; warnings: Note[] }) {
  return (
    <div className="hud-toasts" role="status" aria-live="polite">
      {warnings.map((w) => <div key={`w${w.id}`} className="dw-toast bad warn"><b className="mk">!</b>{w.text}</div>)}
      {hud.toasts.map((t) => { const k = tone(t.text); return <div key={t.id} className={`dw-toast ${k}`}><b className="mk">{k === 'good' ? '+' : k === 'bad' ? '!' : '·'}</b>{t.text}</div>; })}
    </div>
  );
}
