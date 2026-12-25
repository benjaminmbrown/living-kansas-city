import lamps from '../../../shared/lamps.json';

/** One kind of street light; see shared/lamps.json, whose order is the number kept in the tiles. */
export interface LampKind { id: string; name: string; kelvin: number; color: number[]; height: number; reach: number; strength: number; /** its bulb or globe shows from above; the others have a cap over it */ open?: boolean; source: string }
export const LAMPS: readonly LampKind[] = lamps.types;
/** The kind of a tile's lamp: tiles from before there were kinds have 0, the plain one. */
export const lampKind = (n: number) => (LAMPS[n] ? n : 0);
/** Outside lights of houses, by the hour (0 to 24) and a number from 0 to 1 for each house. Assumed, not surveyed: four in ten have one on in the evening, most
 * go off at a bedtime of their own between half past nine and one, and a quarter of them stay on until morning. The rest keep the little that windows spill. */
export const HOME_GLSL = `float homeLight(float house,float hour){ float n=hour<12.?hour+24.:hour, bed=21.5+3.5*fract(house*17.3), own=fract(house*53.7);
  float up=1.-smoothstep(bed-.1,bed+.1,n), porch=own<.1?1.:own<.4?up:0.; return porch+.08*up; }`;
const f = (n: number) => n.toFixed(3);
/** The kinds as shader constants: colour and strength, then height and reach. */
export const LAMP_GLSL = `const vec4 LAMP[${LAMPS.length}]=vec4[](${LAMPS.map((l) => `vec4(${l.color.map(f).join()},${f(l.strength)})`).join()}); const vec2 LAMP_H[${LAMPS.length}]=vec2[](${LAMPS.map((l) => `vec2(${f(l.height)},${f(l.reach)})`).join()}); const float LAMP_OPEN[${LAMPS.length}]=float[](${LAMPS.map((l) => (l.open ? '1.' : '0.')).join()});`;
