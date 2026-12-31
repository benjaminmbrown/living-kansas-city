import { RATE } from './clips.ts';
import { fold, recorded } from './rec.ts';
import type { Loop, Shot } from './scene.ts';

const FILES = import.meta.glob('./rec/*.mp3', { eager: true, query: '?url', import: 'default' });
/** Plays what scene.ts says is to be heard. A recording is fetched when first wanted, any other sound is made in a worker, and both are kept. */
export class Player {
  private ctx = new AudioContext(); private out: GainNode; private kept = new Map<string, AudioBuffer | null>(); private worker = new Worker(new URL('./clips.worker.ts', import.meta.url), { type: 'module' });
  private on = new Map<string, { src: AudioBufferSourceNode; g: GainNode; f: BiquadFilterNode; p: StereoPannerNode }>(); private ear = this.ctx.createAnalyser(); private shots = 0; private said = new Map<string, number[]>(); private last = 0;
  constructor() {
    const c = this.ctx.createDynamicsCompressor(); c.threshold.value = -16; c.ratio.value = 5; c.release.value = 0.35; this.out = this.ctx.createGain(); this.out.gain.value = 0; this.out.connect(c).connect(this.ctx.destination); c.connect(this.ear);
    this.worker.onmessage = (e: MessageEvent<{ name: string; s: Float32Array<ArrayBuffer> }>) => { const b = this.ctx.createBuffer(1, e.data.s.length, RATE); b.copyToChannel(e.data.s, 0); this.kept.set(e.data.name, b); };
  }
  /** what a check in the browser asks for */ get state() { const a = new Float32Array(this.ear.fftSize); this.ear.getFloatTimeDomainData(a); return { level: Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length), running: this.ctx.state, playing: [...this.on.keys()], kept: [...this.kept].filter(([, b]) => b).map(([k]) => k), shots: this.shots }; }
  /** Fades in or out, and rests while it is off. */
  volume(v: number) { const t = this.ctx.currentTime; if (v) void this.ctx.resume(); this.out.gain.cancelScheduledValues(t); this.out.gain.setTargetAtTime(v, t, 0.25); if (!v) setTimeout(() => { if (this.out.gain.value < 0.02) void this.ctx.suspend(); }, 1500); }
  private get(name: string) { const b = this.kept.get(name); if (b === undefined) { this.kept.set(name, null); const r = recorded(name); if (r) void this.fetch(name, r.file, r.loop); else this.worker.postMessage(name); } return b; }
  /** A recording that does not come is not replaced by a made-up voice: it is silent, and asked for again after a while. */
  private async fetch(name: string, file: string, loop: boolean) {
    try { const r = await fetch(FILES[`./rec/${file}.mp3`]); if (!r.ok) throw new Error(String(r.status)); let b = await this.ctx.decodeAudioData(await r.arrayBuffer()); if (loop) { const s = fold(b.getChannelData(0), b.sampleRate); b = this.ctx.createBuffer(1, s.length, b.sampleRate); b.copyToChannel(s, 0); } this.kept.set(name, b); }
    catch { setTimeout(() => { if (!this.kept.get(name)) this.kept.delete(name); }, 20000); }
  }
  private chain(gain: number, pan: number, cut: number) { const g = this.ctx.createGain(), f = this.ctx.createBiquadFilter(), p = this.ctx.createStereoPanner(); g.gain.value = gain; f.type = 'lowpass'; f.frequency.value = cut; p.pan.value = pan; g.connect(f).connect(p).connect(this.out); return { g, f, p }; }
  /** Has three of a sound made, so that one is at hand when it is due. */ ready(clip: string, many: number) { for (let k = 0; k < Math.min(3, many); k++) this.get(clip + k); }
  /** One of `many` like it, now, and another one is made for the next time; false if none is made yet. */
  strike(clip: string, many: number, gain: number, pan: number, cut: number): boolean { const made = Array.from({ length: many }, (_, k) => this.kept.get(clip + k)).filter((q) => q), b = made[Math.floor(Math.random() * made.length)]; this.get(clip + Math.floor(Math.random() * many)); if (!b || this.ctx.state !== 'running') return false; const src = this.ctx.createBufferSource(), c = this.chain(gain, pan, cut); src.buffer = b; src.connect(c.g); src.start(); src.onended = () => c.p.disconnect(); this.shots++; return true; }
  play({ loops, shots }: { loops: Loop[]; shots: Shot[] }) {
    if (this.ctx.state !== 'running') return; const t = this.ctx.currentTime, dt = Math.min(0.5, t - this.last), want = new Set<string>(); this.last = t;
    for (const l of loops) {
      const b = this.get(l.clip); if (!b) continue; want.add(l.id); let o = this.on.get(l.id);
      if (!o) { const src = this.ctx.createBufferSource(); src.buffer = b; src.loop = true; src.playbackRate.value = l.rate; o = { src, ...this.chain(0, l.pan, l.cut) }; src.connect(o.g); src.start(t, Math.random() * b.duration); this.on.set(l.id, o); }
      o.g.gain.setTargetAtTime(l.gain, t, 0.18); o.src.playbackRate.setTargetAtTime(l.rate, t, 0.1); o.p.pan.setTargetAtTime(l.pan, t, 0.12); o.f.frequency.setTargetAtTime(l.cut, t, 0.15);
    }
    for (const [id, o] of this.on) if (!want.has(id)) { this.on.delete(id); o.g.gain.setTargetAtTime(0, t, 0.2); o.src.stop(t + 1.2); o.src.onended = () => o.p.disconnect(); }
    for (const s of shots) { for (let k = 0; k < Math.min(4, s.many); k++) this.get(s.clip + k); /* some of each at hand before they are due */ if (Math.random() > s.per * dt) continue; const old = this.said.get(s.clip) ?? [], fresh = Array.from({ length: s.many }, (_, k) => k).filter((k) => !old.includes(k)), any = fresh[Math.floor(Math.random() * fresh.length)], k = this.get(s.clip + any) ? any : fresh.find((q) => this.kept.get(s.clip + q)) ?? any, b = this.kept.get(s.clip + k); if (!b) continue; this.said.set(s.clip, [...old, k].slice(-Math.floor(s.many / 2))); /* none again until half of its kind have been heard */ const src = this.ctx.createBufferSource(), c = this.chain(s.gain * (0.6 + Math.random() * 0.4), s.pan > 1 ? Math.random() * 1.6 - 0.8 : s.pan, s.cut); src.buffer = b; src.playbackRate.value = 0.93 + Math.random() * 0.14; src.connect(c.g); src.start(); src.onended = () => c.p.disconnect(); this.shots++; }
  }
}
