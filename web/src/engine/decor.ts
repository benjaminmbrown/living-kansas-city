import * as THREE from 'three';
import { U } from './env.ts';
import type { Strings } from './strings.ts';
import type { City } from '../../../shared/city.ts';

/**
 * Strings of holiday lights along the roof edges of some of the houses, in the seasons a city names (city.json "decorations"). Nobody
 * publishes which homes put lights up, so which ones do here is drawn by lot, and the layer says it is simulated; in the places a city
 * lists, every building is lit. A string follows the edges where a roof meets a wall. Only the bulbs shine, after dark; by day there is
 * nothing to see of them from the air.
 */
export type Season = NonNullable<City['decorations']>[number];
const DAY = 864e5;
/** the day a season starts or ends in a year: "MM-DD", or "thanksgiving", the fourth Thursday of November */
export function dayIn(year: number, when: string): number {
  if (when === 'thanksgiving') { const first = new Date(Date.UTC(year, 10, 1)).getUTCDay(); return Date.UTC(year, 10, 1 + ((4 - first + 7) % 7) + 21); }
  const [m, d] = when.split('-').map(Number); return Date.UTC(year, m - 1, d);
}
/** The season on a calendar day, both ends included; one that ends before it starts runs over the new year. */
export function seasonOn(seasons: Season[] | undefined, year: number, month: number, day: number): Season | null {
  const t = Date.UTC(year, month - 1, day);
  return seasons?.find((s) => [year - 1, year].some((y) => { const a = dayIn(y, s.from); let b = dayIn(y, s.to); if (b < a) b = dayIn(y + 1, s.to); return t >= a && t < b + DAY; })) ?? null;
}

/** The season on a day, with only those of its fully lit places whose own dates take the day in. */
export function decorOn(seasons: Season[] | undefined, year: number, month: number, day: number): Season | null {
  const s = seasonOn(seasons, year, month, day); return s && { ...s, all: s.all?.filter((p) => seasonOn([{ ...s, from: p.from ?? s.from, to: p.to ?? s.to }], year, month, day)) };
}

const SETS = 5, ALONE = 6;
export const decorUniforms = { /** the colours of a string, four to a set; a house keeps to one set */ uBulb: { value: Array.from({ length: SETS * 4 }, () => new THREE.Vector3(1, 0.75, 0.4)) }, /** where every building is lit: mixed along the low ones, one to a tower */ uAlone: { value: Array.from({ length: ALONE }, () => new THREE.Vector3(1, 0.75, 0.4)) } };
/** Sets of up to four colours each, repeated to fill. */
export function paintBulbs(sets: string[][], alone: string[] = sets[0]) { for (let k = 0; k < ALONE; k++) { const c = new THREE.Color().setStyle(alone[k % alone.length], THREE.LinearSRGBColorSpace); decorUniforms.uAlone.value[k].set(c.r, c.g, c.b); } for (let s = 0; s < SETS; s++) for (let k = 0; k < 4; k++) { const set = sets[s % sets.length], c = new THREE.Color().setStyle(set[k % set.length], THREE.LinearSRGBColorSpace); decorUniforms.uBulb.value[s * 4 + k].set(c.r, c.g, c.b); } }
export const bulbMaterial = new THREE.ShaderMaterial({
  uniforms: { uLamps: U.uLamps, uPx: U.uPx, uHour: U.uHour, uTime: U.uTime, ...decorUniforms }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  vertexShader: `attribute vec4 bulb; uniform float uPx,uHour,uTime,uLamps; uniform vec3 uBulb[${SETS * 4}], uAlone[${ALONE}]; varying vec3 vC;
    void main(){ bool one=bulb.w<0.; float w=one?bulb.w+32768.:bulb.w, h=floor(w/128.), k=w-h*128., lot=fract(h*.618034), late=smoothstep(22.5,25.,uHour<12.?uHour+24.:uHour)*(1.-smoothstep(5.,6.,uHour<12.?uHour:0.));
      vec4 mv=viewMatrix*modelMatrix*vec4(bulb.xyz/16.,1.); mv.xyz*=1.-.6/max(1.,-mv.z); // a hand's breadth clear of the wall
      gl_Position=projectionMatrix*mv; float s=.75/(uPx*-mv.z); gl_PointSize=clamp(s,2.2,20.);
      int c=int(floor(lot*${SETS}.))*4+int(mod(k+floor(k/8.),4.)); vec3 col=vec3(0.); for(int j=0;j<${SETS * 4};j++) if(j==c) col=uBulb[j]; if(one) for(int j=0;j<${ALONE};j++) if(j==(mod(h,2.)>.5?int(floor(lot*${ALONE}.)):int(mod(k+floor(k/8.),${ALONE}.)))) col=uAlone[j]*1.25;
      vC=col*uLamps*mix(1.1,1.5,clamp(s/2.2,0.,1.))*(.9+.1*sin(uTime*2.+k*2.4+h)); if(one?uHour>3.&&uHour<12.:fract(h*.37)<late*.7) gl_Position=vec4(2.,2.,2.,1.); }`, // most go off toward midnight
  fragmentShader: 'precision highp float; varying vec3 vC; void main(){ vec2 p=gl_PointCoord*2.-1.; float d=dot(p,p); if(d>1.) discard; float g=max(vC.r,max(vC.g,vC.b)); vec3 deep=vC*vC/max(g,.01); gl_FragColor=vec4(deep*exp(-d*2.6)*1.25+vC*exp(-d*14.)*.35,1.); }',
});
/** The strings of a tile as one draw, or null when it has none. */
export function bulbs(s: Strings, at: THREE.Vector3, radius: number): THREE.Points | null {
  if (!s.upto[3]) return null; const g = new THREE.BufferGeometry(), b = new THREE.BufferAttribute(s.at, 4); g.setAttribute('bulb', b); g.setAttribute('position', b); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 20, 0), radius); g.setDrawRange(0, s.upto[3]);
  const o = new THREE.Points(g, bulbMaterial); o.position.copy(at); o.renderOrder = 10; o.visible = false; o.matrixAutoUpdate = false; o.updateMatrix(); o.frustumCulled = true; o.userData.upto = s.upto; return o;
}
