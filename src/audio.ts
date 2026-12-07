/** All sound is synthesised live with Web Audio (no downloaded clips): rain/wind beds, footsteps, swings, hits, shots, groans. */
const MUTE_KEY = 'deadwater.muted';

export class Sfx {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private noiseBuf!: AudioBuffer;
  private wind!: GainNode;
  private rain!: GainNode;
  muted = localStorage.getItem(MUTE_KEY) === '1';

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
  }

  setMuted(m: boolean) {
    this.muted = m;
    localStorage.setItem(MUTE_KEY, m ? '1' : '0');
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.05);
  }

  /** 0 day..1 night: the wind rises after dark. */
  setNight(dark: number) { if (this.ctx) this.wind.gain.setTargetAtTime(0.03 + dark * 0.05, this.ctx.currentTime, 1); }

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
  footstep(noiseRadius: number) {
    this.burst({ type: 'bandpass', f0: 260 + Math.random() * 120, q: 0.8, dur: 0.09, gain: Math.min(0.25, noiseRadius * 0.022) });
  }
  swing() { this.burst({ type: 'bandpass', f0: 500, f1: 1800, q: 1.2, dur: 0.16, gain: 0.12 }); }
  hit() { this.tone(150, 45, 0.16, 0.35); this.burst({ type: 'lowpass', f0: 1500, dur: 0.06, gain: 0.25 }); }
  kill() { this.tone(110, 35, 0.3, 0.4); }
  shot() {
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
    const base = 70 + Math.random() * 25;
    this.tone(base * 1.5, base, 0.9, g, 'sawtooth', pan);
    this.burst({ type: 'bandpass', f0: 500, f1: 800, q: 4, dur: 0.9, gain: g * 0.6, pan });
  }
}
