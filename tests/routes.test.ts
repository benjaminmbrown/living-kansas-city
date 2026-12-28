import { describe, expect, it } from 'vitest';
import { findRoutes, type RouteFile, routeKind, routeName, routeNet, routeRows, shields, shieldText } from '../web/src/live/routes.ts';

/** I 35 and US 69 share a road for a while, then part; a state highway crosses. About 24 km each way. */
const f: RouteFile = { asOf: '2026-12-11', states: { KS: 'Kansas' }, roads: [['I', 35, '', 60.6], ['US', 69, '', 58.4], ['KS', 7, '', 52.1], ['I', 70, 'Alternate', 3.5]], lines: [[[0, 1], [3900000, -9460000, 10000, 0]], [[0], [3910000, -9460000, 10000, 0]], [[1], [3910000, -9460000, 0, 20000]], [[2], [3905000, -9470000, 0, 20000]], [[3], [3905000, -9450000, 100, 0]]] };
const net = routeNet(f, (lon) => (lon + 94.6) * 86500, (lat) => -(lat - 39) * 111000);
describe('numbered highways', () => {
  it('light every stretch of one, those it shares with another too', () => { const lit = (i: number) => net.filter((l) => l.whole!.includes(i)).map((l) => l.id); expect(lit(0)).toEqual([0, 1]); expect(lit(1)).toEqual([0, 2]); });
  it('go by the names people know', () => { expect([0, 1, 2, 3].map((i) => routeName(f, i))).toEqual(['Interstate 35', 'US 69', 'Kansas Highway 7', 'Interstate 70 Alternate']); expect(routeKind(f, 2)).toBe('State highway'); expect([0, 1, 2, 3].map((i) => shieldText(f, i))).toEqual(['35', '69', 'KS 7', '70 Alt']); });
  it('say which others share the road at that spot, and never name themselves', () => { expect(routeRows(f, 0, [0, 1], false)).toContainEqual(['Shares the road here with', 'US 69']); expect(routeRows(f, 0, [0], false).map((r) => r[0])).not.toContain('Shares the road here with'); expect(routeRows(f, 0, [0], true)[0][1]).toBe('About 98 km'); });
  it('are found however they are typed, and only the one that was meant', () => {
    const best = (t: string) => { const l = findRoutes(f, t).sort((a, b) => b[1] - a[1]); return l.length ? routeName(f, l[0][0]) : null; };
    for (const t of ['i-35', 'I 35', 'i35', 'Interstate 35', 'highway 35', '35']) expect(best(t), t).toBe('Interstate 35'); for (const t of ['us 69', 'U.S. 69', 'us-69', 'Hwy 69']) expect(best(t), t).toBe('US 69'); for (const t of ['k-7', 'K7', 'ks 7', 'kansas highway 7', 'state route 7']) expect(best(t), t).toBe('Kansas Highway 7'); expect(best('i-70 alt')).toBe('Interstate 70 Alternate');
    for (const t of ['us 35', 'i 69', '135th street', '69th st', 'mo 7', 'bus 35', '3', '']) expect(best(t), t).toBeNull(); expect(best('i-3')).toBe('Interstate 35');
  });
  it('count for less by the number alone, which may be a bus', () => { expect(findRoutes(f, '35')[0][1]).toBeLessThan(5); expect(findRoutes(f, 'i-35')[0][1]).toBeGreaterThan(5); });
  it('have a shield each, however short, with more of them the nearer one is and none of one highway crowded', () => {
    const s = shields(f, net, () => false), of = (i: number) => s.filter((p) => p.open!.road === i); for (const i of [0, 1, 2, 3]) expect(of(i).length, String(i)).toBeGreaterThan(0);
    const seen = (mpp: number) => of(0).filter((p) => p.hi >= mpp).length; expect(seen(200)).toBeGreaterThan(0); expect(seen(15)).toBeGreaterThan(seen(200));
    const l = of(0); for (const a of l) for (const b of l) if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThanOrEqual(999);
  });
});
