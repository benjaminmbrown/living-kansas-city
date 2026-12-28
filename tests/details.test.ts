import { describe, expect, it } from 'vitest';
import { detailLines, type Seen } from '../web/src/ui/details.ts';

const s: Seen = { view: '510,31766,450,20,35', eye: [384, 32112, 259.4], dist: 450, tilt: 35, az: -340, fov: 20, mpp: 0.185, free: false, when: '13.0 h, summer', fps: 60, ms: 16.6, tier: 'high', reach: 1, size: [1400, 860], scale: 0.8, tris: 10.4e6, calls: 346, plants: { near: 0, mid: 0, lean: 219, far: 3 }, ring: 1122, effects: '', build: 'abc', gpu: 'Some card' };
describe('the view details for a screenshot', () => {
  const read = (o: Partial<Seen> = {}) => Object.fromEntries(detailLines({ ...s, ...o }));
  it('gives the address of the view just as a link has it, so that a picture is enough to stand there again', () => { expect(read().View).toBe('#510,31766,450,20,35'); });
  it('says where the camera looks as a compass does, whichever way it was turned', () => { expect(read().Camera).toContain('facing 20\u00b0'); expect(read({ az: 380 }).Camera).toContain('facing 20\u00b0'); });
  it('tells which levels of crop plants are drawn, and says so when there are none', () => { expect(read().Crops).toMatch(/219 outline, 3 one for three/); expect(read({ plants: { near: 0, mid: 0, lean: 0, far: 0 } }).Crops).toBe('flat layers only'); });
  it('names picture effects only when some were changed', () => { expect(read().Effects).toBeUndefined(); expect(read({ effects: 'Glow 40%' }).Effects).toBe('Glow 40%'); });
});
