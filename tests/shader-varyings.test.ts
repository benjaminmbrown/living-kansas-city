import { describe, expect, it } from 'vitest';
import { foliageMaterial, treeDepth, treeMaterial } from '../web/src/engine/trees.ts';

/** A shader as the graphics card reads it: without its comments. */
const bare = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');

describe('the tree shaders', () => {
  it('set every value they hand on. A comment once swallowed the line for vLp: bare trees cast the shadow of a full crown, and nothing failed', () => {
    for (const [name, m] of Object.entries({ treeMaterial, foliageMaterial, treeDepth })) {
      const near = /#define NEAR/.test(m.vertexShader), v = bare(m.vertexShader).replace(/#ifdef NEAR([\s\S]*?)#endif/g, near ? '$1' : '').replace(/#ifndef NEAR([\s\S]*?)#endif/g, near ? '' : '$1');
      const names = [...v.matchAll(/varying\s+\w+\s+([^;]+);/g)].flatMap((x) => x[1].split(',').map((n) => n.trim())); expect(names.length, name).toBeGreaterThan(5);
      for (const n of names) expect(new RegExp(`\\b${n}(\\.\\w+)?\\s*=[^=]`).test(v), `${name}: ${n} is declared and never set`).toBe(true);
    }
  });
});
