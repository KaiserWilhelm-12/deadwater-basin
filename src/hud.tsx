import { useEffect, useRef, useState } from 'react';
import type { Controller, Hud, MapInfo } from './game';
import { CreatorScreen } from './creator';
import { store } from './store';
import './ui/theme.css';
import './ui/hud/hud.css';
import { InfoLine, Moodles, StatusPanel } from './ui/hud/Status';
import { Hotbar } from './ui/hud/Hotbar';
import { ActionBar, ActProgress, Prompt, touchOnly, UtilityBar } from './ui/hud/Actions';
import { NoteCard, Toasts, useWarnings } from './ui/hud/Notices';
import { CraftPanel, PackPanel, PackTab } from './ui/hud/Panels';
import { RegionMap } from './ui/hud/RegionMap';
import { DriveHud } from './ui/hud/Drive';

const FPS_KEY = 'deadwater.fps';

export function HudView({ hud, ctl }: { hud: Hud; ctl: () => Controller }) {
  const mins = Math.floor(hud.secs / 60);
  const [craftOpen, setCraftOpen] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [packTab, setPackTab] = useState<PackTab | null>(null);
  const [showFps, setShowFps] = useState(() => store.getItem(FPS_KEY) !== '0');
  const warnings = useWarnings(hud);
  const mapInfo = useRef<MapInfo | null>(null);
  if (mapOpen) mapInfo.current ??= ctl().mapInfo();
  useEffect(() => { // C craft, N map, I or Tab pack, Esc closes; the rest of the keys live in game.ts
    const on = (e: KeyboardEvent) => { if (e.repeat) return; const k = e.key.toLowerCase(); if (k === 'c') setCraftOpen((o) => !o); else if (k === 'n') setMapOpen((o) => !o); else if (k === 'i') setPackTab((t) => (t ? null : 'items')); else if (k === 'tab') { e.preventDefault(); setPackTab((t) => (t ? null : 'items')); } else if (k === 'escape') { setMapOpen(false); setPackTab(null); } };
    window.addEventListener('keydown', on); return () => window.removeEventListener('keydown', on);
  }, []);
  const toggleFps = () => setShowFps((v) => { store.setItem(FPS_KEY, v ? '0' : '1'); return !v; });
  return (
    <div className="hud dw">
      <div className="hud-tl">
        <StatusPanel hud={hud} />
        <InfoLine hud={hud} showFps={showFps} toggleFps={toggleFps} />
        {hud.place && <div className="hud-place">{hud.place}</div>}
      </div>
      <div className="hud-tr">
        <UtilityBar hud={hud} ctl={ctl} openMap={() => setMapOpen(true)} />
        <Moodles hud={hud} />
      </div>
      {hud.drive ? <DriveHud hud={hud} ctl={ctl} /> : <>
        <Hotbar hud={hud} ctl={ctl} />
        <ActionBar hud={hud} ctl={ctl} pack={!!packTab} craft={craftOpen} togglePack={() => setPackTab((t) => (t ? null : 'items'))} toggleCraft={() => setCraftOpen((o) => !o)} />
      </>}
      <Prompt hud={hud} />
      <ActProgress hud={hud} ctl={ctl} />
      <Toasts hud={hud} warnings={warnings} />
      <NoteCard hud={hud} onClose={() => ctl().closeNote()} />
      {craftOpen && <CraftPanel hud={hud} ctl={ctl} onClose={() => setCraftOpen(false)} />}
      {!touchOnly && <div className="hud-keys">WASD move · Shift sprint · X sneak · Space or click attack · E use · 1-9 hotbar · Q weapon · I pack · C craft · N map · M mute · wheel zoom</div>}
      {packTab && <PackPanel hud={hud} ctl={ctl} tab={packTab} setTab={setPackTab} />}
      {mapOpen && <RegionMap info={mapInfo.current!} onClose={() => setMapOpen(false)} />}
      {hud.creating && <CreatorScreen ctl={ctl} />}
      {hud.dead && !hud.creating && (
        <div className="hud-dead">
          <h1>You died</h1>
          <p>Survived {hud.day > 1 ? `${hud.day - 1} day(s), ` : ''}{mins} min · {hud.kills} infected killed</p>
          <button className="dw-btn primary" onClick={() => ctl().restart()}>Restart <span className="dw-kbd">R</span></button>
        </div>
      )}
    </div>
  );
}
