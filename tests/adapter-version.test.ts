import { describe, expect, it, vi } from 'vitest';
import { Runner } from '../server/src/core/runtime.ts';
import { Store } from '../server/src/core/store.ts';

/**
 * A slow source (polled every few hours or once a day) reloads its last saved result at start and waits out its interval.
 * When the adapter's output changes (its `version`), the saved result is shown but fetched again at once. Regression target:
 * plate-reader view cones missing for a day after deploy because the camera feed restored yesterday's items.
 */
function runner(version: number | undefined, savedV: number | undefined) {
  const kv = new Map<string, any>([['state:t', { at: Date.now() - 3600e3, v: savedV, ent: { '': [] }, ev: {}, env: {} }]]);
  const db: any = { kvGet: (k: string) => kv.get(k), kvSet: (k: string, v: unknown) => kv.set(k, v) };
  const poll = vi.fn(async () => {});
  return { r: new Runner({ id: 't', intervalMs: 86400e3, version, poll } as any, new Store(), db), poll };
}
describe('adapter version', () => {
  it('waits out the interval when the saved result is from the same version', () => {
    const { r } = runner(2, 2); expect((r as any).restore()).toBeGreaterThan(20 * 3600e3);
  });
  it('fetches at once when the version changed', () => {
    const { r } = runner(2, undefined); expect((r as any).restore()).toBe(0);
  });
  it('treats no version on either side as the same', () => {
    const { r } = runner(undefined, undefined); expect((r as any).restore()).toBeGreaterThan(20 * 3600e3);
  });
});
