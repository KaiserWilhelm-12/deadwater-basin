import { store } from './store';
/** Sound: short ElevenLabs-generated clips (public/audio, mono MP3) layered over the original Web Audio synth, which stays as the
 * fallback until a clip has decoded (or if it fails to load / offline). Rain stays synthesised. */
const SAMPLES = ['step_grass', 'step_concrete', 'step_wood', 'swing', 'hit', 'shot', 'groan', 'zattack', 'zdeath', 'doorbash', 'window', 'cardoor', 'engine', 'campfire', 'wind'] as const;
type SampleName = typeof SAMPLES[number];
export type Surface = 'grass' | 'concrete' | 'wood';
const MUTE_KEY = 'deadwater.muted';

export class Sfx {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private noiseBuf!: AudioBuffer;
  private wind!: GainNode;
  private rain!: GainNode;
  private windS: GainNode | null = null;
  private bufs: Partial<Record<SampleName, AudioBuffer>> = {};
  private loops: Partial<Record<SampleName, { g: GainNode; src: AudioBufferSourceNode }>> = {};
  private dark = 0;
  muted = store.getItem(MUTE_KEY) === '1';

  /** Create/resume the context. Must be called from a user gesture (browsers block autoplay). */
  start() {
    if (this.ctx) { void this.ctx.resume(); return; }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.8;
    this.master.connect(this.ctx.destination);
    const len = this.ctx.sampleRate * 4;
    this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.beds();
    void this.loadSamples();
  }

  private async loadSamples() {
    const c = this.ctx!;
    await Promise.all(SAMPLES.map(async n => {
      try {
        const r = await fetch(`${import.meta.env.BASE_URL}audio/${n}.mp3`);
        if (!r.ok) return;
        this.bufs[n] = await c.decodeAudioData(await r.arrayBuffer());
      } catch { /* keep the synth fallback */ }
    }));
    if (this.bufs.wind) { // swap the synthesised wind bed for the recorded loop
      this.wind.disconnect();
      this.windS = this.loop('wind', 0.12 + this.dark * 0.2);
    }
  }

  private play(n: SampleName, gain: number, opts: { pan?: number; rate?: number; jitter?: number } = {}): boolean {
    const c = this.ctx, b = this.bufs[n]; if (!c || !b) return false;
    if (this.muted) return true;
    const s = c.createBufferSource(), g = c.createGain(), p = c.createStereoPanner();
    s.buffer = b; s.playbackRate.value = (opts.rate ?? 1) * (1 + (Math.random() * 2 - 1) * (opts.jitter ?? 0.06));
    g.gain.value = gain; p.pan.value = Math.max(-1, Math.min(1, opts.pan ?? 0));
    s.connect(g).connect(p).connect(this.master); s.start();
    return true;
  }

  /** Start a looping bed (gain node returned so callers can ride its level). Null until the clip has decoded. */
  private loop(n: SampleName, gain: number): GainNode | null {
    const c = this.ctx, b = this.bufs[n]; if (!c || !b) return null;
    const old = this.loops[n]; if (old) return old.g;
    const s = c.createBufferSource(), g = c.createGain();
    s.buffer = b; s.loop = true; g.gain.value = gain; s.connect(g).connect(this.master); s.start(0, Math.random() * b.duration);
    this.loops[n] = { g, src: s };
    return g;
  }

