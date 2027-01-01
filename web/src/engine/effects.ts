/**
 * What a visitor can do to the finished picture: each effect has a switch and a strength, kept in their own browser. Everything at its usual strength is the
 * picture as the city's makers meant it. Nothing here changes what is on the map, only how it is shown.
 */
export interface Effect { id: EffectId; name: string; note: string; /** the strength it has when it is off, usually, and at most */ off: number; usual: number; most: number }
export type EffectId = 'shade' | 'glow' | 'focus' | 'haze' | 'sharp' | 'corners' | 'color' | 'contrast' | 'light' | 'warm' | 'grain' | 'look' | 'round' | 'move' | 'eye' | 'fringe' | 'smooth';
export const EFFECTS: Effect[] = [
  { id: 'shade', name: 'Corner shading', note: 'Darker where walls, ground and trees meet', off: 0, usual: 1, most: 2 },
  { id: 'glow', name: 'Glow', note: 'Light spills from what is bright', off: 0, usual: 1, most: 4 },
  { id: 'focus', name: 'Miniature focus', note: 'Blur in front of and behind the middle', off: 0, usual: 1, most: 2 },
  { id: 'haze', name: 'Distance haze', note: 'Air between you and what is far away', off: 0, usual: 1, most: 4 },
  { id: 'sharp', name: 'Sharpness', note: 'Crisper edges', off: 0, usual: 1, most: 2 },
  { id: 'corners', name: 'Dark edges', note: 'The picture darkens toward its edges', off: 0, usual: 1, most: 3 },
  { id: 'color', name: 'Color', note: 'From black and white to vivid', off: 1, usual: 1, most: 2 },
  { id: 'contrast', name: 'Contrast', note: 'How far apart light and dark are', off: 1, usual: 1, most: 1.6 },
  { id: 'light', name: 'Brightness', note: 'Darker or brighter overall', off: 1, usual: 1, most: 2 },
  { id: 'warm', name: 'Warm tint', note: 'As if late in the day', off: 0, usual: 0, most: 1 },
  { id: 'grain', name: 'Film grain', note: 'Fine noise, like an old film', off: 0, usual: 0, most: 1 },
  { id: 'look', name: 'Color look', note: 'The colors of a film or an old picture, chosen below', off: 0, usual: 0, most: 1 },
  { id: 'round', name: 'Lens blur', note: 'Lights out of focus turn into discs. Goes with miniature focus', off: 0, usual: 0, most: 2 },
  { id: 'move', name: 'Motion blur', note: 'The picture streaks while the view moves', off: 0, usual: 0, most: 2 },
  { id: 'eye', name: 'Eye adjustment', note: 'Your eye takes a moment to get used to dark and bright places', off: 0, usual: 0, most: 2 },
  { id: 'fringe', name: 'Color fringes', note: 'Red and blue edges near the corners, as with a simple lens', off: 0, usual: 0, most: 2 },
  { id: 'smooth', name: 'Smooth edges', note: 'Softens stair steps along roofs and wires', off: 0, usual: 0, most: 1 },
];
/** Several at once, as a film camera would show the city. */
export const CINEMA: Partial<Record<EffectId, number>> = { look: 0.8, round: 1, move: 0.8, eye: 1, fringe: 0.5, grain: 0.15, glow: 1.6, corners: 1.4, focus: 1.2 };
/** For each effect that was touched, whether it is on and how strong. */
export type Chosen = Partial<Record<EffectId, [boolean, number]>>;
/** What was kept from an earlier visit, with anything that does not belong left out. */
export function readChosen(v: unknown): Chosen {
  const out: Chosen = {}; if (!v || typeof v !== 'object') return out;
  for (const e of EFFECTS) { const c = (v as Record<string, unknown>)[e.id]; if (Array.isArray(c) && typeof c[0] === 'boolean' && Number.isFinite(c[1])) out[e.id] = [c[0], Math.min(e.most, Math.max(0, c[1] as number))]; }
  return out;
}
/** Whether an effect is on: at first, those that do something at their usual strength. */
export const isOn = (c: Chosen, e: Effect) => c[e.id]?.[0] ?? e.usual !== 0;
/** Where its slider stands. One that is off to begin with waits at half. */
export const strength = (c: Chosen, e: Effect) => c[e.id]?.[1] ?? (e.usual || e.most / 2);
export type Amounts = Record<EffectId, number>;
export const amounts = (c: Chosen): Amounts => Object.fromEntries(EFFECTS.map((e) => [e.id, isOn(c, e) ? strength(c, e) : e.off])) as Amounts;
