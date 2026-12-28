import { describe, expect, it } from 'vitest';
import { type RouteFile, routeKind, routeName, routeNet, routeRows, shields, shieldText } from '../web/src/live/routes.ts';

/** I 35 and US 69 share a road for a while, then part; a state highway crosses. About 24 km each way. */
const f: RouteFile = { asOf: '2026-12-11', states: { KS: 'Kansas' }, roads: [['I', 35, '', 60.6], ['US', 69, '', 58.4], ['KS', 7, '', 52.1], ['I', 70, 'Alternate', 3.5]], lines: [[[0, 1], [3900000, -9460000, 10000, 0]], [[0], [3910000, -9460000, 10000, 0]], [[1], [3910000, -9460000, 0, 20000]], [[2], [3905000, -9470000, 0, 20000]], [[3], [3905000, -9450000, 100, 0]]] };
const net = routeNet(f, (lon) => (lon + 94.6) * 86500, (lat) => -(lat - 39) * 111000);
describe('numbered highways', () => {
  it('light every stretch of one, those it shares with another too', () => { const lit = (i: number) => net.filter((l) => l.whole!.includes(i)).map((l) => l.id); expect(lit(0)).toEqual([0, 1]); expect(lit(1)).toEqual([0, 2]); });
  it('go by the names people know', () => { expect([0, 1, 2, 3].map((i) => routeName(f, i))).toEqual(['Interstate 35', 'US 69', 'Kansas Highway 7', 'Interstate 70 Alternate']); expect(routeKind(f, 2)).toBe('State highway'); expect([0, 1, 2, 3].map((i) => shieldText(f, i))).toEqual(['35', '69', 'KS 7', '70 Alt']); });
  it('say which others share the road at that spot, and never name themselves', () => { expect(routeRows(f, 0, [0, 1], false)).toContainEqual(['Shares the road here with', 'US 69']); expect(routeRows(f, 0, [0], false).map((r) => r[0])).not.toContain('Shares the road here with'); expect(routeRows(f, 0, [0], true)[0][1]).toBe('About 98 km'); });
  it('have a shield each, however short, with more of them the nearer one is and none of one highway crowded', () => {
    const s = shields(f, net, () => false), of = (i: number) => s.filter((p) => p.open!.road === i); for (const i of [0, 1, 2, 3]) expect(of(i).length, String(i)).toBeGreaterThan(0);
    const seen = (mpp: number) => of(0).filter((p) => p.hi >= mpp).length; expect(seen(200)).toBeGreaterThan(0); expect(seen(15)).toBeGreaterThan(seen(200));
    const l = of(0); for (const a of l) for (const b of l) if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThanOrEqual(999);
  });
});
