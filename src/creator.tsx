import { store } from './store';
import { CSSProperties, useEffect, useMemo, useRef, useState } from 'react';
import { Application } from 'pixi.js';
import type { Controller } from './game';
import { Appearance, CATALOG, DEFAULT_APPEARANCE, Preset, fullName, layerStack, parsePreset, randomAppearance, sanitizeAppearance, serializePreset } from './sim/appearance';
import { layersReady, loadLayers, makeLayered } from './anim/layered';
import { Puppet } from './anim/puppet';
import { lookOf } from './sim/appearance';
import { NEUTRAL } from './anim/pose';
import type { Figure } from './anim/sprites';
import { BASE_POINTS, PROFESSIONS, SKILL_NAMES, TRAITS, remainingPoints, traitConflict } from './sim/skills';
import { ITEM_NAMES, ItemId } from './sim/items';

const btn: CSSProperties = { background: 'rgba(20,28,25,0.85)', color: '#e6efe9', border: '2px solid #6c8a7a', borderRadius: 12, font: 'bold 14px monospace', touchAction: 'manipulation', userSelect: 'none', minHeight: 44, minWidth: 44, padding: '6px 12px' };
const GOLD = '#e6c24a', EDGE = '#6c8a7a';
const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');
const NAME = CATALOG.names as Record<string, string>;
const PRESET_KEY = 'deadwater.presets';
const loadPresets = (): Record<string, string> => { try { return JSON.parse(store.getItem(PRESET_KEY) ?? '{}') as Record<string, string>; } catch { return {}; } };

function Swatches({ colors, value, onPick }: { colors: number[]; value: number; onPick: (c: number) => void }) {
  return <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
    {colors.map((c) => <button key={c} aria-label={hex(c)} onClick={() => onPick(c)} style={{ ...btn, width: 44, height: 44, padding: 0, background: hex(c), borderColor: c === value ? GOLD : '#2a3a33', borderWidth: c === value ? 4 : 2 }} />)}
  </div>;
}
function Chips({ label, options, value, onPick }: { label: string; options: readonly string[]; value: string; onPick: (v: string) => void }) {
  return <div style={{ marginBottom: 10 }}><div style={{ opacity: 0.7, marginBottom: 4 }}>{label}</div>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>{options.map((o) => <button key={o} style={{ ...btn, borderColor: o === value ? GOLD : EDGE }} onClick={() => onPick(o)}>{NAME[o] ?? o}</button>)}</div></div>;
}

/** Remove the canvas but keep Pixi's shared pools: `destroy(true)` also releases global resources, which wipes the batch pool the game's renderer still uses (new games then started on a blank world). */
const KEEP_GLOBALS = { removeView: true };

/** Live preview: a small Pixi canvas that shows the real layered sprites turning on the spot. */
function Preview({ app, facing }: { app: Appearance; facing: number }) {
  const host = useRef<HTMLDivElement>(null), pixi = useRef<Application | null>(null), fig = useRef<Figure | null>(null), ang = useRef(facing);
  ang.current = facing;
  const key = JSON.stringify(layerStack(app)) + app.build;
  useEffect(() => {
    let dead = false; const a = new Application();
    void a.init({ width: 320, height: 380, backgroundAlpha: 0, antialias: false, resolution: Math.min(2, window.devicePixelRatio || 1), autoDensity: true, preference: 'webgl' }).then(() => {
      if (dead) { a.destroy(KEEP_GLOBALS); return; }
      pixi.current = a; host.current?.appendChild(a.canvas as HTMLCanvasElement);
      let t = 0;
      a.ticker.add((tk) => { t += tk.deltaMS / 1000; const f = fig.current; if (f) f.update({ ...NEUTRAL, t }, Math.cos(ang.current), Math.sin(ang.current)); });
    });
    return () => { dead = true; if (pixi.current) { pixi.current.destroy(KEEP_GLOBALS); pixi.current = null; } fig.current = null; };
  }, []);
  useEffect(() => {
    let live = true;
    void loadLayers(app).then(() => {
      if (!live) return;
      const make = () => { const p = pixi.current; if (!p || !live) return false; fig.current?.destroy(); const f = layersReady(app) ? makeLayered(app) : new Puppet(lookOf(app)); f.container.position.set(160, 330); f.container.scale.set(2.6); p.stage.addChild(f.container); fig.current = f; return true; };
      if (!make()) { const id = setInterval(() => { if (make() || !live) clearInterval(id); }, 100); }
    });
    return () => { live = false; };
  }, [key]);
  return <div ref={host} style={{ width: 320, height: 380 }} />;
}

