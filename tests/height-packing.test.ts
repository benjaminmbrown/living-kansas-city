import { describe, expect, it } from 'vitest';
import { decodeHeight } from '../web/src/engine/codec.ts';
import { fullHeights, packRough, ready, unpackRough } from '../shared/heights.ts';

// The packed bytes come from tools/bake/codec.py height(), so these fail if either side changes alone.
const bytes = (b64: string) => { const b = Buffer.from(b64, 'base64'); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };

describe('the packed ground', () => {
  it('comes back exactly for low land, below sea level and across cliffs too', () => {
    expect([...decodeHeight(bytes('TEJIMwEAAAAFBiLcEA1zcAYIVH0AAAAPAAAAAAAAABA='), 4, 3)]).toEqual([-3, 0, 17, 2047, 5, 1, -40, 2046, 8, 8, 9, -16]);
  });
  it('comes back within a sixteenth of a metre for land that is all above 128 m, where the graphics card holds no finer', () => {
    const was = [2048, 2049, 5571, 2051, 3000, 2999, 2050, 4801, 2061, 2048, 2053, 5570], got = [...decodeHeight(bytes('TEJIMwIAAAAAAsK/uAF3gKkNvPwIAA0NAwARGAMAAwI='), 4, 3)];
    expect(got).toEqual(was.map((v) => Math.floor((v + 1) / 2) * 2));
  });
  it('still reads tiles baked before this packing', () => expect([...decodeHeight(new Int16Array([5, -6, 7, 8]).buffer, 2, 2)]).toEqual([5, -6, 7, 8]));
});

describe('the rough ground of the first view', () => {
  const w = 21, h = 14, full = Int16Array.from({ length: w * h }, (_, i) => 3300 + Math.round(900 * Math.sin(i / 9) + ((i * 7919) % 211)) - (i % w === 5 ? 3400 : 0)), pack = (every: number, step: number) => { const p = packRough(full, w, h, every, step); return unpackRough(p.buffer as ArrayBuffer, w, h); };
  it('is every fourth point, to within a quarter of a metre, in the same places', () => {
    const r = pack(4, 8); expect([r.w, r.h, r.every]).toEqual([6, 4, 4]); for (let j = 0; j < r.h; j++) for (let i = 0; i < r.w; i++) expect(Math.abs(r.at[j * r.w + i] - full[j * 4 * w + i * 4])).toBeLessThanOrEqual(4);
  });
  it('is exact when nothing is left out', () => expect([...pack(1, 1).at]).toEqual([...full]));
  it('is refused when it belongs to a map of another size or is something else, so that the page takes the full one', () => { const p = packRough(full, w, h).buffer as ArrayBuffer; expect(() => unpackRough(p, w + 4, h)).toThrow(); expect(() => unpackRough(new ArrayBuffer(8), w, h)).toThrow(); expect(fullHeights(new ArrayBuffer(8), 2, 2)).toBeNull(); });
  it('goes to the graphics card from the north, in half floats', () => { const half = Uint16Array.from({ length: 65536 }, (_, i) => i), g = ready(Int16Array.from([16, 32, -16, 48]), 2, 2, half); expect([...g.data]).toEqual([1, 2, -1, 3]); expect([...g.tex]).toEqual([65520, 48, 16, 32]); });
});
