import { describe, expect, it } from 'vitest';
import { CITY } from '../../../shared/city.ts';
import { LAYERS, layerOfEntity } from '../../../web/src/live/layers.ts';

describe('layer ids', () => {
  // The engine skips a city layer that takes the id of an engine layer, silently: its items then land in whatever layer catches them.
  // "rail" did this on 2026-12-21, and 775 railroad crossings showed up as "Internet & radio".
  it('no city layer takes the id of an engine layer, so each one keeps its own name', () => {
    for (const c of CITY.layers ?? []) expect(LAYERS.find((l) => l.id === c.id)?.name, c.id).toBe(CITY.text?.layers?.[c.id] ?? c.name);
  });
  it('puts railroad crossings in the rail layer', () => {
    expect(layerOfEntity({ id: 'kc-rail:x:1', kind: 'place', source: 'kc-rail', props: {} } as any)?.id).toBe('railtraffic');
  });
});
