import { readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

/** Words GLSL ES 3.00 keeps for itself. A shader that names something so does not compile, and as the page does not ask the card for messages, all one sees is ground that is not there. */
const KEPT = 'attribute varying coherent volatile restrict readonly writeonly resource atomic_uint noperspective patch sample subroutine common partition active asm class union enum typedef template this goto inline noinline public static extern external interface long short double half fixed unsigned superp input output hvec2 hvec3 hvec4 dvec2 dvec3 dvec4 fvec2 fvec3 fvec4 filter sizeof cast namespace using layout centroid flat smooth invariant precise'.split(' ');
it('no shader names a thing with a word the language keeps', () => {
  const found: string[] = [];
  for (const dir of ['web/src/engine', 'web/src/live']) for (const f of readdirSync(dir)) if (f.endsWith('.ts')) for (const [, names] of readFileSync(`${dir}/${f}`, 'utf8').matchAll(/\b(?:float|int|uint|bool|[iu]?vec[234]|mat[234])\s+([a-zA-Z_]\w*(?:\s*=[^;,()]*)?(?:\s*,\s*[a-zA-Z_]\w*(?:\s*=[^;,()]*)?)*)/g)) for (const n of names.split(',')) { const w = n.trim().split(/[\s=]/)[0]; if (KEPT.includes(w)) found.push(`${f}: ${w}`); }
  expect(found).toEqual([]);
});
