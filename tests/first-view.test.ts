import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { City, tooSmall } from '../web/src/engine/tiles.ts';

const spread = (fov: number) => Math.tan((fov * Math.PI) / 360) * 2;

/** The loading screen lifts when nothing big enough to see is missing. */
describe('what the loading screen waits for', () => {
  it('does not wait for buildings that would be specks: a view from 95 km up', () => { expect(tooSmall(95e3, spread(30), 900)).toBe(true); });
  it('waits for a skyline seen from across town, on a phone and on a big screen', () => { for (const h of [700, 900, 1400]) expect(tooSmall(9e3, spread(30), h)).toBe(false); });
  it('waits for more on a taller screen, where the same building is more pixels', () => { expect(tooSmall(60e3, spread(30), 900)).toBe(true); expect(tooSmall(60e3, spread(30), 2200)).toBe(false); });
});

/** One ground tile and one skyline tile, looked at from straight above. No tile ever arrives, and the heights are not real ones. */
function city(dist: number) {
  const c = new City(), asked: string[] = [], cam = new THREE.PerspectiveCamera(30, 1, 10, 5e5), f = new THREE.Frustum(), focus = new THREE.Vector3(2000, 0, -2000);
  (c as any).decode = (u: string) => { asked.push(u.split('?')[0]); return new Promise(() => {}); };
  cam.position.set(2000, dist, -2000); cam.up.set(0, 0, -1); cam.lookAt(focus); cam.updateMatrixWorld(true); f.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
  const look = () => c.update(cam, f, focus), arrived = (key: string) => { (c as any).tiles.get(key).state = 2; };
  const meta = { v: 'abc', gx0: 0, gn0: 0, gw: 129, gh: 129, cell: 31.25, tiles: { g: [], b: [], m: [], t: [], f: [[0, 0]], l: [[0, 0]] } };
  return { c, asked, look, arrived, meta };
}
const stub = () => { vi.stubGlobal('document', { querySelector: () => null }); vi.stubGlobal('innerHeight', 900); };
afterEach(() => vi.unstubAllGlobals());

describe('the first view', () => {
  it('leaves the connection to the heights, then asks for its tiles before unpacking them', async () => {
    stub(); const { c, asked, look, meta } = city(95e3); let unpacked: unknown = 'never looked', arrive!: () => void; const heights = new Promise<Response>((r) => { arrive = () => r(new Response(new ArrayBuffer(8))); }); let wanted = false;
    c.ahead = () => { look(); unpacked = c.heightData; };
    vi.stubGlobal('fetch', (u: string) => { if (String(u).includes('meta.json')) return Promise.resolve(new Response(JSON.stringify(meta))); wanted = true; return heights; });
    c.init(() => {}).catch(() => {}); await vi.waitFor(() => expect(wanted).toBe(true)); await new Promise((r) => setTimeout(r, 20)); expect(asked).toEqual([]);
    arrive(); await vi.waitFor(() => expect(asked).toEqual(['/city/f/0_0.bin', '/city/l/0_0.bin'])); expect(unpacked).toBeUndefined();
  });
  const load = async (dist: number) => {
    stub(); const x = city(dist); vi.stubGlobal('fetch', (u: string) => Promise.resolve(new Response(String(u).includes('meta.json') ? JSON.stringify(x.meta) : new ArrayBuffer(8))));
    let ready!: () => void; const listed = new Promise<void>((r) => { ready = r; }); x.c.ahead = () => { x.look(); ready(); }; x.c.init(() => {}).catch(() => {}); await listed; return x;
  };
  const frames = (look: () => void) => { for (let i = 0; i < 10; i++) look(); };
  it('from far up is whole once the ground is in, though the skyline is still coming', async () => {
    const { c, look, arrived } = await load(95e3); frames(look); expect(c.whole).toBe(false);
    arrived('f0_0'); frames(look); expect([c.whole, c.loadedOnce]).toEqual([true, false]);
    arrived('l0_0'); frames(look); expect(c.loadedOnce).toBe(true);
  });
  it('from nearer is not whole until its skyline is in', async () => {
    const { c, look, arrived } = await load(12e3); arrived('f0_0'); frames(look); expect(c.whole).toBe(false);
    arrived('l0_0'); frames(look); expect([c.whole, c.loadedOnce]).toEqual([true, true]);
  });
});
