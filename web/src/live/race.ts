/**
 * A made-up race on an oval: no real race, car, driver or result. Cars lap in traffic and change lanes to pass. Now and then one or two spin
 * and stop; the rest slow down and bunch up, a fire truck, an ambulance and a tow truck come out from the inside of the track, the wreck is
 * towed away, and the race goes on. Nothing here draws or knows where the track is: a place is metres along it (`s`, in the direction of
 * racing) and metres to its inside (`off`, left of a car; below zero is toward the wall).
 */
export type Job = 'racecar' | 'firetruck' | 'ambulance' | 'towtruck';
export interface Mover { id: string; job: Job; name: string; color: string; s: number; off: number; v: number; /** turned from straight ahead, radians */ yaw: number; /** 0 to 1 as it comes and goes */ show: number; /** so that no two flash together */ seed: number }
export interface Car extends Mover { state: 'racing' | 'spinning' | 'wrecked' | 'towed' | 'gone' | 'rejoining'; lane: number; pace: number; phase: number; held: number; t: number; spin: number; to: number }
export interface Crew extends Mover { state: 'coming' | 'working' | 'leaving'; stop: number; side: number; home: number; t: number; tows: Car | null }

export const LANES = [-5.4, -1.2, 3], WALL = -7.2, APRON = 12, GATE = 17, GATES = 4;
const COLORS = ['#c8372d', '#1f5fae', '#e2b01f', '#2e8a4e', '#e9e7e0', '#30343a', '#d9702a', '#6a3d9a', '#27a0a8', '#b3245c', '#8fbf3a', '#7a4a2a', '#4f7fd0', '#9aa2a8'];
const ESCORT: Job[] = ['firetruck', 'ambulance'];
const NAMES: Record<Job, string> = { racecar: 'Car', firetruck: 'Fire truck', ambulance: 'Ambulance', towtruck: 'Tow truck' };
/** metres a second: racing, behind a crash, closing up on the pack, and a crew on its way out and home */
const PACE = 76, SLOW = 27, CATCH = 40, OUT = 34, HOME = 20;

export class Race {
  cars: Car[] = []; crews: Crew[] = []; green = true; /** seconds under green, and when the next crash comes */ clock = 0; next: number; crashes = 0; private sent = false; private since = 0; private n = 0;
  constructor(public len: number, count = 26, private rnd: () => number = Math.random) {
    for (let i = 0; i < count; i++) this.cars.push({ id: 'car' + i, job: 'racecar', name: `Car ${i * 3 + 2}`, color: COLORS[i % COLORS.length], s: this.wrap(-i * 21), off: LANES[1 + (i % 2)], v: PACE, yaw: 0, show: 1, seed: i / count, state: 'racing', lane: 1 + (i % 2), pace: PACE + (rnd() - 0.5) * 5, phase: rnd() * 6.28, held: rnd() * 3, t: 0, spin: 0, to: 0 });
    this.next = 30 + rnd() * 30;
  }
  wrap(s: number) { return ((s % this.len) + this.len) % this.len; }
  /** metres from a on to b, the way the race runs */
  ahead(a: number, b: number) { return this.wrap(b - a); }
  /** the nearest way round, behind is below zero */
  apart(a: number, b: number) { const d = this.ahead(a, b); return d > this.len / 2 ? d - this.len : d; }
  find(id: string | null): Car | Crew | undefined { return id ? this.cars.find((c) => c.id === id) ?? this.crews.find((c) => c.id === id) : undefined; }
  get all(): (Car | Crew)[] { return [...this.cars.filter((c) => c.show > 0), ...this.crews]; }
  get wrecks() { return this.cars.filter((c) => c.state === 'spinning' || c.state === 'wrecked'); }

