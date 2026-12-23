import { describe, expect, it } from 'vitest';
import { decodeHeight } from '../web/src/engine/codec.ts';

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
