import { expect, it } from 'vitest';
import { sameTag } from '../server/src/core/guard.ts';

it('knows its own tag again after a proxy has marked it as weak, so an unchanged file is not sent twice', () => {
  for (const sent of ['"a-1"', 'W/"a-1"', '"b-2", W/"a-1"']) expect(sameTag(sent, '"a-1"'), sent).toBe(true);
  for (const sent of [undefined, '', '"a-2"', 'W/"a-2"', 'a-1']) expect(sameTag(sent, '"a-1"'), String(sent)).toBe(false);
});
