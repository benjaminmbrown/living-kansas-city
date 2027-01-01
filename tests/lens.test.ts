import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { amounts, CINEMA, EFFECTS, type EffectId } from '../web/src/engine/effects.ts';
import { eased, Lens, moved } from '../web/src/engine/lens.ts';
import { CUBE, cube, graded, LOOKS, lookOf, type RGB } from '../web/src/engine/looks.ts';

const view = (x: number, look = 0) => { const c = new THREE.PerspectiveCamera(40, 1.5, 1, 5000); c.position.set(x, 300, 400); c.lookAt(look, 0, 0); c.updateMatrixWorld(); return new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); };
const AT = 1 - (2 * 1) / 500; // what is 500 m off, which is where these views look
describe('motion blur', () => {
  it('does nothing while the view stands still, so a still picture stays sharp and costs nothing', () => { expect(moved(view(0), view(0), 1 / 60, AT)).toBeNull(); expect(moved(view(0), null, 1 / 60, AT)).toBeNull(); });
  it('finds where a spot was one picture ago', () => { const now = view(4, 4), was = view(0), m = moved(now, was, 1 / 60, AT)!, p = new THREE.Vector3(30, 0, -20), a = p.clone().applyMatrix4(now).applyMatrix4(m), b = p.clone().applyMatrix4(was); expect(a.x).toBeCloseTo(b.x, 4); expect(a.y).toBeCloseTo(b.y, 4); });
  it('leaves out a jump to another place and a long pause, which are not movement', () => { expect(moved(view(5000, 5000), view(0), 1 / 60, AT)).toBeNull(); expect(moved(view(4, 4), view(0), 0.5, AT)).toBeNull(); });
});
it('runs no pass for an effect that is off: a phone pays nothing for what it does not use', () => {
  let ran = 0; const lens = new Lens(() => { throw new Error('made a shader'); }, () => { ran++; }), t = new THREE.Texture(), cam = new THREE.PerspectiveCamera(), a = amounts({}); lens.size(800, 600);
  expect(lens.move(t, t, cam, 0.016, 500, a.move)).toBe(t); expect(lens.round(t, t, cam, 500, 1, a.round)).toBeNull(); expect(lens.eye(t, 0.016, a.eye)).toBeNull(); expect(lens.smooth(t, a.smooth)).toBe(t); expect(ran).toBe(0);
});
it('lets the eye settle at the same pace whatever the picture rate', () => { const go = (fps: number) => { let x = 0; for (let i = 0; i < fps; i++) x += (1 - x) * eased(1 / fps, 2.2); return x; }; expect(go(30)).toBeCloseTo(go(120), 6); expect(go(60)).toBeGreaterThan(0.3); });
describe('color looks', () => {
  it('never turns light into dark: along a grey ramp a lighter tone stays the lighter one', () => { for (const l of LOOKS) { let was = -1; for (let i = 0; i <= 40; i++) { const c = graded(l, [i / 40, i / 40, i / 40]), y = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; expect(y, `${l.id} ${i}`).toBeGreaterThanOrEqual(was); was = y; } } });
  it('takes all color out for black and white', () => { const c = graded(lookOf('silver'), [0.8, 0.3, 0.1]); expect(c[0]).toBeCloseTo(c[1], 6); expect(c[1]).toBeCloseTo(c[2], 6); });
  it('lays the cube out as the graphics card reads it, red first', () => { const l = lookOf('film'), d = cube(l), at = (r: number, g: number, b: number) => (r + CUBE * (g + CUBE * b)) * 4, n = CUBE - 1; for (const q of [[n, 0, 0], [0, n, 0], [3, 7, 19]] as RGB[]) expect([...d.slice(at(...q), at(...q) + 3)]).toEqual(graded(l, q.map((v) => v / n) as RGB).map((v) => Math.round(v * 255))); expect(d.length).toBe(CUBE ** 3 * 4); });
  it('falls back to a look that exists', () => { expect(lookOf('gone')).toBe(LOOKS[0]); expect(lookOf(null)).toBe(LOOKS[0]); });
});
it('keeps the film set within what each slider allows', () => { for (const [id, v] of Object.entries(CINEMA)) { const e = EFFECTS.find((x) => x.id === (id as EffectId))!; expect(v).toBeGreaterThan(0); expect(v).toBeLessThanOrEqual(e.most); } });
