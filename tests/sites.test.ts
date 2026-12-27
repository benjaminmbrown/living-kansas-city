import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CITY } from '../shared/city.ts';
import { toX, toZ } from '../shared/geo.ts';
import { MODELS } from '../web/src/live/models.ts';
import { inSnow } from '../web/src/live/cars.ts';
import { lap, schoolRun, shuttle, slew, swing, WHAT, type SiteFile } from '../web/src/live/sites.ts';

const read = (p: string) => { const u = new URL(`../cities/${CITY.id}/static${p}`, import.meta.url); return existsSync(u) ? JSON.parse(readFileSync(u, 'utf8')) : null; };
const file: SiteFile | null = CITY.sites ? read(CITY.sites) : null, outline = CITY.outlines?.find((o) => o.id === 'building-sites'), cards = outline ? read(outline.file) : null;

describe('crews and machines at building sites', () => {
  it('drives a machine up and down without a jump, stopping at both ends', () => {
    let last = shuttle(0, 40, [1, 2]), lo = 1, hi = -1; for (let t = 0.1; t < 300; t += 0.1) { const s = shuttle(t, 40, [1, 2]); expect(Math.abs(s - last) * 40).toBeLessThan(0.21); last = s; lo = Math.min(lo, s); hi = Math.max(hi, s); } expect(lo).toBeCloseTo(-0.5, 2); expect(hi).toBeCloseTo(0.5, 2);
  });
  it('swings a digger round to tip and back without a jump', () => {
    let last = swing(0, 0.4), hi = 0; for (let t = 0.1; t < 90; t += 0.1) { const s = swing(t, 0.4); expect(Math.abs(s - last)).toBeLessThan(0.12); last = s; hi = Math.max(hi, s); } expect(hi).toBeGreaterThan(1.5);
  });
  it('drives a round without a jump, the cart behind where the tug was', () => {
    const [L, r] = [60, 4.5]; let [a, b, h] = lap(0, L, r); const start = [a, b]; for (let s = 0.1; s < 2 * (L + Math.PI * r); s += 0.1) { const [x, y, t] = lap(s, L, r); expect(Math.hypot(x - a, y - b)).toBeLessThan(0.11); expect(Math.hypot(x - a - Math.cos(t) * 0.1, y - b - Math.sin(t) * 0.1)).toBeLessThan(0.01); expect(Math.abs(Math.sin((t - h) / 2))).toBeLessThan(0.02); [a, b, h] = [x, y, t]; }
    expect(Math.hypot(a - start[0], b - start[1])).toBeLessThan(0.2);
  });
  it.runIf(CITY.tz === 'America/Chicago')('brings the school buses on school mornings and afternoons only', () => {
    const at = (s: string) => schoolRun(Date.parse(s)); expect(at('2026-10-14T07:30:00-05:00')).toBe(true); expect(at('2026-10-14T15:00:00-05:00')).toBe(true); expect(at('2026-12-02T07:30:00-06:00')).toBe(true);
    for (const s of ['2026-10-14T11:00:00-05:00', '2026-10-14T03:00:00-05:00', '2026-10-17T07:30:00-05:00', '2026-07-15T07:30:00-05:00', '2026-12-28T07:30:00-06:00']) expect(at(s), s).toBe(false);
  });
  it('turns a crane slowly and without a jump', () => { let last = slew(0, 0.4), hi = 0; for (let t = 0.1; t < 300; t += 0.1) { const s = slew(t, 0.4); expect(Math.abs(s - last)).toBeLessThan(0.02); last = s; hi = Math.max(hi, s); } expect(hi).toBeGreaterThan(1); });
  it('sends the plows out in snow, in place of trucks and never of family cars', () => { expect(inSnow('dump', 1, 0.9)).toBe('plowing'); expect(inSnow('sedan', 1, 0)).toBe('sedan'); expect(inSnow('pickup', 1, 0.01)).toBe('plowing'); expect(inSnow('pickup', 1, 0.9)).toBe('pickup'); });
  it('gives no machine, person or hut a light of its own', () => {
    for (const k of [...WHAT, 'cranetop'].filter((k) => !['pickup', 'van', 'regionalparked', 'narrowparked'].includes(k)).concat('digarm')) expect(Math.max(...(MODELS[k].geo.getAttribute('glow').array as Float32Array)), k).toBe(0);
  });
  it('is off unless a city asks for it', () => { if (CITY.id !== 'kansas-city') expect(CITY.sites).toBeUndefined(); });
});

