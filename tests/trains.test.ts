import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CITY } from '../shared/city.ts';
import { made, Timetable, Track, type TrainFile } from '../web/src/live/trains.ts';
import { MODELS } from '../web/src/live/models.ts';

const path = new URL(`../cities/${CITY.id}/static${CITY.trains ?? '/none'}`, import.meta.url), file: TrainFile | null = CITY.trains && existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null;
describe('a made-up train', () => {
  it('is the same for everyone, and never longer than its place in the timetable allows', () => {
    for (let run = 0; run < 30; run++) for (const most of [900, 1300, 1700]) { const t = made(run, 5, most); expect(t).toEqual(made(run, 5, most)); expect(t.length).toBeLessThanOrEqual(most); expect(t.length).toBeGreaterThan(most * 0.6); expect(t.cars.slice(0, t.engines).every((c) => c.model === 'diesel')).toBe(true); }
  });
  it('has cars that follow one another without overlapping', () => { const { cars } = made(3, 9, 1700); for (let k = 1; k < cars.length; k++) expect(cars[k].back - cars[k - 1].back).toBeGreaterThan((MODELS[cars[k].model].len + MODELS[cars[k - 1].model].len) / 2); });
});
describe('the timetable', () => {
  it('is where the clock says: the same place again a period later, and rolling off the end of the line', () => {
    const f: TrainFile = { asOf: '2026-12-20', period: 600, lines: [[39000000, -94500000, 30, 0, 100000, 0, 30, 800]], runs: [[0, 100, 900]] }, T = new Timetable(f), a = T.out(6000 + 100 + 400), b = T.out(6600 + 100 + 400);
    expect(a.map((r) => r.head)).toEqual(b.map((r) => r.head)); expect(a[0].id).not.toBe(b[0].id); expect(a[0].head).toBeCloseTo(new Track(f.lines[0]).len / 2, 3);
  });
});
describe.runIf(file)('the trains of this city', () => {
  it('never touch: no two are at one place on the same level at any time of the timetable', () => {
    const T = new Timetable(file!), hits: string[] = []; let most = 0;
    for (let now = 0; now < file!.period; now += 30) {
      const cell = new Map<string, [string, number, number]>(), out = T.out(1.8e9 + now); most = Math.max(most, out.length);
      for (const r of out) { const tr = T.tracks[r.line]; for (let s = r.head; s > Math.max(0, r.head - r.train.length); s -= 6) { if (s > tr.len) continue; const [x, z] = tr.at(s); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const o = cell.get(`${Math.floor(x / 8) + i},${Math.floor(z / 8) + j}`); if (o && o[0] !== r.id && Math.hypot(o[1] - x, o[2] - z) < 3) hits.push(`${now} ${o[0]} ${r.id} ${Math.round(x)},${Math.round(z)}`); } cell.set(`${Math.floor(x / 8)},${Math.floor(z / 8)}`, [r.id, x, z]); } }
    }
    const places = [...new Set(hits.map((h) => h.split(' ')[3].split(',').map((v) => Math.round(Number(v) / 100)).join()))]; expect(places, `${hits.length} meetings, such as ${hits.slice(0, 6).join(' | ')}`).toEqual([]); expect(most).toBeGreaterThan(20);
  }, 60000);
  it('know when they come to a road, in order and before the line ends, so that the horn is not lost when the timetable is made again', () => { if (CITY.id !== 'kansas-city') return; expect(file!.horns).toHaveLength(file!.lines.length); const T = new Timetable(file!); file!.horns!.forEach((h, k) => { expect(h.length).toBeGreaterThan(5); h.forEach((s, i) => { expect(s).toBeGreaterThan(i ? h[i - 1] : -1); expect(s).toBeLessThanOrEqual(T.tracks[k].time); }); }); });
  it('run at the speed of trains, on track that does not jump', () => { const T = new Timetable(file!); for (const tr of T.tracks) for (let i = 1; i < tr.n; i++) { const d = tr.s[i] - tr.s[i - 1]; expect(d).toBeLessThan(400); if (d > 20) expect(d / Math.max(0.1, tr.t[i] - tr.t[i - 1])).toBeLessThan(26); } });
});
