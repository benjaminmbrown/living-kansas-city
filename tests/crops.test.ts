import { describe, expect, it } from 'vitest';
import { CITY } from '../shared/city.ts';
import { stageOf } from '../web/src/engine/crops.ts';
import { ACROSS, coverOf, fieldIn, fieldsOf } from '../web/src/engine/crops-cut.ts';

describe('the fields of a tile', () => {
  // a street, a corn field and plain grass side by side
  const op = Int16Array.from([[0, 0], [100, 0], [0, 100], [200, 0], [300, 0], [200, 100], [400, 0], [500, 0], [400, 100]].flatMap(([x, z]) => [x, 5, z, 0])), oa = Uint8Array.from([[30, 1, 1, 1], [3, 40, 1, 77], [3, 128, 0, 9]].flatMap((a) => [...a, ...a, ...a])), oi = Uint16Array.from([0, 1, 2, 3, 4, 5, 6, 7, 8]);
  it('are told apart from streets and plain grass, and found again where one points', () => { const f = fieldsOf(op, oa, oi)!; expect(f.i.length).toBe(3); expect(fieldIn(f, 220, 20)).toEqual({ kind: 1, num: 77 }); expect(fieldIn(f, 20, 20)).toBeNull(); expect(fieldIn(f, 290, 90)).toBeNull(); });
  it('stop at a road the map draws across them, and go on beyond it', () => {
    const q = (x0: number, z0: number, x1: number, z1: number) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].flatMap(([x, z]) => [x * 16, 0, z * 16, 0]), P = Int16Array.from([...q(-100, -100, 100, 100), ...q(-4, -100, 4, 100)]), A = Uint8Array.from([...Array(4).fill([3, 40, 1, 77]), ...Array(4).fill([30, 0, 0, 0])].flat()), I = Uint16Array.from([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]), f = { ...fieldsOf(P, A, I)!, over: coverOf(P, A, I) };
    expect(f.over.length).toBe(ACROSS * ACROSS); for (const z of [-60, 0, 60]) { expect(fieldIn(f, 0, z * 16)).toBeNull(); expect(fieldIn(f, 20 * 16, z * 16)).toEqual({ kind: 1, num: 77 }); expect(fieldIn(f, -20 * 16, z * 16)).toEqual({ kind: 1, num: 77 }); }
  });
  it('are none where there is no farm', () => { expect(fieldsOf(op, oa.map((v, i) => (i % 4 === 2 ? 0 : v)), oi)).toBeNull(); });
});
describe.runIf(CITY.farms)('plants', () => {
  it('stand on the rows inside their field only, and not on a road through it', async () => {
    const { plantsIn } = await import('../web/src/engine/plants.ts'), f = { p: Int16Array.from([[-100, -100], [100, -100], [100, 100], [-100, 100]].flatMap(([x, z]) => [x * 16, 0, z * 16, 0])), a: Uint8Array.from(Array(4).fill([3, 0, 1, 77]).flat()), i: Uint32Array.from([0, 1, 2, 0, 2, 3]), over: new Uint8Array(ACROSS * ACROSS) }; const all = plantsIn(f, 92, 0, 16).length / 6, full = plantsIn(f, 0, 0, 16).length / 6; const { ROW } = await import('../web/src/engine/crops.ts'); expect(full / (256 / (ROW * 0.34)), 'as many as the rows of the shaders have, or plants and layers would not lie on each other').toBeCloseTo(1, 1); expect(all / full).toBeCloseTo(0.5, 1); f.over.fill(255); expect(plantsIn(f, 0, 0, 16).length).toBe(0);
  });
  it('have an ear, its silk and a tassel on corn and neither on beans', async () => { const { beanShape, cornShape } = await import('../web/src/engine/plants.ts'), kinds = (g: { getAttribute(n: string): { array: ArrayLike<number> } }) => new Set(Array.from(g.getAttribute('part').array).filter((_, i) => i % 3 === 0)); for (const close of [true, false]) { expect(kinds(cornShape(close) as never)).toEqual(new Set([0, 1, 2, 3, 4])); expect(kinds(beanShape(close) as never)).toEqual(new Set([0, 1])); } });
});
describe('the shaders', () => { it('have no line comment with code after it on the same line of a template, which would switch that code off', async () => { const { cropMaterial } = await import('../web/src/engine/crops.ts'), f = cropMaterial().fragmentShader; for (const must of ['uSnow*smoothstep', 'uWet', '.38+.62*vL']) expect(f.replace(/\/\/[^\n]*/g, ''), must).toContain(must); }); });
describe.runIf(CITY.farms)('the crops of this city through the year', () => {
  const on = (day: number, id: string) => { const k = CITY.farms!.crops.findIndex((c) => c.id === id) + 1; return Array.from({ length: 200 }, (_, n) => stageOf(day, k, n)); }, mean = (l: { tall: number }[]) => l.reduce((s, x) => s + x.tall, 0) / l.length;
  it('stand at the height a farmer would expect: corn over your head in July, beans at the waist, neither in January', () => { expect(mean(on(208, 'corn'))).toBeGreaterThan(2.2); const b = mean(on(208, 'soybeans')); expect(b).toBeGreaterThan(0.4); expect(b).toBeLessThan(1); const left = mean(on(15, 'corn')); expect(left).toBeGreaterThan(0.25); expect(left).toBeLessThan(0.55); /* cut stalks, to the knee */ expect(mean(on(15, 'soybeans'))).toBeLessThan(0.15); });
  it('go from seed to stubble and name each stage', () => { const seen = new Set(Array.from({ length: 73 }, (_, i) => on(i * 5 + 1, 'corn').map((s) => s.stage)).flat()); for (const s of ['Just sown', 'Coming up', 'Growing', 'Full height', 'Ripening', 'Ripe, ready to harvest', 'Harvested, stubble is left', 'Harvested, the ground is tilled']) expect(seen, s).toContain(s); });
  it('has wheat low in winter and cut by the end of July', () => { expect(new Set(on(15, 'winter-wheat').map((s) => s.stage))).toEqual(new Set(['Low for the winter'])); expect(on(212, 'winter-wheat').every((s) => /^Harvested/.test(s.stage))).toBe(true); });
});
