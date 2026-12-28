import { describe, expect, it } from 'vitest';
import { say, sayAll } from '../web/src/engine/say.ts';

/** What a square of the map has of its own must reach the graphics card when it differs from the square drawn before, and only then. */
const mat = () => ({ uniforms: { uCell: { value: new Float32Array(4) }, uLots: { value: null as unknown } }, uniformsNeedUpdate: false });
const sent = (m: ReturnType<typeof mat>) => { const n = m.uniformsNeedUpdate; m.uniformsNeedUpdate = false; return n; };
describe('what a material is told before each object', () => {
  it('a list is sent when a number in it differs, not when it is only another list with the same ones', () => { const m = mat(); sayAll(m, 'uCell', [0, 1, 0, 0]); expect(sent(m)).toBe(true); sayAll(m, 'uCell', new Float32Array([0, 1, 0, 0])); expect(sent(m)).toBe(false); sayAll(m, 'uCell', [0, 1, 0, 0.5]); expect(sent(m)).toBe(true); expect([...m.uniforms.uCell.value]).toEqual([0, 1, 0, 0.5]); });
  it('a list changed in place is noticed, and the square\'s own is left alone', () => { const m = mat(), own = new Float32Array([1, 0, 0, 0]); sayAll(m, 'uCell', own); sent(m); own[0] = 0.3; sayAll(m, 'uCell', own); expect(sent(m)).toBe(true); sayAll(m, 'uCell', [0, 0, 0, 0]); expect(own[0]).toBeCloseTo(0.3); });
  it('fractions that a list of small floats rounds do not count as new each time', () => { const m = mat(), l = new Float32Array([0.1, 0.7, 0, 0]); sayAll(m, 'uCell', l); sent(m); sayAll(m, 'uCell', l); expect(sent(m)).toBe(false); });
  it('one thing or another; a value the shader does not have is passed over', () => { const m = mat(), a = {}; say(m, 'uLots', a); expect(sent(m)).toBe(true); say(m, 'uLots', a); expect(sent(m)).toBe(false); say(m, 'uNone', 1); sayAll(m, 'uNone', [1]); expect(sent(m)).toBe(false); });
});
