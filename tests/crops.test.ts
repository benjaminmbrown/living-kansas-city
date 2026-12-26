import { describe, expect, it } from 'vitest';
import { CITY } from '../shared/city.ts';
import { stageOf } from '../web/src/engine/crops.ts';
import { fieldIn, fieldsOf } from '../web/src/engine/crops-cut.ts';

describe('the fields of a tile', () => {
  // a street, a corn field and plain grass side by side
  const op = Int16Array.from([[0, 0], [100, 0], [0, 100], [200, 0], [300, 0], [200, 100], [400, 0], [500, 0], [400, 100]].flatMap(([x, z]) => [x, 5, z, 0])), oa = Uint8Array.from([[30, 1, 1, 1], [3, 40, 1, 77], [3, 128, 0, 9]].flatMap((a) => [...a, ...a, ...a])), oi = Uint16Array.from([0, 1, 2, 3, 4, 5, 6, 7, 8]);
  it('are told apart from streets and plain grass, and found again where one points', () => { const f = fieldsOf(op, oa, oi)!; expect(f.i.length).toBe(3); expect(fieldIn(f, 220, 20)).toEqual({ kind: 1, num: 77 }); expect(fieldIn(f, 20, 20)).toBeNull(); expect(fieldIn(f, 290, 90)).toBeNull(); });
  it('are none where there is no farm', () => { expect(fieldsOf(op, oa.map((v, i) => (i % 4 === 2 ? 0 : v)), oi)).toBeNull(); });
});
describe('the shaders', () => { it('have no line comment with code after it on the same line of a template, which would switch that code off', async () => { const { cropMaterial } = await import('../web/src/engine/crops.ts'), f = cropMaterial().fragmentShader; for (const must of ['uSnow*smoothstep', 'uWet', '.38+.62*vL']) expect(f.replace(/\/\/[^\n]*/g, ''), must).toContain(must); }); });
describe.runIf(CITY.farms)('the crops of this city through the year', () => {
  const on = (day: number, id: string) => { const k = CITY.farms!.crops.findIndex((c) => c.id === id) + 1; return Array.from({ length: 200 }, (_, n) => stageOf(day, k, n)); }, mean = (l: { tall: number }[]) => l.reduce((s, x) => s + x.tall, 0) / l.length;
  it('stand at the height a farmer would expect: corn over your head in July, beans at the waist, neither in January', () => { expect(mean(on(208, 'corn'))).toBeGreaterThan(2.2); const b = mean(on(208, 'soybeans')); expect(b).toBeGreaterThan(0.4); expect(b).toBeLessThan(1); const left = mean(on(15, 'corn')); expect(left).toBeGreaterThan(0.25); expect(left).toBeLessThan(0.55); /* cut stalks, to the knee */ expect(mean(on(15, 'soybeans'))).toBeLessThan(0.15); });
  it('go from seed to stubble and name each stage', () => { const seen = new Set(Array.from({ length: 73 }, (_, i) => on(i * 5 + 1, 'corn').map((s) => s.stage)).flat()); for (const s of ['Just sown', 'Coming up', 'Growing', 'Full height', 'Ripening', 'Ripe, ready to harvest', 'Harvested, stubble is left', 'Harvested, the ground is tilled']) expect(seen, s).toContain(s); });
  it('has wheat low in winter and cut by the end of July', () => { expect(new Set(on(15, 'winter-wheat').map((s) => s.stage))).toEqual(new Set(['Low for the winter'])); expect(on(212, 'winter-wheat').every((s) => /^Harvested/.test(s.stage))).toBe(true); });
});