  private stopLoop(n: SampleName) {
    const l = this.loops[n]; if (!l || !this.ctx) return;
    l.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.12); l.src.stop(this.ctx.currentTime + 0.6); delete this.loops[n];
  }

  setMuted(m: boolean) {
    this.muted = m;
    store.setItem(MUTE_KEY, m ? '1' : '0');
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.05);
  }

  /** 0 day..1 night: the wind rises after dark. */
  setNight(dark: number) {
    this.dark = dark;
    if (!this.ctx) return;
    if (this.windS) this.windS.gain.setTargetAtTime(0.12 + dark * 0.2, this.ctx.currentTime, 1);
    else if (!this.bufs.wind) this.wind.gain.setTargetAtTime(0.03 + dark * 0.05, this.ctx.currentTime, 1);
  }

  /** Car engine bed: call each frame while driving (speed 0..1 rides pitch and level), or with on=false to cut it. */
  setEngine(on: boolean, speed = 0) {
    if (!this.ctx) return;
    if (!on) { this.stopLoop('engine'); return; }
    const g = this.loop('engine', 0.3); const l = this.loops.engine;
    if (g && l) { g.gain.setTargetAtTime(this.muted ? 0 : 0.25 + speed * 0.25, this.ctx.currentTime, 0.1); l.src.playbackRate.setTargetAtTime(0.85 + speed * 0.5, this.ctx.currentTime, 0.2); }
  }

  private hum: { o: OscillatorNode; g: GainNode } | null = null;
  private motor: { o: OscillatorNode; g: GainNode } | null = null;
  /** A synthesised drone: sawtooth through a lowpass, started lazily and kept running at gain 0 when silent. */
  private drone(freq: number, cutoff: number) {
    const c = this.ctx!, o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
    o.type = 'sawtooth'; o.frequency.value = freq; f.type = 'lowpass'; f.frequency.value = cutoff; g.gain.value = 0;
    o.connect(f).connect(g).connect(this.master); o.start();
    return { o, g };
  }
  /** Generator hum: dist in tiles to the nearest running generator (Infinity = none). Gain 0.04 * (1 - dist/16). */
  setGenerator(dist: number) {
    if (!this.ctx) return;
    const v = this.muted ? 0 : Math.max(0, 0.04 * (1 - dist / 16));
    if (v <= 0 && !this.hum) return;
    this.hum ??= this.drone(55, 200);
    this.hum.g.gain.setTargetAtTime(v, this.ctx.currentTime, 0.15);
  }
  /** Synth engine drone under the recorded loop: speed 0..1 rides 40-110 Hz; gain 0.08 while driving, call with null to fade out. */
  setMotor(speed: number | null) {
    if (!this.ctx) return;
    if (speed === null && !this.motor) return;
    this.motor ??= this.drone(40, 400);
    const t = this.ctx.currentTime;
    this.motor.g.gain.setTargetAtTime(speed === null || this.muted ? 0 : 0.08, t, 0.15);
    if (speed !== null) this.motor.o.frequency.setTargetAtTime(40 + 70 * Math.max(0, Math.min(1, speed)), t, 0.2);
  }
  /** Low thump on each generator (5 s) or car (0.6 s) noise pulse; dist in tiles. */
  pulse(kind: 'gen' | 'car', dist: number) {
    const g = Math.max(0, (kind === 'gen' ? 0.3 : 0.22) * (1 - dist / 30)); if (g < 0.01) return;
    this.tone(kind === 'gen' ? 62 : 80, 38, kind === 'gen' ? 0.28 : 0.16, g);
  }

  /** Campfire crackle: dist in tiles from the nearest fire; Infinity (or beyond ~12) fades it out. */
  setCampfire(dist: number) {
    if (!this.ctx) return;
    const v = Math.max(0, 1 - dist / 12) * 0.5;
    if (v < 0.01) { this.stopLoop('campfire'); return; }
    const g = this.loop('campfire', v);
    if (g) g.gain.setTargetAtTime(this.muted ? 0 : v, this.ctx.currentTime, 0.2);
  }

  doorBash() { if (!this.play('doorbash', 0.8)) { this.tone(90, 40, 0.25, 0.5); this.burst({ type: 'lowpass', f0: 900, dur: 0.15, gain: 0.4 }); } }
  windowSmash() { if (!this.play('window', 0.7)) this.burst({ type: 'highpass', f0: 3000, dur: 0.5, gain: 0.35 }); }
  carDoor() { if (!this.play('cardoor', 0.7)) this.tone(200, 70, 0.2, 0.3, 'square'); }
  /** A zombie lunging at you (dist in tiles, pan -1..1). */
  zombieAttack(dist: number, pan: number) {
    const g = Math.max(0, 0.7 * (1 - dist / 18)); if (g < 0.02) return;
    if (!this.play('zattack', g, { pan })) this.groan(dist, pan);
  }

  /** Rain is only heard while it rains (0..1); the bed used to run all the time and read as static. */
  setRain(level: number) { if (this.ctx) this.rain.gain.setTargetAtTime(level * 0.05, this.ctx.currentTime, 0.8); }

  private noise(loop = false) {
    const s = this.ctx!.createBufferSource();
    s.buffer = this.noiseBuf; s.loop = loop;
    return s;
  }

  private beds() {
    const c = this.ctx!;
    const rain = this.noise(true), hp = c.createBiquadFilter(), lp = c.createBiquadFilter(), rg = c.createGain();
    hp.type = 'highpass'; hp.frequency.value = 900; lp.type = 'lowpass'; lp.frequency.value = 5200; rg.gain.value = 0; this.rain = rg;
    rain.connect(hp).connect(lp).connect(rg).connect(this.master); rain.start();
    const w = this.noise(true), wl = c.createBiquadFilter(), lfo = c.createOscillator(), lg = c.createGain();
    wl.type = 'lowpass'; wl.frequency.value = 380; this.wind = c.createGain(); this.wind.gain.value = 0.03;
    lfo.frequency.value = 0.12; lg.gain.value = 0.02; lfo.connect(lg).connect(this.wind.gain); lfo.start();
    w.connect(wl).connect(this.wind).connect(this.master); w.start();
  }

  private burst(opts: { type: BiquadFilterType; f0: number; f1?: number; q?: number; dur: number; gain: number; pan?: number; delay?: number }) {
    const c = this.ctx; if (!c || this.muted) return;
    const t = c.currentTime + (opts.delay ?? 0);
    const src = this.noise(), f = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner();
    f.type = opts.type; f.Q.value = opts.q ?? 1; f.frequency.setValueAtTime(opts.f0, t);
    if (opts.f1) f.frequency.exponentialRampToValueAtTime(opts.f1, t + opts.dur);
    g.gain.setValueAtTime(opts.gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + opts.dur);
    p.pan.value = Math.max(-1, Math.min(1, opts.pan ?? 0));
    src.connect(f).connect(g).connect(p).connect(this.master); src.start(t, Math.random()); src.stop(t + opts.dur + 0.05);
  }

  private tone(freq0: number, freq1: number, dur: number, gain: number, type: OscillatorType = 'sine', pan = 0, delay = 0) {
    const c = this.ctx; if (!c || this.muted) return;
    const t = c.currentTime + delay;
    const o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner();
    o.type = type; o.frequency.setValueAtTime(freq0, t); o.frequency.exponentialRampToValueAtTime(freq1, t + dur);
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    p.pan.value = pan; o.connect(g).connect(p).connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  }

  /** `noiseRadius` is the sim's player noise radius (1.5 / 5 / 10 tiles): louder steps are the ones zombies hear. */
  footstep(noiseRadius: number, surface: Surface = 'grass') {
    if (this.play(`step_${surface}`, Math.min(0.9, 0.2 + noiseRadius * 0.06), { jitter: 0.12 })) return;
    this.burst({ type: 'bandpass', f0: 260 + Math.random() * 120, q: 0.8, dur: 0.09, gain: Math.min(0.25, noiseRadius * 0.022) });
  }
  swing() { if (this.play('swing', 0.55)) return; this.burst({ type: 'bandpass', f0: 500, f1: 1800, q: 1.2, dur: 0.16, gain: 0.12 }); }
  hit() { if (this.play('hit', 0.8)) return; this.tone(150, 45, 0.16, 0.35); this.burst({ type: 'lowpass', f0: 1500, dur: 0.06, gain: 0.25 }); }
  kill() { if (this.play('zdeath', 0.7)) return; this.tone(110, 35, 0.3, 0.4); }
  shot() {
    if (this.play('shot', 0.9, { jitter: 0.03 })) return;
    this.burst({ type: 'lowpass', f0: 5000, f1: 300, dur: 0.35, gain: 0.7 });
    this.tone(120, 38, 0.4, 0.6);
    this.burst({ type: 'bandpass', f0: 900, q: 0.4, dur: 0.5, gain: 0.12, delay: 0.12 }); // distant echo off the hills
  }
  hurt() { this.tone(180, 90, 0.18, 0.3, 'sawtooth'); this.burst({ type: 'lowpass', f0: 800, dur: 0.1, gain: 0.25 }); }
  loot() { for (let i = 0; i < 3; i++) this.burst({ type: 'bandpass', f0: 2400 + i * 300, q: 2, dur: 0.05, gain: 0.12, delay: i * 0.07 }); }
  use() { this.burst({ type: 'bandpass', f0: 1200, f1: 600, q: 2, dur: 0.18, gain: 0.12 }); }
  death() { this.tone(90, 30, 1.6, 0.5, 'sawtooth'); }
  /** A zombie spotted you: dist in tiles, pan -1..1. */
  groan(dist: number, pan: number) {
    const g = Math.max(0, 0.32 * (1 - dist / 22)); if (g < 0.01) return;
    if (this.play('groan', Math.min(1, g * 2.4), { pan, jitter: 0.15 })) return;
    const base = 70 + Math.random() * 25;
    this.tone(base * 1.5, base, 0.9, g, 'sawtooth', pan);
    this.burst({ type: 'bandpass', f0: 500, f1: 800, q: 4, dur: 0.9, gain: g * 0.6, pan });
  }
}