  /** One car loses it, sometimes taking the one behind with it. */
  crash() {
    const up = this.cars.filter((c) => c.state === 'racing'); if (!up.length) return; const c = up[Math.floor(this.rnd() * up.length)], to = this.rnd() < 0.6 ? WALL : APRON;
    const near = up.filter((o) => o !== c && this.ahead(o.s, c.s) < 45), hit = near.length && this.rnd() < 0.5 ? [near[0]] : [];
    for (const [i, o] of [c, ...hit].entries()) { o.state = 'spinning'; o.to = to; o.spin = (this.rnd() < 0.5 ? -1 : 1) * (3.5 + this.rnd() * 3) * (i ? 0.6 : 1); o.t = 0; }
    this.green = false; this.since = 0; this.sent = false; this.crashes++;
  }
  step(dt: number) {
    if (this.green) { this.clock += dt; if (this.clock > this.next) this.crash(); } else this.since += dt;
    // the pack forms behind whoever has the longest clear road once the crash has happened
    const running = this.cars.filter((c) => c.state === 'racing'); let lead: Car | null = null;
    if (!this.green) { let best = -1; for (const c of running) { let gap = Infinity; for (const o of running) if (o !== c) gap = Math.min(gap, this.ahead(c.s, o.s)); if (gap > best) { best = gap; lead = c; } } }
    const clear = this.wrecks[0]?.to === APRON || this.crews.some((c) => c.state !== 'leaving' && c.side > 5) ? 0 : 2;
    for (const c of this.cars) this.drive(c, dt, lead, clear);
    if (!this.green) this.rescue();
    for (const c of this.crews) this.crew(c, dt);
    this.crews = this.crews.filter((c) => !(c.state === 'leaving' && c.show <= 0));
    if (!this.green && this.sent && !this.crews.length && !this.wrecks.length) { this.green = true; this.clock = 0; this.next = 80 + this.rnd() * 110; }
  }
  private drive(c: Car, dt: number, lead: Car | null, clear: number) {
    c.t += dt;
    if (c.state === 'spinning') { c.v = Math.max(0, c.v - 21 * dt); c.yaw += c.spin * dt * Math.min(1, c.v / 25); c.off += (c.to - c.off) * (1 - Math.exp(-dt * 0.9)); c.s = this.wrap(c.s + c.v * dt); if (!c.v) { c.state = 'wrecked'; c.t = 0; } return; }
    if (c.state === 'wrecked' || c.state === 'towed') return; // a tow truck moves it from here
    if (c.state === 'gone') { c.show = 0; if (c.t > 25 && this.green && this.cars.every((o) => o === c || o.show === 0 || Math.abs(o.off - GATE) > 4 || Math.abs(this.apart(c.s, o.s)) > 30)) { c.state = 'rejoining'; c.off = GATE; c.v = 0; c.yaw = 0; } return; }
    c.show = Math.min(1, c.show + dt);
    if (c.state === 'rejoining') { // up to speed on the inside of the track, then in where there is room
      c.off += (APRON - 2.5 - c.off) * (1 - Math.exp(-dt * 0.5)); c.v = Math.min(this.green ? PACE - 4 : SLOW, c.v + 7 * dt); c.s = this.wrap(c.s + c.v * dt); c.yaw = 0;
      if ((c.v > PACE - 8 || !this.green && c.v > SLOW - 2) && this.free(c, 2)) { c.state = 'racing'; c.lane = 2; c.held = 3; } return;
    }
    c.held -= dt; c.phase += dt * 0.35;
    if (!this.green && c.lane !== clear && (this.free(c, clear) || c.held < -4)) { c.lane = clear; c.held = 1; }
    let want = this.green ? c.pace + Math.sin(c.phase) * 1.6 : c === lead ? SLOW : CATCH; const near = this.inFront(c, c.off, LANES[c.lane]);
    if (near) {
      const room = near.gap - (this.green ? 9 : 11);
      if (this.green && near.gap < 24 && near.v < want && c.held <= 0) { const go = [c.lane - 1, c.lane + 1].find((l) => l >= 0 && l <= 2 && this.free(c, l)); if (go !== undefined) { c.lane = go; c.held = 2 + this.rnd() * 2; } }
      if (room < 40) want = Math.min(want, Math.max(0, near.v + room * (this.green ? 0.5 : 0.8)));
    }
    c.v += Math.max(-24 * dt, Math.min((this.green ? 7 : 9) * dt, want - c.v)); c.s = this.wrap(c.s + c.v * dt);
    const was = c.off; c.off += Math.max(-3.2 * dt, Math.min(3.2 * dt, LANES[c.lane] - c.off)); c.yaw = c.v > 5 ? Math.atan2(c.off - was, c.v * dt) : 0;
  }
  /** Is there room beside this car in a lane? */
  private free(c: Car, lane: number) { return this.cars.every((o) => o === c || o.state === 'gone' || o.state === 'towed' || Math.min(Math.abs(o.off - LANES[lane]), o.state === 'racing' ? Math.abs(LANES[o.lane] - LANES[lane]) : 99) > 2.4 || Math.abs(this.apart(c.s, o.s)) > 13); }
  /** What is next on this car's line, or on the line it is moving to. */
  private inFront(c: Car, ...lines: number[]): { gap: number; v: number } | null {
    let best: { gap: number; v: number } | null = null;
    for (const o of this.all) { if (o === c) continue; const g = this.ahead(c.s, o.s); if (g > 160 || g === 0 || best && g > best.gap || lines.every((l) => Math.abs(l - o.off) > 2.6)) continue; best = { gap: g - (o.job === 'racecar' ? 0 : 3), v: o.v }; }
    return best;
  }
  /** Once everything has stopped: a fire truck, an ambulance, and a tow truck for each car. */
  private rescue() {
    const w = this.wrecks; if (this.sent || this.since < 3 || !w.length || w.some((c) => c.state === 'spinning')) return; this.sent = true;
    const last = w.reduce((a, b) => (this.apart(a.s, b.s) < 0 ? b : a)), step = this.len / GATES; let gate = Math.floor(this.wrap(last.s - 130) / step) * step;
    if (this.ahead(gate, last.s) > step + 131) gate = this.wrap(last.s - 130);
    const side = last.to === APRON ? APRON - 0.5 : WALL + 1.2, add = (job: Job, stop: number, i: number, tows: Car | null) => this.crews.push({ id: `crew${this.n++}`, job, name: NAMES[job], color: '#ffffff', s: this.wrap(gate - i * 13), off: GATE, v: 0, yaw: 0, show: 0, seed: i / 5, state: 'coming', stop: this.wrap(stop), side, home: 0, t: 0, tows });
    let i = 0; const first = w.reduce((a, b) => (this.apart(a.s, b.s) > 0 ? b : a)); // the one farthest along
    for (const c of w.length > 1 && first !== last ? [first, last] : [last]) add('towtruck', c.s + 8, i++, c);
    ESCORT.forEach((job, k) => add(job, last.s - 11 - k * 11, i++, null));
  }
  private crew(c: Crew, dt: number) {
    c.t += dt;
    if (c.state === 'coming') {
      c.show = Math.min(1, c.show + dt * 1.5); const left = this.apart(c.s, c.stop); const want = left <= 0.4 ? 0 : Math.min(OUT, Math.sqrt(2 * 5 * left)); c.v += Math.max(-9 * dt, Math.min(5 * dt, want - c.v)); c.s = this.wrap(c.s + Math.min(c.v * dt, Math.max(0, left)));
      const line = left < 90 ? c.side : 9.5, was = c.off; c.off += Math.max(-4 * dt, Math.min(4 * dt, line - c.off)); c.yaw = c.v > 2 ? Math.atan2(c.off - was, c.v * dt) : 0;
      if (left <= 0.5) { c.v = 0; c.yaw = 0; c.off = c.side; c.state = 'working'; c.t = 0; } return;
    }
    if (c.state === 'working') {
      if (this.crews.some((o) => o.state === 'coming') || c.t < 12) return; const step = this.len / GATES; c.home = this.wrap(Math.ceil((c.s + 60) / step) * step); c.state = 'leaving'; if (c.tows) c.tows.state = 'towed'; return;
    }
    const left = this.ahead(c.s, c.home), done = left < 3 || left > this.len - 30; const front = this.crews.reduce((g, o) => (o !== c && o.state === 'leaving' ? Math.min(g, this.ahead(c.s, o.s)) : g), Infinity);
    const want = done ? 0 : Math.min(HOME, 3 + left * 0.5, front < 18 ? Math.max(0, (front - 11) * 2) : HOME); c.v += Math.max(-8 * dt, Math.min(3 * dt, want - c.v)); if (!done) c.s = this.wrap(c.s + c.v * dt);
    const line = left < 60 || done ? GATE : 9.5, was = c.off; c.off += Math.max(-3 * dt, Math.min(3 * dt, line - c.off)); c.yaw = c.v > 2 ? Math.atan2(c.off - was, c.v * dt) : 0;
    if (c.tows) { c.tows.s = this.wrap(c.s - 7.5); c.tows.off = c.off; c.tows.yaw = c.yaw; c.tows.v = c.v; c.tows.show = c.show; }
    if (done) { c.show = Math.max(0, c.show - dt * 1.2); if (!c.show && c.tows) { Object.assign(c.tows, { state: 'gone', t: 0, show: 0, v: 0 }); } }
  }
}
/** What one of them is doing, for its card. */
export function doing(m: Car | Crew, green: boolean): string {
  if (m.job !== 'racecar') return m.state === 'coming' ? 'On the way to the crash' : m.state === 'working' ? 'At the crash' : m.job === 'towtruck' ? 'Towing the car away' : 'Heading back';
  return ({ racing: green ? 'Racing' : 'Slowed for a crash', spinning: 'Spinning out', wrecked: 'Crashed', towed: 'Being towed away', gone: 'Being repaired', rejoining: 'Back on the track' } as Record<string, string>)[m.state];
}
