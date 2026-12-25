import lamps from '../../../shared/lamps.json';

/** One kind of street light; see shared/lamps.json, whose order is the number kept in the tiles. */
export interface LampKind { id: string; name: string; kelvin: number; color: number[]; height: number; reach: number; strength: number; source: string }
export const LAMPS: readonly LampKind[] = lamps.types;
/** The kind of a tile's lamp: tiles from before there were kinds have 0, the plain one. */
export const lampKind = (n: number) => (LAMPS[n] ? n : 0);
const f = (n: number) => n.toFixed(3);
/** The kinds as shader constants: colour and strength, then height and reach. */
export const LAMP_GLSL = `const vec4 LAMP[${LAMPS.length}]=vec4[](${LAMPS.map((l) => `vec4(${l.color.map(f).join()},${f(l.strength)})`).join()}); const vec2 LAMP_H[${LAMPS.length}]=vec2[](${LAMPS.map((l) => `vec2(${f(l.height)},${f(l.reach)})`).join()});`;
