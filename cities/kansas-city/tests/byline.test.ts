import { describe, expect, it } from 'vitest';
import { CITY } from '../../../shared/city.ts';

describe('Byline on the map', () => { it('has no GitHub link; About still welcomes contributions', () => { expect(JSON.stringify(CITY.by)).not.toMatch(/github/i); expect(CITY.contribute).toBe(true); }); });
