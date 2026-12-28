import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { nearer } from '../web/src/engine/plants.ts';

/** every `uniform type a,b;` in a text, as [name, type] */
const declared = (s: string) => [...s.matchAll(/uniform\s+(?:highp\s+|lowp\s+|mediump\s+)?(\w+)\s+([\w,\s[\]]+);/g)].flatMap((m) => m[2].split(',').map((n) => [n.trim().replace(/\[.*/, ''), m[1]] as const));
describe('shader settings', () => {
  // a vertex shader with its own idea of a name the common fragment part has as something else does not link, and what it draws is simply not there: rain and snow were gone that way
  it('mean the same thing in every shader that takes the common part', () => {
    const env = readFileSync('web/src/engine/env.ts', 'utf8'), common = new Map(declared(env)), bad: string[] = []; expect(common.get('uLean')).toBe('float');
    for (const dir of ['web/src/engine', 'web/src/live']) for (const f of readdirSync(dir).filter((x) => x.endsWith('.ts') && x !== 'env.ts')) { const s = readFileSync(`${dir}/${f}`, 'utf8'); if (!s.includes('COMMON_FRAG')) continue; for (const [n, t] of declared(s)) if (common.has(n) && common.get(n) !== t) bad.push(`${f}: ${t} ${n}`); }
    expect(bad).toEqual([]);
  });
});
describe('plants through a long lens', () => { it('get the detail of things as near as they look', () => { expect(nearer(55)).toBeCloseTo(1); expect(nearer(20)).toBeGreaterThan(2.8); expect(nearer(70)).toBe(1); }); });
