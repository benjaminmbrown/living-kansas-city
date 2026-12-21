import { describe, expect, it, vi } from 'vitest';

/**
 * A GTFS-realtime agency behind an API key (KCATA's feed via Swiftly, for one) must get its key in the header the city names,
 * and must stay dormant without it, so a fork that has not been issued a key does not hammer the feed with failing requests.
 * A feed without `key` must send no auth header at all.
 */
async function feeds(transit: unknown[]) {
  vi.resetModules();
  vi.doMock('../shared/city.ts', async (orig) => { const m = await orig<typeof import('../shared/city.ts')>(); return { ...m, CITY: { ...m.CITY, transit } }; });
  return (await import('../server/src/adapters/transit/gtfs-rt.ts')).default;
}

function ctx(secrets: Record<string, string>) {
  const calls: { url: string; headers?: Record<string, string> }[] = [];
  return {
    calls,
    c: {
      secret: (n: string) => secrets[n],
      buffer: async (url: string, o?: { headers?: Record<string, string> }) => { calls.push({ url, headers: o?.headers }); throw new Error('stop after the request'); },
      setEntities: () => {},
    } as any,
  };
}

describe('transit feed keys', () => {
  it('sends the key from .env in the named header, with its prefix, and declares the variable as required', async () => {
    const [a] = await feeds([{ id: 'kc', name: 'KCATA', vehicles: 'https://example.test/vp', key: { env: 'KC_KEY', header: 'Authorization', prefix: 'Bearer ' } }]);
    expect(a.requires).toEqual(['KC_KEY']);
    const { c, calls } = ctx({ KC_KEY: 'abc123' });
    await expect(a.poll!(c)).rejects.toThrow('stop after the request');
    expect(calls[0]).toEqual({ url: 'https://example.test/vp', headers: { authorization: 'Bearer abc123' } });
  });

  it('defaults to the Authorization header with no prefix', async () => {
    const [a] = await feeds([{ id: 'kc', name: 'KCATA', vehicles: 'https://example.test/vp', key: { env: 'OTHER_KEY' } }]);
    const { c, calls } = ctx({ OTHER_KEY: 'zzz' });
    await expect(a.poll!(c)).rejects.toThrow();
    expect(calls[0].headers).toEqual({ authorization: 'zzz' });
  });

  it('sends no auth header and requires nothing for a feed without a key', async () => {
    const [a] = await feeds([{ id: 'open', name: 'Open agency', vehicles: 'https://example.test/vp' }]);
    expect(a.requires).toBeUndefined();
    const { c, calls } = ctx({});
    await expect(a.poll!(c)).rejects.toThrow();
    expect(calls[0].headers).toBeUndefined();
  });
});