describe.runIf(file && cards)('the building sites of this city', () => {
  type Ring = [number, number][]; const rings = (d: any): Ring[] => d.rings.map((q: number[]) => { let a = q[0], b = q[1]; const out: Ring = [[toX(b / 1e5), toZ(a / 1e5)]]; for (let i = 2; i < q.length; i += 2) { a += q[i]; b += q[i + 1]; out.push([toX(b / 1e5), toZ(a / 1e5)]); } return out; });
  const inside = (rs: Ring[], x: number, z: number) => { let n = false; for (const r of rs) for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > z !== r[j][1] > z && x < ((r[j][0] - r[i][0]) * (z - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) n = !n; return n; };
  const all = () => cards.districts.map((d: any) => ({ d, r: rings(d) }));
  it('stands everything on a real site, with a few machines however large it is', () => {
    const shapes = all(); expect(file!.sites.length).toBeGreaterThan(100);
    for (const [x, z, id, l] of file!.sites) { expect(l.length % 5).toBe(0); expect(l.length / 5).toBeLessThan(id === 1 ? 180 : 56); /* 1 was added by hand, as large as it is */ const own = shapes.filter((s: any) => inside(s.r, x, z)); expect(own.length, `${x},${z}`).toBeGreaterThan(0); for (let i = 0; i < l.length; i += 5) { expect(WHAT[l[i]]).toBeTruthy(); expect(own.some((s: any) => inside(s.r, x + l[i + 1] / 10, z + l[i + 2] / 10)), `${WHAT[l[i]]} at ${x},${z}`).toBe(true); } }
  });
  it('says on every card when the site was last edited, and that what is on it is simulated', () => {
    for (const d of cards.districts) { const rows = Object.fromEntries(d.rows); expect(rows['Site last edited on the map'] ?? rows['Last updated'], d.name).toMatch(/^[A-Z][a-z]+ \d{1,2}, 20\d\d$/); if (rows['Last updated']) expect(rows.From, d.name).toBeTruthy(); expect(rows['To be built']).toBeTruthy(); }
    expect(cards.districts.filter((d: any) => /^Simulated/.test(Object.fromEntries(d.rows)['Crews and machines'] ?? '')).length).toBe(file!.sites.length);
  });
});

const fleet: SiteFile | null = CITY.fleets ? read(CITY.fleets) : null;
describe.runIf(fleet)('the service vehicles of this city', () => {
  it('stand clear of one another, with some of every kind', () => {
    const seen = new Set<string>(), at = new Map<string, [number, number][]>(); let close = 0;
    for (const [x, z, , l] of fleet!.sites) for (let i = 0; i < l.length; i += 5) { const k = WHAT[l[i]]; expect(k).toBeTruthy(); seen.add(k); if (k === 'worker') continue; const a = x + l[i + 1] / 10, b = z + l[i + 2] / 10, q = `${Math.floor(a / 40)},${Math.floor(b / 40)}`, o = at.get(q) ?? []; for (const [c, d] of o) if (Math.hypot(a - c, b - d) < 1.4) close++; o.push([a, b]); at.set(q, o); }
    expect(close).toBe(0); for (const k of ['policecar', 'engineparked', 'ladder', 'ambulanceparked', 'bucket', 'watertruck', 'plow', 'sweeper', 'rubbish', 'schoolbus', 'mower', 'golfcart', 'railtruck', 'busparked']) expect(seen.has(k), k).toBe(true);
  });
});
const ramps: SiteFile | null = CITY.airports ? read(CITY.airports) : null;
describe.runIf(ramps)('the airports of this city', () => {
  it('keep parked planes clear of one another, and say on the card that they are simulated', () => {
    const wide: Record<string, number> = { gaparked: 8, bizparked: 17, regionalparked: 24, narrowparked: 30, wideparked: 50 }, all = ramps!.sites.flatMap(([x, z, , l]) => { const out: [string, number, number][] = []; for (let i = 0; i < l.length; i += 5) out.push([WHAT[l[i]], x + l[i + 1] / 10, z + l[i + 2] / 10]); return out; }).filter(([k]) => k in wide);
    expect(all.length).toBeGreaterThan(100); for (const [i, [k, x, z]] of all.entries()) for (const [q, a, b] of all.slice(i + 1)) if (Math.min(wide[k], wide[q]) > 20) expect(Math.hypot(x - a, z - b)).toBeGreaterThan(20); else expect(Math.hypot(x - a, z - b)).toBeGreaterThan(7);
    const cards = read(CITY.outlines!.find((o) => o.id === 'airfields')!.file); for (const d of cards.districts) { const rows = Object.fromEntries(d.rows); expect(rows['Last updated'], d.name).toMatch(/20\d\d$/); } expect(cards.districts.some((d: any) => /^Simulated/.test(Object.fromEntries(d.rows)['Parked planes and crews'] ?? ''))).toBe(true);
  });
});
