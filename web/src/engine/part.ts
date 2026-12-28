import * as THREE from 'three';

/**
 * How two versions of the same houses share the screen: the detailed one of a 1 km square and the plain one of a 4 km square that covers it. Each pixel
 * belongs to exactly one of them, by a fixed pattern of dots, and the share of the detailed one falls with distance over the last part of its range. A square that has just come
 * takes its share little by little. So nothing is ever switched, and no edge of a square shows.
 *
 * The ground does not share pixels: its two versions differ in height by a metre here and there, and the shading of corners takes that for creases. It changes as a whole,
 * which hardly shows, and what the plain one lacks (walks, drives, small streets, lots) lies over it and fades by the same measure.
 */
export const PART_GLSL = `uniform vec2 uPart; uniform float uBand; uniform float uCell[16];
float partOf(vec3 at){ return 1.-smoothstep(uBand*.68,uBand,distance(cameraPosition,at)); }
bool notHere(vec3 at,vec2 L,bool plain){ float dot0=fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))), f=partOf(at);
  if(!plain) return dot0<uPart.x*f||dot0>=uPart.y*f;
  vec2 c=floor((vec2(L.x,-L.y)+2000.)/1000.); if(c.x<0.||c.x>3.||c.y<0.||c.y>3.) return false; return dot0<uCell[int(c.y)*4+int(c.x)]*f; }
`;
/** Small things grow out of the ground over the last part of their range, instead of standing there all at once. R: uSmallR's own part. */
export const GROWN = `uniform vec3 uSmallR; float grown(vec3 at,float R){ return 1.-smoothstep(R*.7,R,distance(cameraPosition,at)); }`;
/** A square's things reach this much nearer than the distance the square itself is measured at. */
export const INNER = 210;
/** Uniforms for it; as they are, all of a thing shows at any distance. */
export const partUniforms = () => ({ uPart: { value: new THREE.Vector2(0, 1) }, uBand: { value: 1e9 }, uCell: { value: new Float32Array(16) } });
/** milliseconds in which a square that has come takes its share */
export const COME = 700;
export interface Swap<T> { now: T; was: T | null; at: number }
/** What a square shows, kept over the frames: when that changes, the old gives way to the new. */
export function swap<T>(all: Map<string, Swap<T>>, key: string, now: T, t: number, at0 = false): Swap<T> {
  const s = all.get(key); if (!s) { const n = { now, was: null, at: at0 ? -1e9 : t }; all.set(key, n); return n; }
  if (s.now !== now) { s.was = t - s.at < COME * 0.3 && s.was ? s.was : s.now; s.now = now; s.at = t; } return s;
}
export const done = (s: { at: number }, t: number) => Math.min(1, Math.max(0, (t - s.at) / COME));
