import { describe, expect, it } from 'vitest';
import { COLOR, load, toEntity } from '../adapters/culture/trails.ts';

const d = load(), by = Object.fromEntries(d.trails.map((t) => [t.name, t]));
const m = (a: number[], b: number[]) => Math.hypot((a[0] - b[0]) * 111200, (a[1] - b[1]) * 86600);

describe('kc-trails', () => {
  it('gives each trail the rating on the trail builder\'s map, since a wrong one sends a beginner down an expert line', () => {
    const want = { "UPnAT'EM": 'Easy', 'Truffle Shuffle': 'Challenging', 'Jack Burton': 'Difficult', Senderella: 'Very difficult', Wagon: 'Very difficult', 'River Trail': 'Easy' };
    for (const [n, r] of Object.entries(want)) { expect(by[n].rating, n).toBe(r); expect(toEntity(by[n], d.asOf)!.props.color).toBe(COLOR[r]); }
  });
  it('keeps hikers off the downhill trails and says which run one way', () => {
    for (const n of ['Truffle Shuffle', 'Jack Burton']) expect(toEntity(by[n], d.asOf)!.props).toMatchObject({ openTo: 'Bicycles only', direction: 'One way, downhill' });
    expect(toEntity(by["UPnAT'EM"], d.asOf)!.props.openTo).toBe('Bicycles and hikers'); expect(toEntity(by["UPnAT'EM"], d.asOf)!.props.direction).toBeUndefined();
  });
  it('joins up: every downhill trail touches another trail of the system, and thinning kept the length', () => {
    const lines = d.trails.filter((t) => t.path);
    for (const t of lines.filter((x) => x.system === 'Martin City Downhill')) for (const end of [t.path![0], t.path!.at(-1)!]) if (!t.name.startsWith('River')) expect(Math.min(...lines.filter((o) => o !== t).flatMap((o) => o.path!.map((p) => m(p, end)))), t.name).toBeLessThan(40);
    for (const t of lines) { const L = t.path!.reduce((s, p, i) => (i ? s + m(t.path![i - 1], p) : 0), 0); expect(Math.abs(L / t.metres! - 1), t.name).toBeLessThan(0.06); }
  });
  it('never claims a trail is open, and links the status page', () => {
    for (const t of d.trails) { const p = toEntity(t, d.asOf)!.props as any; expect(p.url).toMatch(/^https:/); expect(JSON.stringify({ ...p, path: 0, openTo: 0 })).not.toMatch(/\bopen\b(?!StreetMap)/i); }
    expect(toEntity(by['Parking for the Martin City trails'], d.asOf)!.props.beforeYouRide).toMatch(/No parking on Holmes/);
  });
  it('leaves out a trail that is off the map', () => { expect(toEntity({ id: 'x', name: 'Far', system: '', url: 'https://example.test', path: [[45, -93], [45.1, -93]] }, d.asOf)).toBeNull(); });
});
