import { describe, expect, it } from 'vitest';
import { load, toEntity } from '../adapters/culture/complexes.ts';
import { insideWay } from '../../../web/src/live/ways.ts';

const [d] = load(), of = (at: RegExp, type: RegExp) => d.places.filter((r) => at.test(r.at) && type.test(r.type));
const px = (p: number[]) => [p[1] * 86650, -p[0] * 111200] as [number, number];

describe('kc-complexes', () => {
  it('has every field once, so that nobody looks for a field that is missing: 2 to 29 at Blue Valley, 1 to 12 at Scheels', () => {
    const n = (r: { mark: string }) => +r.mark.replace('F', '');
    expect(of(/Blue Valley/, /^Baseball/).map(n).sort((a, b) => a - b)).toEqual(Array.from({ length: 28 }, (_, i) => i + 2));
    expect(of(/Scheels/, /^Soccer/).map(n).sort((a, b) => a - b)).toEqual(Array.from({ length: 12 }, (_, i) => i + 1));
  });
  it('has the 18 disc golf holes of Heritage Park as lines ending at the basket, with the two lines of holes 2 and 7', () => {
    const h = of(/^Heritage Park/, /^Disc golf hole$/); expect(h.map((x) => +x.mark).sort((a, b) => a - b)).toEqual(Array.from({ length: 18 }, (_, i) => i + 1));
    for (const x of h) { expect(x.paths!.length, x.name).toBe(['2', '7'].includes(x.mark) ? 2 : 1); const [la, lo] = x.paths![0].at(-1)!; expect(Math.abs(la - x.lat) + Math.abs(lo - x.lon), x.name).toBeLessThan(0.00001); for (const f of x.feet!) { expect(f, x.name).toBeGreaterThan(150); expect(f, x.name).toBeLessThan(700); } expect((toEntity(x, d.asOf)!.props as any).length).toMatch(/^About .* feet, measured along the map$/); }
  });
  it('has every numbered field of Heritage Park, as its own maps do', () => {
    const marks = (type: RegExp) => of(/^Heritage Park/, type).map((x) => x.mark).sort();
    expect(marks(/^Soccer/)).toEqual(Array.from({ length: 18 }, (_, i) => String(i + 1)).sort()); expect(marks(/^Football/)).toEqual(['1', '10', '2', '2A', '3', '4', '5', '6', '7', '8', '9']); expect(marks(/^Softball/)).toEqual(['A', 'B', 'C', 'D']);
    const f = (n: string) => of(/^Heritage Park/, /^Soccer/).find((x) => x.mark === n)!; expect(f('1').lon).toBeLessThan(f('8').lon); expect(f('16').lat).toBeGreaterThan(f('1').lat); expect(f('9').lat).toBeGreaterThan(f('10').lat); // the layout on the 2021 map
  });
  it('gives no number to a field whose park publishes none, and says so', () => {
    const none = d.places.filter((x) => x.unnumbered); expect(of(/^Kenneth Road/, /^Soccer/)).toHaveLength(12); expect(none).toHaveLength(16);
    for (const x of none) { expect(x.mark, x.id).not.toMatch(/\d/); expect(toEntity(x, d.asOf)!.props.number).toBe("None on the park's map"); }
    for (const x of d.places.filter((y) => /^(Soccer|Football|Softball) field /.test(y.name))) expect(toEntity(x, d.asOf)!.props.number).toBeUndefined();
  });
  it('stands each number inside its own outline and inside no other', () => {
    const lined = d.places.filter((r) => r.path);
    for (const r of d.places.filter((x) => /field/i.test(x.type))) { const [x, y] = px([r.lat, r.lon]), hit = lined.filter((o) => insideWay(o.path!.map(px), x, y) > 0).map((o) => o.name + o.at); expect(hit, r.name).toEqual(r.path ? [r.name + r.at] : []); }
  });
  it('outlines are about the size of a real field', () => { for (const r of d.places) if (r.path) { const a = insideWay(r.path.map(px), ...px([r.lat, r.lon])); expect(a, r.mark).toBeGreaterThan(r.mark === '2A' ? 1400 : 2000) /* 2A is a small field on the park's map too */; expect(a, r.mark).toBeLessThan(14000); } });
  it('says which positions are approximate instead of passing them off as surveyed', () => {
    for (const n of [3, 4, 26, 27, 28, 29]) { const e = toEntity(d.places.find((r) => r.mark === `F${n}`)!, d.asOf)!; expect(e.basis).toBe('estimated'); expect(e.props.position).toBe('Approximate'); expect(e.props.path).toBeUndefined(); }
  });
  it('puts each fields-and-restrooms building within a short walk of the fields it names', () => {
    for (const r of d.places.filter((x) => /^Restrooms.*fields (\d+)/.test(x.name))) { const f = d.places.find((x) => x.mark === `F${/fields (\d+)/.exec(r.name)![1]}`)!, [a, b] = [px([r.lat, r.lon]), px([f.lat, f.lon])]; expect(Math.hypot(a[0] - b[0], a[1] - b[1]), r.name).toBeLessThan(170); }
  });
});
