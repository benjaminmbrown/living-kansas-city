import { describe, expect, it } from 'vitest';
import { doing, GATE, Race } from '../web/src/live/race.ts';

/** The same "random" numbers every time, so a failure can be run again. */
const seeded = (n: number) => () => { n = (n * 1664525 + 1013904223) >>> 0; return n / 4294967296; };
const LEN = 2400, DT = 1 / 30;
const run = (r: Race, secs: number, each?: (t: number) => void) => { for (let t = 0; t < secs; t += DT) { r.step(DT); each?.(t); } };

describe('the made-up race', () => {
  it('laps at racing speed the way the track runs, and cars do pass each other', () => {
    const r = new Race(LEN, 26, seeded(1)); r.next = Infinity; const gone = new Map(r.cars.map((c) => [c.id, 0])), was = new Map(r.cars.map((c) => [c.id, c.s])), start = r.cars.map((c) => c.id);
    run(r, 120, () => { for (const c of r.cars) { const d = r.apart(was.get(c.id)!, c.s); expect(d).toBeGreaterThanOrEqual(0); gone.set(c.id, gone.get(c.id)! + d); was.set(c.id, c.s); } });
    for (const d of gone.values()) { expect(d / 120).toBeGreaterThan(62); expect(d / 120).toBeLessThan(82); }
    expect(start.map((id, i) => [id, gone.get(id)! - i * 21] as const).sort((a, b) => b[1] - a[1]).map((x) => x[0])).not.toEqual(start);
  });
  it('keeps cars out of each other while racing', () => {
    let worst = 0, n = 0; for (const seed of [2, 3, 4]) { const r = new Race(LEN, 26, seeded(seed)); r.next = Infinity; run(r, 90, () => { for (const a of r.cars) for (const b of r.cars) if (a.id < b.id) { n++; if (Math.abs(r.apart(a.s, b.s)) < 4.5 && Math.abs(a.off - b.off) < 1.6) worst++; } }); }
    expect(worst / n).toBeLessThan(0.0005);
  });
  it('clears every crash: crews reach it, the wreck is towed off, racing resumes and every car comes back', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const r = new Race(LEN, 26, seeded(seed)); run(r, 20); r.crash(); const hit = r.wrecks.map((c) => c.id), seen = new Set<string>(); expect(r.green).toBe(false); expect(hit.length).toBeGreaterThan(0); r.next = Infinity; let back = 0, far = 0;
      run(r, 170, (t) => { for (const c of r.crews) if (c.state === 'working') { seen.add(c.job); far = Math.max(far, Math.min(...hit.map((id) => Math.abs(r.apart(r.find(id)!.s, c.s))))); } if (r.green && !back) back = t; if (r.green) r.next = Infinity; });
      expect(far, `seed ${seed}: crews stop by the wreck`).toBeLessThan(40); expect([...seen].sort(), `seed ${seed}`).toEqual(['ambulance', 'firetruck', 'towtruck']); expect(back, `seed ${seed}: green again`).toBeGreaterThan(20); expect(back, `seed ${seed}`).toBeLessThan(110);
      expect(r.crews).toEqual([]); expect(r.cars.filter((c) => c.state !== 'racing').map((c) => `${seed} ${c.id} ${c.state}`)).toEqual([]);
    }
  });
  it('slows the others down behind a crash, and nobody is left parked on the track', () => {
    const r = new Race(LEN, 26, seeded(9)); run(r, 10); r.crash(); run(r, 15); const up = r.cars.filter((c) => c.state === 'racing'); expect(up.length).toBeGreaterThan(20); for (const c of up) expect(c.v).toBeLessThan(45);
    let stuck = 0; run(r, 15, () => { if (up.every((c) => c.v < 1)) stuck += DT; }); expect(stuck).toBeLessThan(2);
  });
  it('crashes only now and then', () => {
    const r = new Race(LEN, 26, seeded(5)); run(r, 1800); expect(r.crashes).toBeGreaterThan(5); expect(r.crashes).toBeLessThan(18);
  });
  it('says what each is doing in plain words, never blank', () => {
    const r = new Race(LEN, 26, seeded(7)); const bad = new Set<string>(), said = new Set<string>(); run(r, 600, () => { for (const m of r.all) { const d = doing(m, r.green); said.add(d); if (!d || m.off > GATE + 0.01 || !Number.isFinite(m.s + m.off + m.yaw + m.v)) bad.add(`${m.id} ${m.state} ${d}`); } }); expect([...bad]).toEqual([]); expect(said).toContain('Racing'); expect(said).toContain('At the crash'); expect(said).toContain('Being towed away');
  });
});
