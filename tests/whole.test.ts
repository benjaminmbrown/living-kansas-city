import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

// A shader reads every attribute as a fraction. Given bytes or other whole numbers that are not `normalized`, browsers on Windows build the
// shader a second time, at the first draw and while the page stands still: seven of them made the first flight of a tour stop for 20 to 105 ms each.
const files = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(d, e.name)) : e.name.endsWith('.ts') ? [join(d, e.name)] : []));
it('point data made of whole numbers are normalized, so that no shader is built twice', () => {
  const bad: string[] = [];
  for (const f of files('web/src')) for (const m of readFileSync(f, 'utf8').matchAll(/new THREE\.(?:Instanced)?BufferAttribute\(([^()]*(?:\([^()]*\)[^()]*)*)\)/g)) {
    const whole = /(?:Ui|I)nt(?:8|16)(?:Clamped)?Array|\bthis\.crown\b|\bs\.(?:c|t|road|at)\b/.test(m[1]) || (f.endsWith('tiles.ts') && /\bkinds\b/.test(m[1])); /* the light maps' kinds are fractions already */ if (whole && !/,\s*true\s*$/.test(m[1])) bad.push(`${f}: ${m[0]}`);
  }
  for (const f of files('web/src')) for (const m of readFileSync(f, 'utf8').matchAll(/new THREE\.(?:Ui|I)nt(?:8|16)(?:Clamped)?BufferAttribute\(([^()]*(?:\([^()]*\)[^()]*)*)\)/g)) if (!/,\s*true\s*$/.test(m[1])) bad.push(`${f}: ${m[0]}`);
  expect(bad).toEqual([]);
});
