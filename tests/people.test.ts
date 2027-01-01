import { readFileSync, existsSync } from 'node:fs';
import * as THREE from 'three';
import { crewing, crowded, cycling, PARK, pass as passed, resting, swinging, TOWN } from '../web/src/live/people.ts';
import { describe, expect, it } from 'vitest';
import { along, calling, hop, mowing, type Now, outside, People, playing, SCHOOL, SHOP, sporting, strolling, trading, visit, WORSHIP, type PeopleFile } from '../web/src/live/people.ts';
import { CITY } from '../shared/city.ts';

const noon: Now = { hour: 11, day: 6, month: 7, date: 15, light: true, temp: 24, rain: 0, snow: 0 };
describe('a market', () => {
  it('is held on weekend mornings only, with fewer tables in winter', () => { expect(trading(noon)).toBeGreaterThan(0.8); expect(trading({ ...noon, day: 3 })).toBe(0); expect(trading({ ...noon, hour: 20 })).toBe(0); expect(trading({ ...noon, hour: 3 })).toBe(0); expect(trading({ ...noon, month: 1, temp: 2 })).toBeLessThan(trading(noon)); });
  it('has no cars where its tables stand while it is held, and leaves the rest of the lot alone', () => { const p = new People({ scene: new THREE.Scene(), casters: [] } as any, () => true, () => 0, () => noon, { play: () => false, pitch: () => false }); p.market([[1000, -2000, 90]]); expect(p.trades(101, -201, noon)).toBe(true); expect(p.trades(101, -201, { ...noon, day: 2 })).toBe(false); expect(p.trades(112, -201, noon)).toBe(false); });
});
describe('who is out', () => {
  it('nobody plays, walks for fun or mows in the dark, and hardly anyone in rain or deep cold', () => {
    for (const f of [outside, strolling, playing, mowing]) expect(f({ ...noon, light: false })).toBe(0);
    expect(strolling({ ...noon, rain: 0.5 })).toBeLessThan(strolling(noon) * 0.1); expect(playing({ ...noon, temp: -15, month: 1 })).toBeLessThan(0.1); expect(mowing({ ...noon, rain: 0.2 })).toBe(0);
  });
  it('churches fill on Sunday morning, schools when lessons start and end, and not in the holidays', () => {
    expect(calling(WORSHIP, { ...noon, day: 0 })).toBe(1); expect(calling(WORSHIP, { ...noon, day: 2 })).toBeLessThan(0.1);
    const s = { ...noon, day: 2, month: 10, hour: 15.3 }; expect(calling(SCHOOL, s)).toBe(1); expect(calling(SCHOOL, { ...s, hour: 12 })).toBeLessThan(0.2); expect(calling(SCHOOL, { ...s, month: 7 })).toBeLessThan(0.1); expect(calling(SCHOOL, { ...s, day: 6 })).toBeLessThan(0.1); /* the Monday after Christmas */ expect(calling(SCHOOL, { ...s, day: 1, month: 12, date: 28 })).toBeLessThan(0.1);
  });
  it('nobody comes to a shop or a church in the middle of the night', () => { for (let k = 0; k < 5; k++) for (let day = 0; day < 7; day++) expect(calling(k, { ...noon, day, hour: 3 })).toBe(0); });
  it('grass is mowed from April to October, football is for autumn', () => { expect(mowing({ ...noon, month: 1 })).toBe(0); expect(mowing(noon)).toBeGreaterThan(0.3); expect(sporting(2, noon)).toBe(0); expect(sporting(2, { ...noon, month: 10, temp: 15 })).toBeGreaterThan(0.2); });
  it('during lessons a playground is quieter than after them', () => { const s = { ...noon, day: 2, month: 10, temp: 18 }; expect(playing({ ...s, hour: 9.8 })).toBeLessThan(playing({ ...s, hour: 16 }) / 2); });
});
describe('how they move', () => {
  it('walks to the end and back without a jump', () => { let was = along(0, 50, 1.3)[0]; for (let t = 0.1; t < 200; t += 0.1) { const s = along(t, 50, 1.3)[0]; expect(Math.abs(s - was)).toBeLessThan(0.14); expect(s).toBeLessThanOrEqual(50); was = s; } });
  it('a runner arrives where the next stretch begins', () => { let was = hop(0, 0.3, 7, 5, 2, 3); for (let t = 0.05; t < 300; t += 0.05) { const now = hop(t, 0.3, 7, 5, 2, 3); if (now[2] < was[2]) { expect(now[0]).toBe(was[1]); expect(was[2]).toBeGreaterThan(0.95); } was = now; } });
  it('a visitor walks to the door, is inside, and walks back to the car', () => { expect(visit(0, 20, 60)).toEqual([0, false]); expect(visit(19.9, 20, 60)![0]).toBeCloseTo(1, 1); expect(visit(50, 20, 60)).toBeNull(); expect(visit(81, 20, 60)).toEqual([0.95, true]); expect(visit(101, 20, 60)).toBeNull(); });
});
describe('on the map', () => {
  const world = async (n: Now, f: PeopleFile, t = 1e6) => { const en: any = { scene: new THREE.Scene(), casters: [], mpp: 0.1, city: { heightData: true, height: () => 5, more: 1 }, rig: { pose: { x: 0, z: 0, dist: 100 } } }; const p = new People(en, () => true, () => t * 1000, () => n, { play: () => true, pitch: () => true }); await p.load(f); p.update(); return p; };
  const f: PeopleFile = { asOf: '', walks: Array.from({ length: 30 }, (_, i) => [-900, i * 10, 1800, 0]), doors: [], lots: [], lawns: [] };
  it('draws walkers by day and none at night', async () => { expect((await world(noon, f)).count).toBeGreaterThan(8); expect((await world({ ...noon, light: false }, f)).count).toBe(0); });
  it('gives those near the camera knees and elbows, and those far off the simple figure in the same step', async () => {
    const at = async (y: number) => { const p = (await world(noon, f)), en = (p as any).en; en.mpp = 0.0006 * y; en.rig.pose.dist = y; en.rig.cam = { position: new THREE.Vector3(0, y, 0) }; const parts: string[] = [], put = (p as any).put.bind(p); (p as any).put = (k: string, ...r: any[]) => { parts.push(k); put(k, ...r); }; p.update(); return parts; };
    const near = (await at(25)), far = (await at(140)); expect(near).toContain('shin'); expect(near).toContain('fore'); expect(far).toContain('leg'); expect(far).not.toContain('shin');
  });
  it('never draws more than it may', async () => { expect((await world(noon, { ...f, walks: Array.from({ length: 2000 }, (_, i) => [-900, i % 300, 1800, 0]) })).count).toBeLessThanOrEqual(260); });
  it('shoppers stay on the way between the lot and the door', async () => { const g = { asOf: '', walks: [], lots: [], lawns: [], doors: [[SHOP, 0, 0, ...Array.from({ length: 24 }, (_, i) => (i % 2 ? 300 : i * 10 - 120))]] }; let seen = 0; for (let t = 0; t < 300; t += 10) seen += (await world({ ...noon, hour: 14 }, g, t)).count; expect(seen).toBeGreaterThan(10); });
});
const file = new URL(`../cities/${CITY.id}/static${CITY.people}`, import.meta.url);
describe.runIf(CITY.people && existsSync(file))('the file of the city', () => {
  const f: PeopleFile = CITY.people ? JSON.parse(readFileSync(file, 'utf8')) : { asOf: '', walks: [], doors: [], lots: [], lawns: [] };
  it('holds places and nothing about anybody', () => { expect(Object.keys(f).sort()).toEqual(['asOf', 'busy', 'crews', 'doors', 'lawns', 'lots', 'rides', 'walks']); expect(f.rides).toBeGreaterThan(100); expect(f.rides).toBeLessThan(f.walks.length); for (const l of [f.walks, f.doors, f.lots, f.lawns]) expect(l.flat().every((v) => Number.isInteger(v))).toBe(true); });
  it('every door has a lot within a walk', () => { expect(f.doors.length).toBeGreaterThan(100); for (const d of f.doors) { expect(d.length).toBeGreaterThanOrEqual(7); for (let i = 3; i < d.length; i += 2) expect(Math.hypot(d[i], d[i + 1])).toBeLessThan(1101); } });
});
describe('swings and balls', () => {
  it('has people on benches by day in fair weather, at picnic tables mostly around noon, and nobody at night or in the rain', () => {
    const n = { hour: 12.5, day: 3, month: 6, date: 10, light: true, temp: 22, rain: 0, snow: 0 }; expect(resting(n, true)).toBeGreaterThan(resting({ ...n, hour: 16 }, true) * 1.5); expect(resting(n, false)).toBeGreaterThan(0.05); for (const t of [true, false]) { expect(resting({ ...n, light: false, hour: 23 }, t)).toBe(0); expect(resting({ ...n, rain: 0.5 }, t)).toBeLessThan(0.05); expect(resting({ ...n, day: 6 }, t)).toBeLessThan(0.75); }
  });
  it('a swing starts and ends at rest, and hangs still without a child', () => { let riding = 0, was: number | null = null; for (let t = 0; t < 4000; t += 0.05) { const a = swinging(t, 0.37, 0.5); if (a !== null) { riding++; expect(Math.abs(a)).toBeLessThan(0.71); } expect(Math.abs((a ?? 0) - (was ?? 0))).toBeLessThan(0.1); was = a; } expect(riding).toBeGreaterThan(8000); expect(riding).toBeLessThan(72000); expect(swinging(10, 0.37, 0)).toBeNull(); });
  it('over a net the ball always goes to the other side, and whoever got it sends it on', () => { let last: number | null = null; for (let t = 0; t < 200; t += 0.1) { const [i, j, k] = passed(t, 5, 6, 0, 1.5, true); expect(i % 2).not.toBe(j % 2); expect(k).toBeGreaterThanOrEqual(0); expect(k).toBeLessThanOrEqual(1); if (last !== null && k < 0.05) expect(i).toBe(last); if (k > 0.94) last = j; } });
});
describe('busy places', () => {
  const n = { hour: 12.5, day: 3, month: 7, date: 15, light: true, temp: 24, rain: 0, snow: 0 };
  it('town is fullest at noon and in the evening, lives on after dark, and is empty late at night', () => { expect(crowded(TOWN, n)).toBeGreaterThan(0.9); expect(crowded(TOWN, { ...n, hour: 9.5 })).toBeLessThan(0.5); expect(crowded(TOWN, { ...n, hour: 20, light: false, day: 6 })).toBeGreaterThan(0.9); expect(crowded(TOWN, { ...n, hour: 3.5, light: false })).toBe(0); expect(crowded(TOWN, { ...n, temp: -10 })).toBeLessThan(0.4); });
  it('parks one pays to enter have their crowds by day in the warm months only', () => { expect(crowded(PARK, { ...n, day: 6, hour: 14 })).toBe(1); expect(crowded(PARK, { ...n, hour: 23 })).toBe(0); expect(crowded(PARK, { ...n, month: 12 })).toBeLessThan(0.1); });
});
it('cyclists are out by day on dry ground, and few of them in the cold', () => { const n = { hour: 14, day: 6, month: 7, date: 15, light: true, temp: 24, rain: 0, snow: 0 }; expect(cycling(n)).toBeGreaterThan(0.5); expect(cycling({ ...n, light: false })).toBe(0); expect(cycling({ ...n, rain: 0.2 })).toBe(0); expect(cycling({ ...n, temp: -5 })).toBe(0); expect(cycling({ ...n, temp: 4 })).toBeLessThan(cycling(n) / 2); });
it('crews keep the grounds on dry working days while grass grows', () => { const n = { hour: 10, day: 2, month: 7, date: 15, light: true, temp: 24, rain: 0, snow: 0 }; expect(crewing(n)).toBeGreaterThan(0.3); expect(crewing({ ...n, day: 0 })).toBeLessThan(0.1); expect(crewing({ ...n, hour: 20 })).toBe(0); expect(crewing({ ...n, rain: 0.2 })).toBe(0); expect(crewing({ ...n, month: 1 })).toBe(0); });
