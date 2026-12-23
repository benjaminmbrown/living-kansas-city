import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { expect, test } from 'vitest';

// A tint the shader does not know draws nothing special and says nothing, so a landmark would quietly keep its office windows.
const shader = readFileSync('web/src/engine/buildings.ts', 'utf8');
const styles = ['wood', 'brick', 'brownstone', 'stone', 'concrete', 'glass', 'industrial', 'civic', 'structure', 'modern'];

test('every landmark in a bake.json asks for a style and a tint the building shader draws', () => {
  const drawn = new Set([0, ...[...shader.matchAll(/tint==(\d+)/g)].map((m) => Number(m[1]))]);
  let seen = 0;
  for (const id of readdirSync('cities')) {
    const file = `cities/${id}/bake.json`;
    if (!existsSync(file)) continue;
    for (const [name, style, tint] of JSON.parse(readFileSync(file, 'utf8')).landmarks ?? []) {
      seen++;
      expect(styles, `${id}: ${name}`).toContain(style);
      expect(drawn.has(tint), `${id}: ${name} asks for tint ${tint}`).toBe(true);
    }
  }
  expect(seen).toBeGreaterThan(0);
});
