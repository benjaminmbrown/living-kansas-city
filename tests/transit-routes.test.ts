import { describe, expect, it, vi } from 'vitest';

/**
 * Kansas City's feed carries buses parked at the garage (no route) and a streetcar whose route the agency's GTFS leaves out.
 * Shown as they come, the map would fill a garage with buses in service and draw the streetcar as a bus called "601".
 */
const str = (n: number, s: string | Buffer) => { const b = Buffer.from(s); return Buffer.concat([Buffer.from([(n << 3) | 2, b.length]), b]); };
const f32 = (n: number, v: number) => { const b = Buffer.alloc(5); b[0] = (n << 3) | 5; b.writeFloatLE(v, 1); return b; };
const car = (id: string, route: string | null, lat: number, lon: number) =>
  str(2, Buffer.concat([str(1, id), str(4, Buffer.concat([...(route ? [str(1, str(5, route))] : []), str(2, Buffer.concat([f32(1, lat), f32(2, lon)])), str(8, str(1, id))]))]));

async function shown(extra: object) {
  vi.resetModules();
  let at = { lat: 0, lon: 0 };
  vi.doMock('../shared/city.ts', async (orig) => { const m = await orig<typeof import('../shared/city.ts')>(); at = m.CITY.center; return { ...m, CITY: { ...m.CITY, transit: [{ id: 'kc', name: 'RideKC', vehicles: 'https://example.test/vp', ...extra }] } }; });
  const [a] = (await import('../server/src/adapters/transit/gtfs-rt.ts')).default; let out: any[] = [];
  const feed = Buffer.concat([car('805', '601', at.lat, at.lon), car('231', '229', at.lat, at.lon), car('900', null, at.lat, at.lon)]);
  await a.poll!({ secret: () => undefined, buffer: async () => feed, setEntities: (l: any[]) => { out = l; } } as any);
  return Object.fromEntries(out.map((e) => [e.id.split(':')[1], e]));
}

describe('transit routes', () => {
  it('names and draws a route the GTFS leaves out from city.json', async () => {
    const v = await shown({ routes: { 601: { name: 'KC Streetcar', type: 0 } } });
    expect(v['805']).toMatchObject({ kind: 'lightrail', label: 'KC Streetcar' }); expect(v['805'].props.route).toBe('601');
    expect(v['231']).toMatchObject({ kind: 'bus', label: '229' });
  });
  it('leaves out vehicles with no route only when the city asks for that', async () => {
    expect(Object.keys(await shown({ inService: true })).sort()).toEqual(['231', '805']);
    expect(Object.keys(await shown({})).sort()).toEqual(['231', '805', '900']);
  });
});
