import { describe, expect, it } from 'vitest';
import { amounts, EFFECTS, isOn, readChosen, strength } from '../web/src/engine/effects.ts';

describe('picture effects', () => {
  it('leaves the picture as it was meant until something is touched', () => { const a = amounts({}); for (const e of EFFECTS) expect(a[e.id], e.id).toBe(e.usual); });
  it('switches one off without touching the others, and remembers how strong it was', () => {
    const glow = EFFECTS.find((e) => e.id === 'glow')!, c = readChosen({ glow: [false, 3] }); expect(amounts(c)).toEqual({ ...amounts({}), glow: 0 }); expect(isOn(c, glow)).toBe(false); expect(strength(c, glow)).toBe(3); expect(amounts({ glow: [true, 3] }).glow).toBe(3);
  });
  it('takes color, contrast and brightness back to normal when off, never to a grey or black picture', () => { const a = amounts({ color: [false, 0], contrast: [false, 0], light: [false, 0] }); expect([a.color, a.contrast, a.light]).toEqual([1, 1, 1]); });
  it('shows something as soon as an effect that starts off is switched on', () => { for (const e of EFFECTS.filter((x) => !x.usual)) expect(amounts({ [e.id]: [true, strength({}, e)] })[e.id]).toBeGreaterThan(0); });
  it('does not trust what the browser kept', () => { expect(readChosen('x')).toEqual({}); expect(readChosen(null)).toEqual({}); expect(readChosen({ glow: [true, 'a'], color: [1, 1], light: [true, 99], warm: [true, -5], other: [true, 1] })).toEqual({ light: [true, 2], warm: [true, 0] }); });
});
