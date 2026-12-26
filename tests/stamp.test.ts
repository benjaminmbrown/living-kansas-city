import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { stamped } from '../web/stamp.ts';

const dir = mkdtempSync(join(tmpdir(), 'stamp-')); afterAll(() => rmSync(dir, { recursive: true }));
describe('a static file that is baked again', () => {
  // the signs moved and visitors kept the old ones for hours, because the address had not changed
  it('gets a new address when its contents change, even at the same size', () => {
    writeFileSync(join(dir, 'a.bin'), 'one'); const a = stamped(dir, '/a.bin');
    writeFileSync(join(dir, 'a.bin'), 'two'); const b = stamped(dir, '/a.bin');
    expect(a).toMatch(/^\/a\.bin\?v=[0-9a-f]{10}$/); expect(b).not.toBe(a);
    writeFileSync(join(dir, 'a.bin'), 'one'); expect(stamped(dir, '/a.bin')).toBe(a);
  });
  it('keeps its plain address when the file is not there', () => expect(stamped(dir, '/none.bin')).toBe('/none.bin'));
});
