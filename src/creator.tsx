import { store } from './store';
import { useEffect, useMemo, useRef, useState } from 'react';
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
import { Icon } from './ui/Icon';
import { thumb } from './thumbs';
import './ui/theme.css';
import './creator.css';

const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');
const NAME = CATALOG.names as Record<string, string>;
const label = (o: string) => NAME[o] ?? o.charAt(0).toUpperCase() + o.slice(1);
const PRESET_KEY = 'deadwater.presets';
const loadPresets = (): Record<string, string> => { try { return JSON.parse(store.getItem(PRESET_KEY) ?? '{}') as Record<string, string>; } catch { return {}; } };
/** Remove the canvas but keep Pixi's shared pools: `destroy(true)` also releases global resources, which wipes the batch pool the game's renderer still uses (new games then started on a blank world). */
const KEEP_GLOBALS = { removeView: true };
/** Preview canvas in sprite pixels; CSS scales it by a whole number (4x/3x/2x) with nearest-neighbour, so the sprite stays crisp. */
const PW = 90, PH = 120, SPRITE_BASE = 1.15;

function Group({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return <div className="dw-group"><div className="dw-label">{title}{hint && <i>{hint}</i>}</div>{children}</div>;
}
function Swatches({ name, colors, value, onPick }: { name: string; colors: number[]; value: number; onPick: (c: number) => void }) {
  return <div className="dw-swatches" role="group" aria-label={name}>
    {colors.map((c, i) => <button key={c} className="dw-sw" aria-label={`${name} ${i + 1}`} aria-pressed={c === value} style={{ background: hex(c) }} onClick={() => onPick(c)} />)}
  </div>;
}
function Seg({ name, options, value, onPick }: { name: string; options: [string, string][]; value: string; onPick: (v: string) => void }) {
  return <div className="dw-seg" role="group" aria-label={name}>{options.map(([v, l]) => <button key={v} aria-pressed={v === value} onClick={() => onPick(v)}>{l}</button>)}</div>;
}
interface Wearer { body: string; skin: number; frame?: string }
/** An item's own sprite layer in its current colour, worn on the bare body so small things (glasses, beards) read. */
function Thumb({ layer, tint, who }: { layer: string; tint: number; who: Wearer }) {
  const ref = useRef<HTMLSpanElement>(null), frame = who.frame ?? 'idle_S_00';
  useEffect(() => {
    let live = true;
    void thumb(layer, tint, who.body, who.skin, frame, 64, 50).then((c) => { if (live && c && ref.current) { c.className = 'cr-thumb'; ref.current.replaceChildren(c); } });
    return () => { live = false; };
  }, [layer, tint, who.body, who.skin, frame]);
  return <span ref={ref} aria-hidden />;
}
/** Option grid: each tile shows the item's sprite (or a dash for none). `layerOf` maps an option to its atlas id. */
function Tiles({ name, options, value, onPick, layerOf, tint, who }: { name: string; options: readonly string[]; value: string; onPick: (v: string) => void; layerOf: (o: string) => string | null; tint: number; who: Wearer }) {
  return <div className="cr-tiles" role="group" aria-label={name}>
    {options.map((o) => { const l = layerOf(o); return (
      <button key={o} className="cr-tile" aria-pressed={o === value} title={label(o)} onClick={() => onPick(o)}>
        <span className="cr-thumbbox">{l ? <Thumb layer={l} tint={tint} who={who} /> : <span className="cr-none">–</span>}</span>
        <span className="cap">{label(o)}</span>
      </button>); })}
  </div>;
}

/** Live preview: the real layered sprites at native resolution, turning on the spot. */
function Preview({ app, facing }: { app: Appearance; facing: number }) {
  const host = useRef<HTMLDivElement>(null), pixi = useRef<Application | null>(null), fig = useRef<Figure | null>(null), ang = useRef(facing);
  ang.current = facing;
  const key = JSON.stringify(layerStack(app)) + app.build;
  useEffect(() => {
    let dead = false; const a = new Application();
    void a.init({ width: PW, height: PH, backgroundAlpha: 0, antialias: false, resolution: 1, autoDensity: false, preference: 'webgl' }).then(() => {
      if (dead) { a.destroy(KEEP_GLOBALS); return; }
      pixi.current = a; host.current?.prepend(a.canvas as HTMLCanvasElement);
      let t = 0;
      a.ticker.add((tk) => { t += tk.deltaMS / 1000; const f = fig.current; if (f) f.update({ ...NEUTRAL, t }, Math.cos(ang.current), Math.sin(ang.current)); });
    });
    return () => { dead = true; if (pixi.current) { pixi.current.destroy(KEEP_GLOBALS); pixi.current = null; } fig.current = null; };
  }, []);
  useEffect(() => {
    let live = true;
    void loadLayers(app).then(() => {
      if (!live) return;
      const make = () => {
        const p = pixi.current; if (!p || !live) return false;
        fig.current?.destroy();
        const f = layersReady(app) ? makeLayered(app) : new Puppet(lookOf(app));
        f.container.position.set(PW / 2, PH - 20); f.container.scale.set(1 / SPRITE_BASE); // undo the in-game 1.15 so sprite texels land 1:1 on canvas pixels
        p.stage.addChild(f.container); fig.current = f; return true;
      };
      if (!make()) { const id = setInterval(() => { if (make() || !live) clearInterval(id); }, 100); }
    });
    return () => { live = false; };
  }, [key]);
  return <div ref={host} className="cr-stage"><div key={key} className="cr-flash" /></div>;
}

type Tab = 'id' | 'hair' | 'clothes' | 'acc';
const TABS: [Tab, string][] = [['id', 'Identity'], ['hair', 'Hair & face'], ['clothes', 'Clothes'], ['acc', 'Accessories']];

export function CreatorScreen({ ctl }: { ctl: () => Controller }) {
  const [app, setApp] = useState<Appearance>(DEFAULT_APPEARANCE);
  const [stage, setStage] = useState<1 | 2>(1);
  const [tab, setTab] = useState<Tab>('id');
  const [seen, setSeen] = useState<Tab[]>(['id']);
  const [occ, setOcc] = useState(PROFESSIONS[0].id);
  const [traits, setTraits] = useState<string[]>([]);
  const [face, setFace] = useState(Math.PI / 4);
  const [presets, setPresets] = useState(loadPresets);
  const [showPresets, setShowPresets] = useState(false);
  const [pname, setPname] = useState('');
  const [json, setJson] = useState('');
  const set = (p: Partial<Appearance>) => setApp((a) => sanitizeAppearance({ ...a, ...p }));
  const left = remainingPoints(traits), pr = PROFESSIONS.find((p) => p.id === occ)!;
  const hairOpts = CATALOG.hair[app.sex];
  const stop = (e: React.KeyboardEvent) => e.stopPropagation();
  const L = (k: string) => `L_${app.sex}_${k}`, none = (k: (o: string) => string) => (o: string) => o === 'none' ? null : L(k(o));
  const who: Wearer = { body: L('body'), skin: app.skin }, back: Wearer = { ...who, frame: 'idle_N_00' }; // a backpack reads from behind
  const openTab = (t: Tab) => { setTab(t); setShowPresets(false); setSeen((s) => s.includes(t) ? s : [...s, t]); };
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
  const begin = () => ctl().create({ name: fullName(app), profession: occ, traits, app });

  const traitCard = (t: (typeof TRAITS)[number]) => { const on = traits.includes(t.id), w = why(t.id); return (
    <button key={t.id} className="dw-card" aria-pressed={on} disabled={!!w && !on} title={w || t.blurb} onClick={() => toggle(t.id, t.cost)}>
      <span className="dw-iconbox cr-ib"><Icon id={`trait/${t.id}`} /></span>
      <span className="txt"><span className={t.cost > 0 ? 'dw-cost' : 'dw-cost gain'}>{t.cost > 0 ? `-${t.cost}` : `+${-t.cost}`}</span>{t.name}<small>{w || t.blurb}</small></span>
    </button>); };

  const pane = showPresets ? (
    <div className="cr-pane" key="presets">
      <Group title="Save current">
        <div className="cr-preset"><input className="dw-input" aria-label="Preset name" placeholder={fullName(app)} value={pname} onKeyDown={stop} onChange={(e) => setPname(e.target.value)} /><button className="dw-btn" onClick={savePreset}>Save</button></div>
      </Group>
      <Group title="Saved" hint={Object.keys(presets).length ? undefined : 'none yet'}>
        {Object.keys(presets).map((n) => <div key={n} className="cr-preset">
          <button className="dw-btn" onClick={() => { const p = parsePreset(presets[n]); if (p) applyPreset(p); }}>{n}</button>
          <button className="dw-btn ghost" aria-label={`Delete ${n}`} onClick={() => { const { [n]: _x, ...rest } = presets; store.setItem(PRESET_KEY, JSON.stringify(rest)); setPresets(rest); }}>Delete</button></div>)}
      </Group>
      <Group title="Share" hint="paste a preset here">
        <textarea className="dw-input" aria-label="Preset JSON" value={json} onKeyDown={stop} onChange={(e) => setJson(e.target.value)} />
        <div className="cr-preset" style={{ marginTop: 6 }}><button className="dw-btn ghost" onClick={() => setJson(serializePreset(current))}>Export current</button><button className="dw-btn" onClick={() => { const p = parsePreset(json); if (p) applyPreset(p); else setJson('Not a valid preset'); }}>Import</button></div>
      </Group>
    </div>
  ) : stage === 2 ? (
    <div className="cr-pane" key="s2">
      <Group title="Occupation" hint="a head start, never a lock-out">
        <div className="cr-occs">{PROFESSIONS.map((p) => <button key={p.id} className="dw-card" aria-pressed={occ === p.id} onClick={() => setOcc(p.id)}>
          <span className="dw-iconbox cr-ib"><Icon id={`occ/${p.id}`} /></span>
          <span className="txt">{p.name}<small>{p.blurb}</small>
            <span className="cr-skills">{Object.entries(p.skills).map(([k, v]) => <span key={k}>{SKILL_NAMES[k as keyof typeof SKILL_NAMES]} +{v}</span>)}</span></span></button>)}</div>
        <div className="cr-kit">
          <span className="dw-label cr-kitlabel">Starting kit</span>
          {Object.entries(pr.items).map(([k, v]) => <span key={k} className="dw-tag"><Icon id={`item/${k}`} size={16} />{ITEM_NAMES[k as ItemId]} <b>x{v}</b></span>)}
        </div>
      </Group>
      <div className="dw-label cr-traithead">Traits<span className="cr-points" aria-live="polite"><b className={left < 0 ? 'neg' : ''}>{left}</b> of {BASE_POINTS} points left</span><i>flaws give points back</i></div>
      <div className="cr-cols">
        <Group title="Strengths"><div className="cr-occs">{TRAITS.filter((t) => t.cost > 0).map(traitCard)}</div></Group>
        <Group title="Flaws"><div className="cr-occs">{TRAITS.filter((t) => t.cost <= 0).map(traitCard)}</div></Group>
      </div>
    </div>
  ) : tab === 'id' ? (
    <div className="cr-pane" key="id">
      <div className="cr-grid2 dw-group">
        <label><div className="dw-label">First name</div><input className="dw-input" value={app.first} maxLength={14} onKeyDown={stop} onChange={(e) => setApp({ ...app, first: e.target.value })} /></label>
        <label><div className="dw-label">Last name</div><input className="dw-input" value={app.last} maxLength={14} onKeyDown={stop} onChange={(e) => setApp({ ...app, last: e.target.value })} /></label>
      </div>
      <div className="cr-grid2">
        <Group title="Sex"><Seg name="Sex" options={[['m', 'Male'], ['f', 'Female']]} value={app.sex} onPick={(v) => set({ sex: v as 'm' | 'f' })} /></Group>
        <Group title="Build"><Seg name="Build" options={CATALOG.builds.map((b) => [b.id, label(b.id)] as [string, string])} value={CATALOG.builds[app.build].id} onPick={(v) => set({ build: CATALOG.builds.findIndex((b) => b.id === v) })} /></Group>
      </div>
      <Group title="Skin tone"><Swatches name="Skin tone" colors={CATALOG.skins} value={app.skin} onPick={(c) => set({ skin: c })} /></Group>
    </div>
  ) : tab === 'hair' ? (
    <div className="cr-pane" key="hair">
      <Group title="Hairstyle"><Tiles name="Hairstyle" options={hairOpts} value={app.hair} onPick={(v) => set({ hair: v })} layerOf={none((o) => `hair_${o}`)} tint={app.hairCol} who={who} /></Group>
      <Group title="Hair colour" hint={app.sex === 'm' ? 'also colours facial hair' : undefined}><Swatches name="Hair colour" colors={CATALOG.hairColors} value={app.hairCol} onPick={(c) => set({ hairCol: c })} /></Group>
      {app.sex === 'm' && <Group title="Facial hair"><Tiles name="Facial hair" options={CATALOG.beard} value={app.beard} onPick={(v) => set({ beard: v })} layerOf={none((o) => `beard_${o}`)} tint={app.hairCol} who={who} /></Group>}
    </div>
  ) : tab === 'clothes' ? (
    <div className="cr-pane" key="clothes">
      <Group title="Top"><Tiles name="Top" options={CATALOG.top} value={app.top} onPick={(v) => set({ top: v })} layerOf={none((o) => `top_${o}`)} tint={app.topCol} who={who} /></Group>
      <Group title="Top colour"><Swatches name="Top colour" colors={CATALOG.clothColors} value={app.topCol} onPick={(c) => set({ topCol: c })} /></Group>
      <Group title="Outerwear" hint="worn over the top"><Tiles name="Outerwear" options={CATALOG.outer} value={app.outer} onPick={(v) => set({ outer: v })} layerOf={none((o) => `suit_${o}`)} tint={app.outerCol} who={who} /></Group>
      {app.outer !== 'none' && <Group title="Outerwear colour"><Swatches name="Outerwear colour" colors={CATALOG.clothColors} value={app.outerCol} onPick={(c) => set({ outerCol: c })} /></Group>}
      <Group title="Legs"><Tiles name="Legs" options={app.sex === 'f' ? CATALOG.pants : CATALOG.pants.filter((p) => p !== 'skirt')} value={app.pants} onPick={(v) => set({ pants: v })} layerOf={none((o) => `pants_${o}`)} tint={app.pantsCol} who={who} /></Group>
      <Group title="Legs colour"><Swatches name="Legs colour" colors={CATALOG.clothColors} value={app.pantsCol} onPick={(c) => set({ pantsCol: c })} /></Group>
      <Group title="Shoes"><Tiles name="Shoes" options={CATALOG.shoes} value={app.shoes} onPick={(v) => set({ shoes: v })} layerOf={none((o) => `shoes_${o}`)} tint={app.shoesCol} who={who} /></Group>
      <Group title="Shoe colour"><Swatches name="Shoe colour" colors={CATALOG.clothColors} value={app.shoesCol} onPick={(c) => set({ shoesCol: c })} /></Group>
    </div>
  ) : (
    <div className="cr-pane" key="acc">
      <Group title="Hat"><Tiles name="Hat" options={CATALOG.hat} value={app.hat} onPick={(v) => set({ hat: v })} layerOf={none((o) => `hat_${o}`)} tint={app.hatCol} who={who} /></Group>
      {app.hat !== 'none' && <Group title="Hat colour"><Swatches name="Hat colour" colors={CATALOG.clothColors} value={app.hatCol} onPick={(c) => set({ hatCol: c })} /></Group>}
      <Group title="Eyewear"><Tiles name="Eyewear" options={CATALOG.glasses} value={app.glasses} onPick={(v) => set({ glasses: v })} layerOf={(o) => o === 'none' ? null : L(o)} tint={0x303030} who={who} /></Group>
      <Group title="Backpack"><Tiles name="Backpack" options={['none', 'backpack']} value={app.pack ? 'backpack' : 'none'} onPick={(v) => set({ pack: v === 'backpack' })} layerOf={(o) => o === 'none' ? null : L('backpack')} tint={app.packCol} who={back} /></Group>
      {app.pack && <Group title="Backpack colour"><Swatches name="Backpack colour" colors={CATALOG.clothColors} value={app.packCol} onPick={(c) => set({ packCol: c })} /></Group>}
    </div>
  );

  return (
    <div className="cr dw">
      <div className="cr-frame">
        <header className="cr-head dw-panel">
          <span className="cr-brand">Deadwater Basin</span>
          <span className="cr-title">New survivor</span>
          <nav className="cr-steps" aria-label="Progress">
            <button className={`cr-step ${stage === 1 ? 'on' : 'done'}`} aria-current={stage === 1 ? 'step' : undefined} onClick={() => setStage(1)}><b>{stage === 1 ? 1 : '✓'}</b>Appearance</button>
            <span className="cr-step-sep">▸</span>
            <button className={`cr-step ${stage === 2 ? 'on' : ''}`} aria-current={stage === 2 ? 'step' : undefined} onClick={() => { setStage(2); setShowPresets(false); }}><b>2</b>Background</button>
          </nav>
        </header>

        <main className="cr-main">
          <section className="cr-left" aria-label="Preview">
            <div className="dw-panel">
              <div className="cr-plate"><div className="cr-name">{fullName(app) || 'Unnamed'}</div><div className="cr-sub">{pr.name} · {label(CATALOG.builds[app.build].id)}</div></div>
              <Preview app={app} facing={face} />
              <div className="cr-tools">
                <button className="dw-btn cr-turn" aria-label="Turn left" title="Turn left" onClick={() => setFace((f) => f - Math.PI / 4)}>↺</button>
                <button className="dw-btn" onClick={randomize}>Randomize</button>
                <button className="dw-btn ghost" aria-pressed={showPresets} onClick={() => setShowPresets((v) => !v)}>Presets</button>
                <button className="dw-btn cr-turn" aria-label="Turn right" title="Turn right" onClick={() => setFace((f) => f + Math.PI / 4)}>↻</button>
              </div>
            </div>
          </section>

          <section className="dw-panel cr-right" aria-label="Customise">
            {stage === 1 && <div className="dw-tabs" role="tablist">
              {TABS.map(([k, l]) => { const on = tab === k && !showPresets, done = !on && seen.includes(k); return (
                <button key={k} role="tab" aria-selected={on} className={`dw-tab ${on ? 'on' : done ? 'done' : ''}`} onClick={() => openTab(k)}><span className="dot" />{l}</button>); })}
            </div>}
            {stage === 2 && <div className="dw-tabs"><span className="dw-tab on" style={{ cursor: 'default' }}><span className="dot" />{showPresets ? 'Presets' : 'Occupation & traits'}</span></div>}
            <div className="cr-body">{pane}</div>
          </section>
        </main>

        <footer className="cr-foot">
          {stage === 2 ? <button className="dw-btn" onClick={() => setStage(1)}>◂ Back</button> : <span style={{ minWidth: 92 }} />}
          <span className="hint">Step {stage} of 2 · {stage === 1 ? 'Appearance' : 'Background'}</span>
          {stage === 1
            ? <button className="dw-btn primary" onClick={() => { setStage(2); setShowPresets(false); }}>Next ▸</button>
            : <button className="dw-btn primary" disabled={left < 0} onClick={begin}>Begin</button>}
        </footer>
      </div>
    </div>
  );
}
