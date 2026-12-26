import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CITY } from '../shared/city.ts';
import { toX, toZ } from '../shared/geo.ts';
import { MODELS } from '../web/src/live/models.ts';
import { shuttle, swing, WHAT, type SiteFile } from '../web/src/live/sites.ts';

const read = (p: string) => { const u = new URL(`../cities/${CITY.id}/static${p}`, import.meta.url); return existsSync(u) ? JSON.parse(readFileSync(u, 'utf8')) : null; };
const file: SiteFile | null = CITY.sites ? read(CITY.sites) : null, outline = CITY.outlines?.find((o) => o.id === 'building-sites'), cards = outline ? read(outline.file) : null;

describe('crews and machines at building sites', () => {
  it('drives a machine up and down without a jump, stopping at both ends', () => {
    let last = shuttle(0, 40, [1, 2]), lo = 1, hi = -1; for (let t = 0.1; t < 300; t += 0.1) { const s = shuttle(t, 40, [1, 2]); expect(Math.abs(s - last) * 40).toBeLessThan(0.21); last = s; lo = Math.min(lo, s); hi = Math.max(hi, s); } expect(lo).toBeCloseTo(-0.5, 2); expect(hi).toBeCloseTo(0.5, 2);
  });
  it('swings a digger round to tip and back without a jump', () => {
    let last = swing(0, 0.4), hi = 0; for (let t = 0.1; t < 90; t += 0.1) { const s = swing(t, 0.4); expect(Math.abs(s - last)).toBeLessThan(0.12); last = s; hi = Math.max(hi, s); } expect(hi).toBeGreaterThan(1.5);
  });
  it('gives no machine, person or hut a light of its own', () => {
    for (const k of [...WHAT.filter((k) => k !== 'pickup'), 'digarm']) expect(Math.max(...(MODELS[k].geo.getAttribute('glow').array as Float32Array)), k).toBe(0);
  });
  it('is off unless a city asks for it', () => { if (CITY.id !== 'kansas-city') expect(CITY.sites).toBeUndefined(); });
});

describe.runIf(file && cards)('the building sites of this city', () => {
  type Ring = [number, number][]; const rings = (d: any): Ring[] => d.rings.map((q: number[]) => { let a = q[0], b = q[1]; const out: Ring = [[toX(b / 1e5), toZ(a / 1e5)]]; for (let i = 2; i < q.length; i += 2) { a += q[i]; b += q[i + 1]; out.push([toX(b / 1e5), toZ(a / 1e5)]); } return out; });
  const inside = (rs: Ring[], x: number, z: number) => { let n = false; for (const r of rs) for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > z !== r[j][1] > z && x < ((r[j][0] - r[i][0]) * (z - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) n = !n; return n; };
  const all = () => cards.districts.map((d: any) => ({ d, r: rings(d) }));
  it('stands everything on a real site, with a few machines however large it is', () => {
    const shapes = all(); expect(file!.sites.length).toBeGreaterThan(100);
    for (const [x, z, id, l] of file!.sites) { expect(l.length % 5).toBe(0); expect(l.length / 5).toBeLessThan(id === 1 ? 180 : 50); /* 1 was added by hand, as large as it is */ const own = shapes.filter((s: any) => inside(s.r, x, z)); expect(own.length, `${x},${z}`).toBeGreaterThan(0); for (let i = 0; i < l.length; i += 5) { expect(WHAT[l[i]]).toBeTruthy(); expect(own.some((s: any) => inside(s.r, x + l[i + 1] / 10, z + l[i + 2] / 10)), `${WHAT[l[i]]} at ${x},${z}`).toBe(true); } }
  });
  it('says on every card when the site was last edited, and that what is on it is simulated', () => {
    for (const d of cards.districts) { const rows = Object.fromEntries(d.rows); expect(rows['Site last edited on the map'] ?? rows['Last updated'], d.name).toMatch(/^[A-Z][a-z]+ \d{1,2}, 20\d\d$/); if (rows['Last updated']) expect(rows.From, d.name).toBeTruthy(); expect(rows['To be built']).toBeTruthy(); }
    expect(cards.districts.filter((d: any) => /^Simulated/.test(Object.fromEntries(d.rows)['Crews and machines'] ?? '')).length).toBe(file!.sites.length);
  });
});