export function CreatorScreen({ ctl }: { ctl: () => Controller }) {
  const [app, setApp] = useState<Appearance>(DEFAULT_APPEARANCE);
  const [stage, setStage] = useState<1 | 2>(1);
  const [tab, setTab] = useState<'id' | 'hair' | 'clothes' | 'acc'>('id');
  const [occ, setOcc] = useState(PROFESSIONS[0].id);
  const [traits, setTraits] = useState<string[]>([]);
  const [face, setFace] = useState(Math.PI / 4);
  const [presets, setPresets] = useState(loadPresets);
  const [pname, setPname] = useState('');
  const [json, setJson] = useState('');
  const set = (p: Partial<Appearance>) => setApp((a) => sanitizeAppearance({ ...a, ...p }));
  const left = remainingPoints(traits), pr = PROFESSIONS.find((p) => p.id === occ)!;
  const hairOpts = CATALOG.hair[app.sex];
  const stop = (e: React.KeyboardEvent) => e.stopPropagation();
  const randomize = () => {
    const a = randomAppearance(); setApp(a); setOcc(PROFESSIONS[Math.floor(Math.random() * PROFESSIONS.length)].id);
    let t: string[] = []; for (const tr of [...TRAITS].sort(() => Math.random() - 0.5).slice(0, 3)) { const n = [...t, tr.id]; if (!traitConflict(t, tr.id) && remainingPoints(n) >= 0) t = n; } setTraits(t);
  };
  const toggle = (id: string, cost: number) => {
    if (traits.includes(id)) { const n = traits.filter((x) => x !== id); if (remainingPoints(n) >= 0) setTraits(n); return; }   // dropping a flaw must not leave the pool overspent
    if (traitConflict(traits, id) || remainingPoints([...traits, id]) < 0 || cost === undefined) return; setTraits([...traits, id]);
  };
  const why = (id: string): string => { if (traits.includes(id)) { const n = traits.filter((x) => x !== id); return remainingPoints(n) < 0 ? 'Needed to afford your other traits' : ''; } return traitConflict(traits, id) ? 'Conflicts with a chosen trait' : remainingPoints([...traits, id]) < 0 ? 'Not enough points' : ''; };
  const current = useMemo((): Omit<Preset, 'v'> => ({ appearance: app, occupation: occ, traits }), [app, occ, traits]);
  const applyPreset = (p: Preset) => { setApp(p.appearance); if (PROFESSIONS.some((o) => o.id === p.occupation)) setOcc(p.occupation); const ok = p.traits.filter((t) => TRAITS.some((x) => x.id === t)); setTraits(remainingPoints(ok) >= 0 && !ok.some((t) => traitConflict(ok, t)) ? ok : []); };
  const savePreset = () => { const n = (pname.trim() || fullName(app)).slice(0, 24), all = { ...presets, [n]: serializePreset(current) }; store.setItem(PRESET_KEY, JSON.stringify(all)); setPresets(all); setPname(''); };
  const tabs: [typeof tab, string][] = [['id', 'Identity'], ['hair', 'Hair & face'], ['clothes', 'Clothes'], ['acc', 'Accessories']];
  return (
    <div style={{ position: 'absolute', inset: 0, background: '#080c0b', zIndex: 100, pointerEvents: 'auto', display: 'flex', color: '#e6efe9', font: '14px monospace', paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' }}>
      <div style={{ width: 'min(360px, 34vw)', minWidth: 300, display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '12px 8px', gap: 8, overflow: 'hidden' }}>
        <div style={{ font: 'bold 22px monospace' }}>{fullName(app)}</div>
        <Preview app={app} facing={face} />
        <div style={{ display: 'flex', gap: 8 }}>
          <button style={btn} onClick={() => setFace((f) => f - Math.PI / 4)}>&lt; Turn</button><button style={btn} onClick={() => setFace((f) => f + Math.PI / 4)}>Turn &gt;</button>
        </div>
        <button style={{ ...btn, borderColor: GOLD }} onClick={randomize}>Randomize all</button>
      </div>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        <div style={{ display: 'flex', gap: 8, padding: '12px 12px 6px', alignItems: 'center', flexWrap: 'wrap' }}>
          <div style={{ font: 'bold 20px monospace', marginRight: 10 }}>{stage === 1 ? 'Step 1 of 2: Who you are' : 'Step 2 of 2: What you did'}</div>
          {stage === 1 && tabs.map(([k, l]) => <button key={k} style={{ ...btn, borderColor: tab === k ? GOLD : EDGE }} onClick={() => setTab(k)}>{l}</button>)}
        </div>
        <div style={{ flex: 1, overflowY: 'auto', padding: '6px 14px', WebkitOverflowScrolling: 'touch' }}>
          {stage === 1 && tab === 'id' && <div>
            <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
              <input aria-label="First name" value={app.first} maxLength={14} onKeyDown={stop} onChange={(e) => setApp({ ...app, first: e.target.value })} style={{ ...btn, flex: 1, fontSize: 18, textAlign: 'left' }} />
              <input aria-label="Last name" value={app.last} maxLength={14} onKeyDown={stop} onChange={(e) => setApp({ ...app, last: e.target.value })} style={{ ...btn, flex: 1, fontSize: 18, textAlign: 'left' }} />
            </div>
            <Chips label="Sex" options={['m', 'f']} value={app.sex} onPick={(v) => set({ sex: v as 'm' | 'f' })} />
            <div style={{ opacity: 0.7, marginBottom: 4 }}>Skin</div><Swatches colors={CATALOG.skins} value={app.skin} onPick={(c) => set({ skin: c })} />
            <Chips label="Build" options={CATALOG.builds.map((b) => b.id)} value={CATALOG.builds[app.build].id} onPick={(v) => set({ build: CATALOG.builds.findIndex((b) => b.id === v) })} />
          </div>}
          {stage === 1 && tab === 'hair' && <div>
            <Chips label="Hairstyle" options={hairOpts} value={app.hair} onPick={(v) => set({ hair: v })} />
            <div style={{ opacity: 0.7, marginBottom: 4 }}>Hair colour</div><Swatches colors={CATALOG.hairColors} value={app.hairCol} onPick={(c) => set({ hairCol: c })} />
            {app.sex === 'm' && <Chips label="Facial hair" options={CATALOG.beard} value={app.beard} onPick={(v) => set({ beard: v })} />}
          </div>}
          {stage === 1 && tab === 'clothes' && <div>
            <Chips label="Top" options={CATALOG.top} value={app.top} onPick={(v) => set({ top: v })} />
            <Swatches colors={CATALOG.clothColors} value={app.topCol} onPick={(c) => set({ topCol: c })} />
            <Chips label="Outerwear (over the top)" options={CATALOG.outer} value={app.outer} onPick={(v) => set({ outer: v })} />
            {app.outer !== 'none' && <Swatches colors={CATALOG.clothColors} value={app.outerCol} onPick={(c) => set({ outerCol: c })} />}
            <Chips label="Legs" options={app.sex === 'f' ? CATALOG.pants : CATALOG.pants.filter((p) => p !== 'skirt')} value={app.pants} onPick={(v) => set({ pants: v })} />
            <Swatches colors={CATALOG.clothColors} value={app.pantsCol} onPick={(c) => set({ pantsCol: c })} />
            <Chips label="Shoes" options={CATALOG.shoes} value={app.shoes} onPick={(v) => set({ shoes: v })} />
            <Swatches colors={CATALOG.clothColors} value={app.shoesCol} onPick={(c) => set({ shoesCol: c })} />
          </div>}
          {stage === 1 && tab === 'acc' && <div>
            <Chips label="Hat" options={CATALOG.hat} value={app.hat} onPick={(v) => set({ hat: v })} />
            {app.hat !== 'none' && <Swatches colors={CATALOG.clothColors} value={app.hatCol} onPick={(c) => set({ hatCol: c })} />}
            <Chips label="Eyewear" options={CATALOG.glasses} value={app.glasses} onPick={(v) => set({ glasses: v })} />
            <Chips label="Backpack" options={['no', 'yes']} value={app.pack ? 'yes' : 'no'} onPick={(v) => set({ pack: v === 'yes' })} />
            {app.pack && <Swatches colors={CATALOG.clothColors} value={app.packCol} onPick={(c) => set({ packCol: c })} />}
          </div>}
          {stage === 2 && <div>
            <div style={{ opacity: 0.7, marginBottom: 4 }}>Occupation (a head start, never a lock-out)</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: 8, marginBottom: 6 }}>
              {PROFESSIONS.map((p) => <button key={p.id} style={{ ...btn, textAlign: 'left', borderColor: occ === p.id ? GOLD : EDGE }} onClick={() => setOcc(p.id)}>{p.name}<div style={{ font: '11px monospace', fontWeight: 'normal', opacity: 0.8 }}>{p.blurb}</div></button>)}
            </div>
            <div style={{ opacity: 0.85, marginBottom: 14, fontSize: 12 }}>Skills: {Object.entries(pr.skills).map(([k, v]) => `${SKILL_NAMES[k as keyof typeof SKILL_NAMES]} ${v}`).join(', ') || 'none'} | Kit: {Object.entries(pr.items).map(([k, v]) => `${ITEM_NAMES[k as ItemId]} x${v}`).join(', ')}</div>
            <div style={{ marginBottom: 4 }}><b style={{ color: left < 0 ? '#e04a3a' : GOLD }}>{left}</b> of {BASE_POINTS} trait points left <span style={{ opacity: 0.7 }}>(flaws give points back)</span></div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: 8, marginBottom: 14 }}>
              {TRAITS.map((t) => { const on = traits.includes(t.id), w = why(t.id), blocked = !!w; return (
                <button key={t.id} style={{ ...btn, textAlign: 'left', opacity: blocked ? 0.45 : 1, borderColor: on ? GOLD : EDGE }} onClick={() => toggle(t.id, t.cost)}>
                  {t.name} ({t.cost > 0 ? `costs ${t.cost}` : `gives ${-t.cost}`})<div style={{ font: '11px monospace', fontWeight: 'normal', opacity: 0.8 }}>{blocked ? w : t.blurb}</div></button>); })}
            </div>
          </div>}
          <details style={{ marginTop: 12, opacity: 0.9 }}><summary style={{ minHeight: 44, display: 'flex', alignItems: 'center' }}>Presets</summary>
            <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}><input aria-label="Preset name" placeholder="Preset name" value={pname} onKeyDown={stop} onChange={(e) => setPname(e.target.value)} style={{ ...btn, flex: 1, textAlign: 'left' }} /><button style={btn} onClick={savePreset}>Save</button></div>
            {Object.keys(presets).map((n) => <div key={n} style={{ display: 'flex', gap: 8, marginBottom: 6 }}>
              <button style={{ ...btn, flex: 1, textAlign: 'left' }} onClick={() => { const p = parsePreset(presets[n]); if (p) applyPreset(p); }}>Load: {n}</button>
              <button style={btn} onClick={() => { const { [n]: _x, ...rest } = presets; store.setItem(PRESET_KEY, JSON.stringify(rest)); setPresets(rest); }}>Delete</button></div>)}
            <textarea aria-label="Preset JSON" value={json} onKeyDown={stop} onChange={(e) => setJson(e.target.value)} placeholder="Preset JSON" style={{ ...btn, width: '100%', height: 70, fontWeight: 'normal', textAlign: 'left' }} />
            <div style={{ display: 'flex', gap: 8, marginTop: 6 }}><button style={btn} onClick={() => setJson(serializePreset(current))}>Export current</button><button style={btn} onClick={() => { const p = parsePreset(json); if (p) applyPreset(p); else setJson('Not a valid preset'); }}>Import</button></div>
          </details>
        </div>
        <div style={{ display: 'flex', gap: 10, padding: '10px 14px', justifyContent: 'flex-end' }}>
          {stage === 2 && <button style={btn} onClick={() => setStage(1)}>Back</button>}
          {stage === 1 && <button style={{ ...btn, borderColor: GOLD, padding: '8px 28px', fontSize: 18 }} onClick={() => setStage(2)}>Next: occupation</button>}
          {stage === 2 && <button disabled={left < 0} style={{ ...btn, borderColor: GOLD, padding: '8px 28px', fontSize: 18 }} onClick={() => ctl().create({ name: fullName(app), profession: occ, traits, app })}>Begin</button>}
        </div>
      </div>
    </div>
  );
}
