import { describe, expect, it } from 'vitest';
import { crownOf, widen } from '../web/src/engine/crowns.ts';
import { TREE_GROW, treeKeep } from '../web/src/engine/trees.ts';
describe('crowns', () => {
  it('that a thin survey made half as wide as they are come close to those of the next part of town, and wide ones stay as measured', () => { expect(crownOf(170, 21)).toBeGreaterThan(28); expect(crownOf(170, 21)).toBeLessThan(38); expect(crownOf(170, 46)).toBe(46); });
  it('keep their order, so that a wider one never ends up the narrower', () => { for (let c = 2; c < 60; c++) expect(crownOf(180, c)).toBeGreaterThanOrEqual(crownOf(180, c - 1)); });
  it('leave a tree with no measured crown to be guessed by the shader', () => { const c = Uint8Array.from([0, 10]); widen(Int16Array.from([0, 0, 0, 200, 0, 0, 0, 200]), c); expect(c[0]).toBe(0); expect(c[1]).toBeGreaterThan(30); });
});
describe('trees far off', () => {
  it('all stand near by, none at the end, and never more further out, or squares of the map would show', () => { expect(treeKeep(0, 7000)).toBe(1); expect(treeKeep(7000, 7000)).toBe(0); for (let d = 0; d < 7000; d += 100) expect(treeKeep(d + 100, 7000)).toBeLessThanOrEqual(treeKeep(d, 7000)); expect(TREE_GROW).toBeGreaterThan(0); });
});
